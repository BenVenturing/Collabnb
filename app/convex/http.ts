import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import Stripe from "stripe";
import { api, internal } from "./_generated/api";
import { ConvexError } from "convex/values";
import { sha256Hex } from "./mcp";
import { MCP_TOOLS, MCP_INSTRUCTIONS } from "./lib/mcpTools";

const http = httpRouter();

// current_period_end moved from the Subscription root onto its items in recent
// Stripe API versions. Read the item value, fall back to the (legacy) root.
function subPeriodEndMs(sub: any): number | undefined {
  const end = sub?.items?.data?.[0]?.current_period_end ?? sub?.current_period_end;
  return end ? end * 1000 : undefined;
}

// Verifies a Svix (Clerk) webhook signature: HMAC-SHA256 over "id.timestamp.body"
// keyed with the base64 payload of the whsec_ secret.
async function verifySvixSignature(
  secret: string,
  id: string,
  timestamp: string,
  signatureHeader: string,
  body: string
): Promise<boolean> {
  try {
    const secretB64 = secret.startsWith("whsec_") ? secret.slice(6) : secret;
    const secretBytes = Uint8Array.from(atob(secretB64), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey(
      "raw",
      secretBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const data = new TextEncoder().encode(`${id}.${timestamp}.${body}`);
    const sigBytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
    let expected = "";
    for (const b of sigBytes) expected += String.fromCharCode(b);
    expected = btoa(expected);
    // Header format: "v1,<base64sig> v1,<base64sig> ..."
    return signatureHeader.split(" ").some((part) => part.split(",")[1] === expected);
  } catch {
    return false;
  }
}

// Resend webhook: a hard bounce, complaint or suppression stops follow-ups to that hotel.
// Setup: Resend dashboard > Webhooks > add https://<deployment>.convex.site/resend-webhook, events
// email.bounced + email.complained + email.suppressed, then: npx convex env set RESEND_WEBHOOK_SECRET whsec_... --prod
http.route({
  path: "/resend-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    if (!secret) return new Response("Webhook not configured", { status: 503 });
    const id = request.headers.get("svix-id");
    const ts = request.headers.get("svix-timestamp");
    const sig = request.headers.get("svix-signature");
    const body = await request.text();
    if (!id || !ts || !sig || Math.abs(Date.now() / 1000 - Number(ts)) > 600) return new Response("Unauthorized", { status: 401 });
    if (!(await verifySvixSignature(secret, id, ts, sig, body))) return new Response("Unauthorized", { status: 401 });
    let evt: any;
    try { evt = JSON.parse(body); } catch { return new Response("Invalid JSON", { status: 400 }); }
    const reason = evt.type === "email.complained" ? "complained"
      : evt.type === "email.suppressed" ? "suppressed"
      : evt.type === "email.bounced" && String(evt.data?.bounce?.type || "").toLowerCase() !== "transient" ? "bounced"
      : null;
    if (!reason) return new Response("OK", { status: 200 });
    const to: string[] = Array.isArray(evt.data?.to) ? evt.data.to : [];
    for (const addr of to) await ctx.runMutation(internal.autoOutreach.markSuppressed, { email: String(addr), reason });
    return new Response("OK", { status: 200 });
  }),
});

// Clerk's dashboard does a plain reachability check (GET/HEAD, no signature)
// before it'll accept a webhook URL — respond 200 so the endpoint "verifies",
// without needing any real event handling here.
http.route({
  path: "/clerk-webhook",
  method: "GET",
  handler: httpAction(async () => new Response("OK", { status: 200 })),
});

// Clerk webhook — called when a user is created/updated in Clerk
// Links existing waitlist profile by email, or creates a new Convex profile
http.route({
  path: "/clerk-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.CLERK_WEBHOOK_SECRET;
    const svixId = request.headers.get("svix-id");
    const svixTimestamp = request.headers.get("svix-timestamp");
    const svixSignature = request.headers.get("svix-signature");

    const rawBody = await request.text();

    // If secret is configured, require a valid signature to actually process
    // an event — but still return 200 for anything unsigned (e.g. Clerk's
    // own URL-verification ping) rather than erroring, so the endpoint reads
    // as reachable. Unsigned/invalid requests are simply never acted on.
    if (secret) {
      if (!svixId || !svixTimestamp || !svixSignature) {
        return new Response("OK", { status: 200 });
      }
      const valid = await verifySvixSignature(secret, svixId, svixTimestamp, svixSignature, rawBody);
      if (!valid) {
        return new Response("OK", { status: 200 });
      }
    }

    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    const eventType = payload.type;

    // Only handle user creation events
    if (eventType !== "user.created" && eventType !== "user.updated") {
      return new Response("OK", { status: 200 });
    }

    const { data } = payload;
    // Use the primary, verified address only — an unverified one could belong to
    // someone else and would let this webhook link the wrong profile.
    const primary = (data.email_addresses || []).find((e: any) => e.id === data.primary_email_address_id);
    const email = primary?.verification?.status === "verified" ? primary.email_address : undefined;
    const fullName = data.first_name
      ? `${data.first_name} ${data.last_name || ""}`.trim()
      : data.username || email?.split("@")[0];

    if (!email) {
      return new Response("No email address", { status: 400 });
    }

    // httpActions have no ctx.db — link/create must go through a mutation.
    const result = await ctx.runMutation(internal.profiles.linkOrCreateFromClerk, {
      clerkUserId: typeof data.id === "string" ? data.id : undefined,
      email: email.toLowerCase().trim(),
      fullName: fullName || email.split("@")[0],
      username: data.username || email.split("@")[0],
    });

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

// Stripe webhook — handles subscription lifecycle events so the DB stays in sync
// when users renew or cancel via the Stripe billing portal.
// Requires: npx convex env set STRIPE_WEBHOOK_SECRET whsec_...
http.route({
  path: "/stripe-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    const body = await request.text();
    const sig = request.headers.get("stripe-signature");

    // Never process unverified events — a forged payload could mark contracts
    // paid or grant lifetime access. Requires:
    //   npx convex env set STRIPE_WEBHOOK_SECRET whsec_...
    if (!webhookSecret) {
      return new Response("Stripe webhook secret not configured", { status: 503 });
    }
    if (!sig) {
      return new Response("Missing stripe-signature header", { status: 400 });
    }

    let event: Stripe.Event;
    try {
      const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
      event = await stripe.webhooks.constructEventAsync(body, sig, webhookSecret);
    } catch {
      return new Response("Webhook signature verification failed", { status: 400 });
    }

    // Lifetime purchase completed
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;

      // Contract payment completed — persist it (this also notifies both parties).
      if (session.metadata?.contractId && session.payment_status === "paid") {
        await ctx.runMutation(internal.contracts.recordPaymentInternal, {
          id: session.metadata.contractId,
          paymentAmount: (session.amount_total ?? 0) / 100,
          stripeSessionId: session.id,
        });
      }

      if (session.metadata?.type === "lifetime" && session.payment_status === "paid") {
        const profileId = session.metadata.profileId;
        const lifetimeTier = session.metadata.lifetimeTier ?? "Lifetime";
        const stripeCustomerId = typeof session.customer === "string"
          ? session.customer
          : (session.customer as any)?.id ?? undefined;
        if (profileId) {
          await ctx.runMutation(internal.profiles.grantLifetimeAccess, {
            profileId,
            lifetimeTier,
            stripeCustomerId,
          });
        }
      }

      // Host saved a card at signing (SetupIntent) — persist it for the deferred,
      // off-session fee charge that runs when the collaboration completes.
      if (session.metadata?.type === "fee_setup" && session.metadata?.contractId) {
        const secretKey = process.env.STRIPE_SECRET_KEY;
        const customerId = typeof session.customer === "string"
          ? session.customer
          : (session.customer as any)?.id ?? undefined;
        let paymentMethodId: string | undefined;
        let paymentMethodType: "card" | "us_bank_account" | undefined;
        const setupIntentField = (session as any).setup_intent;
        if (secretKey && setupIntentField) {
          try {
            const stripeClient = new Stripe(secretKey);
            const setupIntentId = typeof setupIntentField === "string" ? setupIntentField : setupIntentField.id;
            const si = await stripeClient.setupIntents.retrieve(setupIntentId);
            paymentMethodId = typeof si.payment_method === "string"
              ? si.payment_method
              : (si.payment_method as any)?.id;
            if (paymentMethodId) {
              const pm = await stripeClient.paymentMethods.retrieve(paymentMethodId);
              paymentMethodType = pm.type === "us_bank_account" ? "us_bank_account" : "card";
            }
          } catch {
            // Ignore — the frontend verify path also persists the saved card.
          }
        }
        if (customerId && paymentMethodId) {
          await ctx.runMutation(internal.contracts.setHostPayment, {
            contractId: session.metadata.contractId,
            customerId,
            paymentMethodId,
            feeAmount: Number(session.metadata.feeAmount ?? 0),
            paymentMethodType,
          });
        }
      }

      // Recurring subscription checkout completed — activate Creator Plus. The
      // client-side redirect verify is best-effort; this webhook is the reliable
      // activation path (fires server-side regardless of the browser redirect).
      if (session.mode === "subscription" && session.metadata?.profileId) {
        const stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY!);
        const subId = typeof session.subscription === "string"
          ? session.subscription
          : (session.subscription as any)?.id;
        let customerId: string | undefined = typeof session.customer === "string"
          ? session.customer
          : (session.customer as any)?.id ?? undefined;
        let expiresAt: number | undefined;
        if (subId) {
          try {
            const sub = await stripeClient.subscriptions.retrieve(subId);
            expiresAt = subPeriodEndMs(sub);
            if (!customerId) {
              customerId = typeof sub.customer === "string" ? sub.customer : (sub.customer as any)?.id ?? undefined;
            }
          } catch {
            // customer.subscription.updated will backfill the period end.
          }
        }
        await ctx.runMutation(internal.profiles.updateSubscription, {
          profileId: session.metadata.profileId,
          subscriptionStatus: "active",
          subscriptionTier: session.metadata.tier || "monthly",
          subscriptionExpiresAt: expiresAt,
          stripeCustomerId: customerId,
        });
      }
    }

    // Off-session collab charge succeeded — backstop for chargeContractFee,
    // and the ONLY path for ACH debits, which resolve here asynchronously
    // (days after chargeContractFee saw `processing` and returned). The
    // metadata.type value must match what chargeContractFee actually sets
    // ('collab_payment') — this previously checked for 'platform_fee', which
    // chargeContractFee has never set, so this backstop silently never fired.
    if (event.type === "payment_intent.succeeded") {
      const intent = event.data.object as Stripe.PaymentIntent;
      if (intent.metadata?.type === "collab_payment" && intent.metadata?.contractId) {
        const collabId = intent.metadata.contractId; // contractId doubles as collab lookup
        const amountPaid = (intent.amount_received ?? intent.amount ?? 0) / 100;
        const chargeId = typeof intent.latest_charge === "string" ? intent.latest_charge : intent.latest_charge?.id;
        await ctx.runAction(internal.stripe.recordCollabPaymentFromWebhook, {
          contractId: collabId,
          paymentIntentId: intent.id,
          chargeId,
          feeAmount: Number(intent.metadata?.feeAmount ?? 0),
          creatorPayout: Number(intent.metadata?.creatorPayout ?? 0),
          isACH: (intent.payment_method_types ?? []).includes("us_bank_account"),
        });
        // Backstop: also mark the fee_records as paid
        await ctx.runMutation(internal.fees.markFeePaid, {
          collaborationId: collabId,
          paymentIntentId: intent.id,
          amountPaid,
        });
      }
    }

    // ACH debit ultimately bounced (insufficient funds, unauthorized, etc.)
    // after sitting in `processing` — chargeContractFee already returned by
    // the time this arrives, so this is the only place that can flag it.
    if (event.type === "payment_intent.payment_failed") {
      const intent = event.data.object as Stripe.PaymentIntent;
      if (intent.metadata?.type === "collab_payment" && intent.metadata?.contractId) {
        const collabId = intent.metadata.contractId;
        await ctx.runMutation(internal.contracts.markFeeChargeFailed, { id: collabId });
        await ctx.runMutation(internal.fees.markFeeFailed, { collaborationId: collabId });
      }
    }

    // Dispute or refund on a collab charge: freeze any unsent creator payout and
    // alert admin. Payouts already sent are not reversed (manual recovery).
    if (event.type === "charge.dispute.created" || event.type === "charge.refunded") {
      const obj = event.data.object as any;
      const pi = typeof obj.payment_intent === "string" ? obj.payment_intent : obj.payment_intent?.id;
      if (pi) {
        const res: any = await ctx.runMutation(internal.contracts.holdPayoutForChargeIssue, { paymentIntentId: pi });
        if (res?.found) {
          await ctx.runAction(internal.email.sendAdminNotification, {
            type: "payout_approval",
            subject: `Payout ${res.alreadySent ? "ALREADY SENT" : "held"}: ${event.type}`,
            body: `${event.type} on payment ${pi} (contract ${res.contractId}). ${
              res.alreadySent
                ? `Creator payout of $${res.amount} was already sent — manual recovery needed.`
                : "Creator payout is now on hold; release it from Money once resolved."
            }`,
          });
        }
      }
    }

    // Stripe Connect onboarding status — fires as the creator completes KYC
    // and Stripe enables charges/payouts on their connected account.
    if (event.type === "account.updated") {
      const account = event.data.object as Stripe.Account;
      await ctx.runMutation(internal.profiles.setStripeConnectPayoutsEnabled, {
        accountId: account.id,
        payoutsEnabled: Boolean(account.charges_enabled && account.payouts_enabled),
      });
    }

    if (event.type === "customer.subscription.updated") {
      const sub = event.data.object as Stripe.Subscription;
      const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
      const expiresAt = subPeriodEndMs(sub);
      let status: string;
      if (sub.status === "active" || sub.status === "trialing") {
        status = "active";
      } else if (sub.status === "past_due") {
        status = "past_due";
      } else {
        status = "cancelled";
      }
      await ctx.runMutation(internal.profiles.updateSubscriptionByCustomerId, {
        stripeCustomerId: customerId,
        subscriptionStatus: status,
        subscriptionExpiresAt: expiresAt,
      });
    }

    if (event.type === "customer.subscription.deleted") {
      const sub = event.data.object as Stripe.Subscription;
      const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
      const endOfPaidPeriod = subPeriodEndMs(sub);
      // httpActions have no ctx.db — all writes must go through a mutation.
      // Stripe only emits subscription.deleted when the subscription actually
      // terminates — immediately, or at period end if it was set to cancel then —
      // so the creator has lost Creator Plus either way. Drop them to "limited".
      await ctx.runMutation(internal.profiles.updateSubscriptionByCustomerId, {
        stripeCustomerId: customerId,
        subscriptionStatus: "cancelled",
        subscriptionExpiresAt: endOfPaidPeriod,
        accessState: "limited",
      });
    }

    if (event.type === "invoice.payment_failed") {
      const invoice = event.data.object as Stripe.Invoice;
      if (invoice.billing_reason === "subscription_cycle") {
        const customerId = typeof invoice.customer === "string"
          ? invoice.customer
          : (invoice.customer as Stripe.Customer)?.id;
        if (customerId) {
          await ctx.runMutation(internal.profiles.updateSubscriptionByCustomerId, {
            stripeCustomerId: customerId,
            subscriptionStatus: "past_due",
            subscriptionExpiresAt: undefined,
          });
        }
      }
    }

    return new Response("OK", { status: 200 });
  }),
});

// RevenueCat webhook — the iOS/Android IAP mirror of the Stripe webhook above.
// The mobile app calls Purchases.configure/logIn with our own Convex profile
// id as RevenueCat's appUserID, so event.app_user_id here IS the profiles._id
// to update directly — no separate customer-id mapping needed.
// Requires: npx convex env set REVENUECAT_WEBHOOK_AUTH <the "Authorization
// header value" configured in RevenueCat dashboard > Project > Integrations >
// Webhooks>.
http.route({
  path: "/revenuecat-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const expectedAuth = process.env.REVENUECAT_WEBHOOK_AUTH;
    if (!expectedAuth) {
      return new Response("RevenueCat webhook auth not configured", { status: 503 });
    }
    if (request.headers.get("authorization") !== expectedAuth) {
      return new Response("Unauthorized", { status: 401 });
    }

    const body = await request.json();
    const event = body?.event;
    const profileId = event?.app_user_id;
    if (!profileId || typeof profileId !== "string") {
      return new Response("OK", { status: 200 });
    }

    const tier = typeof event.product_id === "string" ? event.product_id : undefined;
    const expiresAt = typeof event.expiration_at_ms === "number" ? event.expiration_at_ms : undefined;

    try {
      switch (event.type) {
        // Renew, uncancel or a plan change: still (or newly) active. Also
        // covers CANCELLATION — that only turns off auto-renew, access
        // continues until expiration_at_ms, which EXPIRATION reports later.
        case "INITIAL_PURCHASE":
        case "RENEWAL":
        case "UNCANCELLATION":
        case "PRODUCT_CHANGE":
        case "SUBSCRIPTION_EXTENDED":
        case "CANCELLATION":
          await ctx.runMutation(internal.profiles.updateSubscriptionFromRevenueCat, {
            profileId: profileId as any,
            status: "active",
            tier,
            expiresAt,
          });
          break;
        case "EXPIRATION":
          await ctx.runMutation(internal.profiles.updateSubscriptionFromRevenueCat, {
            profileId: profileId as any,
            status: "expired",
            tier,
            expiresAt,
          });
          break;
        case "BILLING_ISSUE":
          await ctx.runMutation(internal.profiles.updateSubscriptionFromRevenueCat, {
            profileId: profileId as any,
            status: "billing_issue",
            tier,
            expiresAt,
          });
          break;
        default:
          break;
      }
    } catch {
      // Unknown/malformed app_user_id (e.g. an anonymous RC id from before
      // login) — nothing to reconcile against, ignore rather than fail the
      // webhook (RevenueCat retries on non-2xx).
    }

    return new Response("OK", { status: 200 });
  }),
});

// Analytics ingestion — the marketing site (static HTML) and the app both POST
// batched events here. Public + permissive CORS: this is fire-and-forget
// first-party telemetry, no auth, served from *.convex.site (cross-origin to
// collabnb.com), so a preflight/allow-origin header is required.
const analyticsCors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

http.route({
  path: "/track",
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { status: 204, headers: analyticsCors })),
});

http.route({
  path: "/track",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    try {
      const payload = JSON.parse(await request.text());
      if (payload?.sessionId && Array.isArray(payload?.events)) {
        await ctx.runMutation(internal.analytics.ingest, {
          sessionId: String(payload.sessionId),
          surface: payload.surface,
          userId: payload.userId,
          userEmail: payload.userEmail,
          meta: payload.meta,
          events: payload.events.slice(0, 50),
        });
      }
    } catch {
      // Never fail a beacon — telemetry must not surface errors to the client.
    }
    return new Response(null, { status: 204, headers: analyticsCors });
  }),
});

// Wise webhook — transfer state changes, so a payout's status reflects
// reality instead of only the optimistic synchronous result from
// stripe.js's sendWisePayout (which marks "paid" as soon as the quote→
// transfer→fund calls succeed, before the transfer has actually settled).
// NOTE: signature verification (Wise signs with RSA-SHA256 against their
// public key, not a shared HMAC secret like Stripe) is not implemented yet —
// the exact payload shape and header name should be confirmed against a real
// sandbox delivery before this handles production volume.
// Wise's dashboard, like Clerk's, does a plain reachability check (GET/HEAD)
// before it'll accept the webhook URL.
http.route({
  path: "/wise-webhook",
  method: "GET",
  handler: httpAction(async () => new Response("OK", { status: 200 })),
});

// Wise signs webhook bodies with RSA-SHA256 (base64, X-Signature-SHA256 header).
// Set the public key from Wise's webhook docs (matching sandbox/live):
//   npx convex env set WISE_WEBHOOK_PUBLIC_KEY "<PEM>" --prod
async function verifyWiseSignature(publicKeyPem: string, signatureB64: string, body: string): Promise<boolean> {
  try {
    const b64 = publicKeyPem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
    const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("spki", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const sig = Uint8Array.from(atob(signatureB64), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, new TextEncoder().encode(body));
  } catch {
    return false;
  }
}

http.route({
  path: "/wise-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const publicKey = process.env.WISE_WEBHOOK_PUBLIC_KEY;
    if (!publicKey) return new Response("Wise webhook key not configured", { status: 503 });
    const rawBody = await request.text();
    const signature = request.headers.get("x-signature-sha256");
    if (!signature || !(await verifyWiseSignature(publicKey, signature, rawBody))) {
      return new Response("Invalid signature", { status: 401 });
    }

    let event: any;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    const eventType = event?.event_type;
    const resource = event?.data?.resource;
    const currentState = event?.data?.current_state;

    if (eventType === "transfers#state-change" && resource?.type === "transfer") {
      const bounced = ["funds_refunded", "bounced_back", "cancelled", "charged_back"].includes(currentState);
      if (bounced) {
        await ctx.runMutation(internal.contracts.markPayoutFailedByReference, {
          reference: String(resource.id),
        });
      }
    }

    return new Response("OK", { status: 200 });
  }),
});

// Comment-keyword -> auto-DM webhook (autoreply.ts) — reuses the same
// META_ACCESS_TOKEN / IG_BUSINESS_ACCOUNT_ID as Social/Inbox. New setup:
//   npx convex env set META_APP_SECRET <App Settings -> Basic -> App Secret>
//   npx convex env set META_WEBHOOK_VERIFY_TOKEN <any random string>
// Then in the Meta App dashboard: Webhooks -> Instagram -> subscribe to
// "comments", callback URL https://<deployment>.convex.site/meta-webhook.

// Verifies X-Hub-Signature-256: HMAC-SHA256 over the raw body, hex-encoded,
// keyed with the raw (not base64) app secret — Meta's format, distinct from
// Svix's above (hex vs base64, plain secret vs decoded).
async function verifyMetaSignature(secret: string, signatureHeader: string, body: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sigBytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
    const expected = Array.from(sigBytes).map((b) => b.toString(16).padStart(2, "0")).join("");
    const [scheme, provided] = signatureHeader.split("=");
    return scheme === "sha256" && provided === expected;
  } catch {
    return false;
  }
}

http.route({
  path: "/meta-webhook",
  method: "GET",
  handler: httpAction(async (_ctx, request) => {
    const url = new URL(request.url);
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    const expected = process.env.META_WEBHOOK_VERIFY_TOKEN;
    if (mode === "subscribe" && expected && token === expected && challenge) {
      return new Response(challenge, { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }),
});

http.route({
  path: "/meta-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.META_APP_SECRET;
    const signature = request.headers.get("x-hub-signature-256");
    const body = await request.text();

    if (secret) {
      if (!signature || !(await verifyMetaSignature(secret, signature, body))) {
        return new Response("Invalid signature", { status: 401 });
      }
    }

    let payload: any;
    try {
      payload = JSON.parse(body);
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    for (const entry of payload?.entry || []) {
      for (const change of entry?.changes || []) {
        if (change?.field !== "comments") continue;
        const value = change.value || {};
        if (!value.id || typeof value.text !== "string") continue;
        // Ignore replies to our own auto-sent comments / anything from the
        // connected account itself, to avoid ever replying to ourselves.
        if (value.from?.id && value.from.id === process.env.IG_BUSINESS_ACCOUNT_ID) continue;
        await ctx.runAction(internal.autoreply.processComment, {
          commentId: String(value.id),
          postId: value.media?.id ? String(value.media.id) : undefined,
          commentText: value.text,
          commenterUsername: value.from?.username ? String(value.from.username) : undefined,
          commenterId: value.from?.id ? String(value.from.id) : undefined,
        });
      }
    }

    return new Response("OK", { status: 200 });
  }),
});

// Tracked link for the auto-DM follow-up sequence (autoreply.ts) — a rule's
// {{link}} placeholder renders to <site>/go/<ref_token>. Logs the click (the
// Tier 3 gate) then redirects to the rule's signup page tagged with
// ?igref=<token>, which AuthContext.jsx picks up at signup so profiles.
// getOrCreate can attribute the new account back to this DM (Tier 4).
http.route({
  pathPrefix: "/go/",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const token = url.pathname.slice("/go/".length);
    const destination = await ctx.runMutation(internal.autoreply.markLinkClicked, { refToken: token });
    return new Response(null, { status: 302, headers: { Location: destination } });
  }),
});

// ─── Apple Wallet — PassKit web service protocol + our own distribution link ─
// See appleWallet.ts for the setup comment. Nothing here does anything until
// Apple credentials are configured (every branch just 404s until then).

// Our own "Add to Apple Wallet" link (not part of Apple's spec — Apple only
// standardizes what happens *after* a pass is added, not how someone first
// gets it). A stateless HMAC-signed token verifies the request server-side;
// Safari recognizes the pkpass content-type and offers to add it.
http.route({
  pathPrefix: "/apple-wallet/download/",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const token = url.pathname.slice("/apple-wallet/download/".length);
    const pkpass = await ctx.runAction(internal.appleWallet.buildPkpassForDownloadToken, { token });
    if (!pkpass) return new Response("Not found", { status: 404 });
    return new Response(pkpass, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.apple.pkpass",
        "Content-Disposition": 'attachment; filename="collabnb.pkpass"',
      },
    });
  }),
});

// Registration endpoints. Path shape (Apple's spec, not ours):
//   /apple-wallet/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}  (POST/DELETE)
//   /apple-wallet/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}                 (GET, ?passesUpdatedSince=)
const DEVICES_PREFIX = "/apple-wallet/v1/devices/";

function parseDevicesPath(pathname: string): { deviceLibraryIdentifier: string; passTypeIdentifier: string; serialNumber?: string } | null {
  const rest = pathname.slice(DEVICES_PREFIX.length).split("/").filter(Boolean);
  if (rest.length === 3 && rest[1] === "registrations") {
    return { deviceLibraryIdentifier: rest[0], passTypeIdentifier: rest[2] };
  }
  if (rest.length === 4 && rest[1] === "registrations") {
    return { deviceLibraryIdentifier: rest[0], passTypeIdentifier: rest[2], serialNumber: rest[3] };
  }
  return null;
}

http.route({
  pathPrefix: DEVICES_PREFIX,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const parsed = parseDevicesPath(url.pathname);
    if (!parsed?.serialNumber) return new Response("Not found", { status: 404 });
    const authorized = await ctx.runAction(internal.appleWallet.verifyAuthHeader, {
      serialNumber: parsed.serialNumber,
      authHeader: request.headers.get("authorization") ?? undefined,
    });
    if (!authorized) return new Response("Unauthorized", { status: 401 });
    let pushToken = "";
    try {
      pushToken = (JSON.parse(await request.text())).pushToken ?? "";
    } catch {
      return new Response("Bad request", { status: 400 });
    }
    if (!pushToken) return new Response("Bad request", { status: 400 });
    const { created } = await ctx.runMutation(internal.appleWallet.registerDevice, {
      deviceLibraryIdentifier: parsed.deviceLibraryIdentifier,
      passTypeIdentifier: parsed.passTypeIdentifier,
      serialNumber: parsed.serialNumber,
      pushToken,
    });
    return new Response(null, { status: created ? 201 : 200 });
  }),
});

http.route({
  pathPrefix: DEVICES_PREFIX,
  method: "DELETE",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const parsed = parseDevicesPath(url.pathname);
    if (!parsed?.serialNumber) return new Response("Not found", { status: 404 });
    const authorized = await ctx.runAction(internal.appleWallet.verifyAuthHeader, {
      serialNumber: parsed.serialNumber,
      authHeader: request.headers.get("authorization") ?? undefined,
    });
    if (!authorized) return new Response("Unauthorized", { status: 401 });
    await ctx.runMutation(internal.appleWallet.unregisterDevice, {
      deviceLibraryIdentifier: parsed.deviceLibraryIdentifier,
      serialNumber: parsed.serialNumber,
    });
    return new Response(null, { status: 200 });
  }),
});

http.route({
  pathPrefix: DEVICES_PREFIX,
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const parsed = parseDevicesPath(url.pathname);
    if (!parsed || parsed.serialNumber) return new Response("Not found", { status: 404 });
    const since = url.searchParams.get("passesUpdatedSince") ?? undefined;
    const result = await ctx.runQuery(internal.appleWallet.updatedSerialsForDevice, {
      deviceLibraryIdentifier: parsed.deviceLibraryIdentifier,
      passTypeIdentifier: parsed.passTypeIdentifier,
      since,
    });
    if (!result) return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ serialNumbers: result.serialNumbers, lastUpdated: result.lastUpdated }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

// Fetch the latest signed pass — called after a push tells the device to refresh.
http.route({
  pathPrefix: "/apple-wallet/v1/passes/",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const [passTypeIdentifier, serialNumber] = url.pathname.slice("/apple-wallet/v1/passes/".length).split("/").filter(Boolean);
    if (!passTypeIdentifier || !serialNumber) return new Response("Not found", { status: 404 });
    const authorized = await ctx.runAction(internal.appleWallet.verifyAuthHeader, {
      serialNumber,
      authHeader: request.headers.get("authorization") ?? undefined,
    });
    if (!authorized) return new Response("Unauthorized", { status: 401 });
    const pkpass = await ctx.runAction(internal.appleWallet.buildPkpassForSerial, { passTypeIdentifier, serialNumber });
    if (!pkpass) return new Response("Not found", { status: 404 });
    return new Response(pkpass, { status: 200, headers: { "Content-Type": "application/vnd.apple.pkpass" } });
  }),
});

// Device-side error logging — low volume, just surfaced in `convex logs --prod`.
http.route({
  path: "/apple-wallet/v1/log",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    try {
      const body = JSON.parse(await request.text());
      if (Array.isArray(body?.logs)) {
        await ctx.runMutation(internal.appleWallet.logDeviceMessages, { logs: body.logs.map(String).slice(0, 20) });
      }
    } catch {
      // Never fail this — it's just diagnostics.
    }
    return new Response(null, { status: 200 });
  }),
});

// OAuth return for creator Instagram / TikTok linking (creatorSocial.ts). The
// provider redirects the browser here; we finish the exchange and bounce the
// user back to Settings.
for (const platform of ["instagram", "tiktok"] as const) {
  http.route({
    path: `/creator-social/${platform}/callback`,
    method: "GET",
    handler: httpAction(async (ctx, request) => {
      const q = new URL(request.url).searchParams;
      const location: string = await ctx.runAction(internal.creatorSocial.handleOAuthCallback, {
        platform,
        code: q.get("code") ?? undefined,
        state: q.get("state") ?? undefined,
        error: q.get("error") ?? q.get("error_reason") ?? undefined,
      });
      return new Response(null, { status: 302, headers: { Location: location } });
    }),
  });
}

// ─── MCP server ────────────────────────────────────────────────────────────
// Stateless Streamable-HTTP MCP endpoint (JSON responses, no SSE) so a user's
// own agent — Claude Code, Codex, Grok, Hermes — can run their account with a
// personal key from Settings → Agent access. Tools: mcp.ts / lib/mcpTools.ts.
const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const MCP_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version",
};
const mcpJson = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...MCP_CORS } });
const rpcResult = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

// OAuth (MCP authorization spec): Clerk is the authorization server, this
// endpoint is the protected resource. Agents that support OAuth discover Clerk
// via the 401 challenge below, register themselves (Clerk dynamic client
// registration) and send a Clerk access token; cnb_ keys keep working.
const CLERK_ISSUER = (process.env.CLERK_FRONTEND_API_URL ?? "https://clerk.collabnb.com").replace(/\/$/, "");
const mcpResource = () => `${process.env.CONVEX_SITE_URL}/mcp`;
const resourceMetadataUrl = () => `${process.env.CONVEX_SITE_URL}/.well-known/oauth-protected-resource`;

// Clerk opaque OAuth tokens are "oat_…"; JWT-format ones are three base64url
// segments. Anything else is junk and never reaches Clerk's API.
const looksLikeClerkToken = (t: string) =>
  t.length <= 4096 && (/^oat_[A-Za-z0-9_-]+$/.test(t) || /^[\w-]+\.[\w-]+\.[\w-]+$/.test(t));

async function verifyClerkOAuthToken(token: string): Promise<string | null> {
  const key = process.env.CLERK_SECRET_KEY;
  if (!key || !token) return null;
  try {
    const res = await fetch("https://api.clerk.com/v1/oauth_applications/access_tokens/verify", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: token }),
    });
    if (!res.ok) return null;
    const t: any = await res.json();
    if (t.revoked || t.expired || (t.expiration && t.expiration * 1000 < Date.now())) return null;
    return typeof t.subject === "string" ? t.subject : null;
  } catch (err) {
    console.error("mcp oauth verify", err);
    return null;
  }
}

const protectedResourceMetadata = httpAction(async () =>
  mcpJson({
    resource: mcpResource(),
    authorization_servers: [CLERK_ISSUER],
    bearer_methods_supported: ["header"],
    scopes_supported: ["profile", "email"],
    resource_name: "Collabnb",
    resource_documentation: "https://collabnb.com/settings",
  }),
);
for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
  http.route({ path, method: "GET", handler: protectedResourceMetadata });
  http.route({ path, method: "OPTIONS", handler: httpAction(async () => new Response(null, { status: 204, headers: MCP_CORS })) });
}

// Older clients (2025-03-26 spec) look for auth-server metadata on the MCP
// origin itself, so mirror Clerk's.
http.route({
  path: "/.well-known/oauth-authorization-server",
  method: "GET",
  handler: httpAction(async () => {
    const res = await fetch(`${CLERK_ISSUER}/.well-known/oauth-authorization-server`);
    return new Response(await res.text(), { status: res.status, headers: { "Content-Type": "application/json", ...MCP_CORS } });
  }),
});

http.route({
  path: "/mcp",
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { status: 204, headers: MCP_CORS })),
});

http.route({
  path: "/mcp",
  method: "GET",
  handler: httpAction(async () => new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST", ...MCP_CORS } })),
});

http.route({
  path: "/mcp",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    let auth: { keyId: any; profileId: string } | null = null;
    if (token.startsWith("cnb_")) {
      auth = await ctx.runQuery(internal.mcp.resolveKey, { keyHash: await sha256Hex(token) });
    } else if (looksLikeClerkToken(token)) {
      const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
      try {
        await ctx.runMutation(internal.mcp.checkOAuthVerifyBudget, { ip });
      } catch {
        return mcpJson(rpcError(null, -32002, "Too many sign-in attempts — try again in a few minutes."), 429);
      }
      const clerkUserId = await verifyClerkOAuthToken(token);
      if (clerkUserId) auth = await ctx.runQuery(internal.mcp.resolveClerkUser, { clerkUserId });
    }
    if (!auth) {
      return new Response(
        JSON.stringify(rpcError(null, -32001, "Sign in to Collabnb, or use an API key from Collabnb → Settings → Agent access.")),
        {
          status: 401,
          headers: {
            "Content-Type": "application/json",
            "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl()}"`,
            ...MCP_CORS,
            "Access-Control-Expose-Headers": "WWW-Authenticate",
          },
        },
      );
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return mcpJson(rpcError(null, -32700, "Parse error"), 400);
    }

    const handle = async (msg: any): Promise<unknown | null> => {
      const { id, method, params } = msg ?? {};
      // Notifications (no id) get no response body.
      if (id === undefined || id === null) return null;
      switch (method) {
        case "initialize": {
          const requested = params?.protocolVersion;
          return rpcResult(id, {
            protocolVersion: MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : MCP_PROTOCOL_VERSIONS[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: "collabnb", version: "1.0.0" },
            instructions: MCP_INSTRUCTIONS,
          });
        }
        case "ping":
          return rpcResult(id, {});
        case "tools/list":
          return rpcResult(id, {
            tools: MCP_TOOLS.map(({ name, description, inputSchema, kind }) => ({
              name,
              description,
              inputSchema,
              annotations: { readOnlyHint: kind !== "write" },
            })),
          });
        case "tools/call": {
          const tool = MCP_TOOLS.find((t) => t.name === params?.name);
          if (!tool) return rpcError(id, -32602, `Unknown tool: ${params?.name}`);
          try {
            await ctx.runMutation(internal.mcp.recordCall, { keyId: auth.keyId ?? undefined, profileId: auth.profileId });
            const callArgs = { profileId: auth.profileId, tool: tool.name, args: params?.arguments ?? {} };
            const data =
              tool.kind === "write" ? await ctx.runMutation(internal.mcp.runWrite, callArgs)
              : tool.kind === "action" ? await ctx.runAction(internal.mcp.runAction, callArgs)
              : await ctx.runQuery(internal.mcp.runRead, callArgs);
            return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });
          } catch (err: any) {
            // ConvexError keeps its message in .data; plain errors stay generic.
            const message = err instanceof ConvexError ? String(err.data) : "Something went wrong on Collabnb's side.";
            if (!(err instanceof ConvexError)) console.error("mcp tools/call", tool.name, err);
            return rpcResult(id, { content: [{ type: "text", text: message }], isError: true });
          }
        }
        default:
          return rpcError(id, -32601, `Method not found: ${method}`);
      }
    };

    if (Array.isArray(body)) {
      if (body.length > 20) return mcpJson(rpcError(null, -32600, "Batch too large (max 20)."), 400);
      const out = (await Promise.all(body.map(handle))).filter((r) => r !== null);
      return out.length ? mcpJson(out) : new Response(null, { status: 202, headers: MCP_CORS });
    }
    const out = await handle(body);
    return out === null ? new Response(null, { status: 202, headers: MCP_CORS }) : mcpJson(out);
  }),
});

export default http;

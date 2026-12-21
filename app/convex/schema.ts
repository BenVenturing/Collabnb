import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  profiles: defineTable({
    full_name: v.string(),
    username: v.string(),
    email: v.string(),
    role: v.string(),
    tier: v.optional(v.string()),
    bio: v.optional(v.string()),
    avatar_url: v.optional(v.string()),
    banner_url: v.optional(v.string()),
    follower_count: v.optional(v.number()),
    engagement_rate: v.optional(v.number()),
    collab_count: v.optional(v.number()),
    instagram_handle: v.optional(v.string()),
    tiktok_handle: v.optional(v.string()),
    youtube_handle: v.optional(v.string()),
    portfolio: v.optional(v.string()),
    // Creator onboarding's multi-photo/video showcase (mobile app) — distinct
    // from the single `portfolio` URL field above.
    portfolio_images: v.optional(v.array(v.string())),
    // Consent to have the hero/profile photo featured on Collabnb's own
    // Instagram. Hosts are always true (set at signup, no UI to change it —
    // this is informational-only for them). Creators default true (opt-out)
    // via a signup checkbox they can uncheck.
    highlight_opt_in: v.optional(v.boolean()),
    // Signup-time 18+ attestation + ToS/Privacy Policy acceptance (join
    // wizard step 1 checkbox, see waitlist.signUp). Required for every new
    // account; absent on rows created before this field existed.
    age_confirmed_at: v.optional(v.number()),
    legal_accepted_at: v.optional(v.number()),
    is_founder: v.optional(v.boolean()),
    is_founding_partner: v.optional(v.boolean()),
    beta: v.optional(v.boolean()),
    city: v.optional(v.string()),
    region: v.optional(v.string()),
    country: v.optional(v.string()),
    // Host-only. Collected on the finish-role-switch form (see
    // gates.finishRoleSwitchProfile); the join wizard's host step also has a
    // business-name field but doesn't currently persist it.
    business_name: v.optional(v.string()),
    is_verified: v.optional(v.boolean()),
    is_rejected: v.optional(v.boolean()),
    rejection_reason: v.optional(v.string()),
    first_collab_completed: v.optional(v.boolean()),
    subscription_status: v.optional(v.string()),
    subscription_tier: v.optional(v.string()),
    subscription_expires_at: v.optional(v.number()),
    // RevenueCat's mirror of the three fields above (iOS/Android IAP). Kept
    // separate from the Stripe fields rather than shared — access_state is
    // recomputed from whichever side is currently active, so a cancellation
    // on one platform can never clobber an active subscription on the other.
    revenuecat_status: v.optional(v.string()),
    revenuecat_tier: v.optional(v.string()),
    revenuecat_expires_at: v.optional(v.number()),
    stripe_customer_id: v.optional(v.string()),
    // Card on file, required before a host can publish a listing (drafts
    // don't need one) — the same card the platform fee auto-charges when a
    // collab completes (see stripe.js chargeContractFee / PricingTool copy).
    stripe_default_payment_method_id: v.optional(v.string()),
    stripe_card_brand: v.optional(v.string()),
    stripe_card_last4: v.optional(v.string()),
    // "us_bank_account" means this is an ACH-debit method, not a card — see
    // Step5Payment.jsx's ACH-required-above-$500 gate, which needs to know
    // whether an already-saved payment method actually satisfies that.
    stripe_payment_method_type: v.optional(v.union(v.literal("card"), v.literal("us_bank_account"))),
    referral_code: v.optional(v.string()),
    referred_by: v.optional(v.string()),
    free_months_balance: v.optional(v.number()),
    clerk_registered: v.optional(v.boolean()),
    is_admin: v.optional(v.boolean()),
    is_lifetime: v.optional(v.boolean()),
    lifetime_tier: v.optional(v.string()),
    saved_creator_ids: v.optional(v.array(v.string())),
    metrics_instagram_followers: v.optional(v.number()),
    metrics_tiktok_followers: v.optional(v.number()),
    metrics_youtube_subscribers: v.optional(v.number()),
    metrics_avg_views: v.optional(v.number()),
    metrics_avg_likes: v.optional(v.number()),
    metrics_avg_comments: v.optional(v.number()),
    metrics_updated_at: v.optional(v.number()),
    // Written by creatorSocial.recomputeProfileMetrics from connected accounts.
    // Deliberately separate from metrics_updated_at, which gates the 30-day
    // manual-edit lock in updateMetrics — a daily auto-sync must not trip it.
    metrics_synced_at: v.optional(v.number()),
    metrics_verified_platforms: v.optional(v.array(v.string())),
    engagement_tier: v.optional(v.string()),
    pending_tier: v.optional(v.string()),
    tier_change_requested_at: v.optional(v.number()),
    niches: v.optional(v.array(v.string())),
    creator_track: v.optional(v.union(v.literal("ugc"), v.literal("influencer"))),
    access_state: v.optional(v.union(v.literal("pending"), v.literal("trial"), v.literal("active"), v.literal("limited"))),
    trial_starts_at: v.optional(v.number()),
    trial_ends_at: v.optional(v.number()),
    trial_reminder_sent: v.optional(v.boolean()),
    interview_requested: v.optional(v.boolean()),
    admin_verification_note: v.optional(v.string()),
    // Role switching — a switch to the other role goes through the same
    // verification review as a fresh signup; role only flips on admin approval.
    pending_role: v.optional(v.string()),
    role_switch_requested_at: v.optional(v.number()),
    role_switch_email: v.optional(v.string()),
    // Set true the moment a role-switch approval flips `role` (whether from
    // an admin signup-time correction or a self-serve switch request). The
    // new role's delta fields (see gates.finishRoleSwitchProfile) haven't
    // been collected yet, so the core action for that role stays gated —
    // AccessGate-style — until this clears.
    pending_role_completion: v.optional(v.boolean()),
    // Single-use link sent by the role-switch-approval email; expires 14
    // days after being issued. Cleared once finishRoleSwitchProfile succeeds.
    role_switch_token: v.optional(v.string()),
    role_switch_token_expires_at: v.optional(v.number()),
    // Settings > Personal info > Verification > Submit Request. Purely a
    // "please take another look" flag for admin's queue — current verified
    // status is untouched while it's pending.
    reverification_requested_at: v.optional(v.number()),
    // Last time an admin nudged them from the Users queue — surfaced as a tag
    // on the pending row so a nudged-but-not-yet-actioned user is obvious.
    social_nudge_sent_at: v.optional(v.number()),
    finish_signup_nudge_sent_at: v.optional(v.number()),
    host_verified: v.optional(v.boolean()),
    creator_verified: v.optional(v.boolean()),
    // Set once, the moment approveCreator runs — "newest approved creators"
    // (e.g. the welcome-carousel picker) sorts on this rather than signup
    // time, since those can be weeks apart.
    creator_approved_at: v.optional(v.number()),
    // Creator-controlled listing visibility. Undefined/true = discoverable by
    // hosts; false = hidden from the Creators page and not messageable.
    profile_visible: v.optional(v.boolean()),
    // Undefined/true = show applications/response-time/recent activity on
    // this profile to hosts browsing the Creators page.
    show_activity_to_hosts: v.optional(v.boolean()),
    // Settings > Privacy > Blocked people. Blocking is symmetric — enforced
    // in threadMessages.sendMessage against both directions.
    blocked_user_ids: v.optional(v.array(v.string())),
    // Settings > Notifications — per-category email/push preference toggles.
    notification_prefs: v.optional(v.object({
      messages: v.optional(v.boolean()),
      contractUpdates: v.optional(v.boolean()),
      newListings: v.optional(v.boolean()),
      collabReminders: v.optional(v.boolean()),
      // Days before a content deadline to remind (e.g. [3, 1, 0]); mobile schedules them locally.
      collabReminderDays: v.optional(v.array(v.number())),
      marketing: v.optional(v.boolean()),
    })),
    // Settings > Notifications > Push notifications — Google Wallet pass
    // linkage. Set once googleWallet.generateSaveLink creates the pass object;
    // its presence is what gates whether notifications.create's wallet push
    // (see googleWallet.pushForUser) has anywhere to push to.
    google_wallet_object_id: v.optional(v.string()),
    google_wallet_linked_at: v.optional(v.number()),
    // Settings > Notifications > "Phone push" master switch. Undefined = on;
    // false pauses every wallet push while keeping the pass on their phone.
    google_wallet_push_enabled: v.optional(v.boolean()),
    // Set by profiles.acceptWalletTerms the first time this person agrees to
    // the short wallet-pass consent shown in Settings, before their first
    // "Add to Google Wallet" — required once, never re-shown after.
    wallet_terms_accepted_at: v.optional(v.number()),
    terms_accepted_at: v.optional(v.number()),
    terms_version: v.optional(v.string()),
    // Apple Wallet counterpart to the google_wallet_* fields above — see
    // appleWallet.ts. serial is this pass's unique identifier (mirrors
    // google_wallet_object_id); updated_at is the "tag" PassKit's
    // passesUpdatedSince polling compares against.
    apple_pass_serial: v.optional(v.string()),
    apple_pass_updated_at: v.optional(v.number()),
    apple_pass_push_enabled: v.optional(v.boolean()),
    // Last pushed text — re-embedded into pass.json's backFields on every
    // rebuild so Apple's changeMessage push banner shows the real content.
    apple_pass_latest_message: v.optional(v.string()),
    // Native mobile app push — Expo push tokens for every device this user
    // is signed into (see expoPush.ts). No master enable/disable flag here;
    // OS notification permission plus the notification_prefs category
    // toggles above are what gate delivery.
    expo_push_tokens: v.optional(v.array(v.string())),
    // Last time this host was sent the "conversations awaiting your reply"
    // digest (cron: checkAwaitingReply). Gates the repeat interval.
    last_reply_nudge_at: v.optional(v.number()),
    // Last time this still-pending applicant was nudged to finish their
    // signup/profile/listing setup (cron: checkIncompleteApplications).
    // Gates the repeat interval.
    last_reengagement_nudge_at: v.optional(v.number()),
    // How many "finish creating your account" emails this email-only
    // applicant has received (0/undefined, 1, or 2 = sequence complete).
    // Drives which template checkIncompleteApplications sends next.
    finish_signup_nudge_count: v.optional(v.number()),
    // Listing-reminder drip (cron: checkListingReminders, listingReminders.ts)
    // for ALREADY-VERIFIED, fully-registered hosts who still have zero
    // listings — distinct from checkIncompleteApplications above, which only
    // nudges pre-verification applicants and stops once they're approved.
    // 0/undefined = none sent; 1-3 = last step sent, 3 = sequence complete.
    listing_reminder_step: v.optional(v.number()),
    listing_reminder_last_sent_at: v.optional(v.number()),
    // Settings > Language & region.
    preferred_language: v.optional(v.string()),
    preferred_currency: v.optional(v.string()),
    timezone: v.optional(v.string()),
    // Creator payout method — how they receive contract payouts (collect &
    // forward: host pays Collabnb, Collabnb forwards the creator's net).
    payout_method: v.optional(v.union(v.literal("stripe_connect"), v.literal("wise"))),
    stripe_connect_account_id: v.optional(v.string()),
    stripe_connect_payouts_enabled: v.optional(v.boolean()),
    wise_recipient_id: v.optional(v.string()),
    wise_recipient_currency: v.optional(v.string()),
    // Clerk's stable per-user id (JWT `subject`) — the real identity anchor.
    // Added because the deployed Clerk JWT template for this project
    // currently omits the `email` claim, so email can no longer be trusted
    // as the server-verified link between a request and its profile row.
    clerk_user_id: v.optional(v.string()),
    // Slug of the Country Ambassador link this profile signed up through
    // (see ambassador_countries.slug), set once at signup and kept
    // indefinitely — every completed contract this profile is party to
    // earns that ambassador their share_pct of the platform fee.
    ambassador_ref: v.optional(v.string()),
    // Admin-uploaded override image for this creator's "welcome new
    // creators" carousel slide (see carousel.ts) — the default slide is a
    // card generated client-side from avatar_url/handle/follower data, this
    // is only set when the admin explicitly swaps in their own image.
    welcome_screenshot_storage_id: v.optional(v.string()),
    welcome_screenshot_captured_at: v.optional(v.number()),
    // True once this creator has appeared in a posted welcome carousel —
    // excludes them from the "newest unfeatured creators" picker so the same
    // person doesn't get queued twice.
    featured_in_carousel: v.optional(v.boolean()),
    featured_in_carousel_at: v.optional(v.number()),
  }).index("by_email", ["email"]).index("by_clerk_user_id", ["clerk_user_id"]).index("by_username", ["username"]).index("by_role", ["role"])
    .index("by_stripe_customer", ["stripe_customer_id"])
    .index("by_stripe_connect_account", ["stripe_connect_account_id"])
    .index("by_apple_pass_serial", ["apple_pass_serial"])
    .index("by_ambassador_ref", ["ambassador_ref"]),

  listings: defineTable({
    title: v.string(),
    subtitle: v.optional(v.string()),
    location: v.string(),
    property_type: v.optional(v.string()),
    is_featured: v.optional(v.boolean()),
    rating: v.optional(v.number()),
    review_count: v.optional(v.number()),
    compensation: v.optional(v.string()),
    // 'paid' | 'hybrid' — legacy string values are normalized by migrateLegacyCompensation
    compensation_type: v.optional(v.string()),
    // 'platform' (default) — Collabnb collects + forwards the creator's cash
    // payout. 'in_person' — host pays the creator directly; Collabnb still
    // auto-charges its own platform fee on completion, but never touches or
    // holds the creator's cash payout, so the 48h dispute window doesn't apply.
    payout_handling: v.optional(v.union(v.literal("platform"), v.literal("in_person"))),
    cash_amount: v.optional(v.number()),
    needs_compensation_review: v.optional(v.boolean()),
    currency: v.optional(v.string()),
    max_offers: v.optional(v.number()),
    collab_type: v.optional(v.string()),
    creator_tier: v.optional(v.string()),
    creator_track: v.optional(v.union(v.literal("ugc"), v.literal("influencer"), v.literal("both"))),
    // legacy display string, or the new points-based array
    deliverables: v.optional(v.union(
      v.string(),
      v.array(v.object({
        type: v.union(
          v.literal("photo"),
          v.literal("storyFrame"),
          v.literal("carousel"),
          v.literal("ugcReel"),
          v.literal("influencerReel"),
          v.literal("youtubeVideo")
        ),
        quantity: v.number(),
      }))
    )),
    deliverable_count: v.optional(v.number()),
    // 'light' | 'moderate' | 'heavy' | 'custom' — always derived from points, never picked
    deliverable_load: v.optional(v.string()),
    // 'standard' | 'complex' (shot lists, drone, multi-location, exclusivity/usage rights)
    complexity: v.optional(v.string()),
    // Declared $ value of the stay, used to compute the Hybrid stay offset
    stay_value: v.optional(v.number()),
    // Set by the three-zone floor check when cash comp is below the recommended
    // range (but at/above the hard floor) — for analytics/moderation
    below_recommended_comp: v.optional(v.boolean()),
    dates_available: v.optional(v.string()),
    due_days: v.optional(v.number()),
    image: v.optional(v.string()),
    gallery_images: v.optional(v.array(v.string())),
    about: v.optional(v.string()),
    amenities: v.optional(v.array(v.object({ icon: v.string(), label: v.string() }))),
    what_you_get: v.optional(v.array(v.string())),
    what_you_deliver: v.optional(v.string()),
    requirements: v.optional(v.array(v.string())),
    location_full: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    host_name: v.optional(v.string()),
    host_id: v.optional(v.string()),
    status: v.optional(v.string()),
    location_city: v.optional(v.string()),
    location_country: v.optional(v.string()),
    property_url: v.optional(v.string()),
    contact_phone: v.optional(v.string()),
    collaboration_brief: v.optional(v.string()),
    nights: v.optional(v.number()),
    perks: v.optional(v.array(v.string())),
    vibe_tags: v.optional(v.array(v.string())),
    affiliate_code: v.optional(v.string()),
    affiliate_percent: v.optional(v.number()),
    revision_policy: v.optional(v.string()),
    usage_rights: v.optional(v.string()),
    turnaround_days: v.optional(v.number()),
    collab_start: v.optional(v.string()),
    collab_end: v.optional(v.string()),
    // up to 3 availability windows (ISO dates), validated in create/update
    date_ranges: v.optional(v.array(v.object({
      startDate: v.string(),
      endDate: v.string(),
    }))),
    deliverables_list: v.optional(v.array(v.object({
      type: v.string(),
      quantity: v.number(),
      description: v.string(),
      usage_rights: v.optional(v.string()),
    }))),
    is_sample: v.optional(v.boolean()),
    // App Review demo stay: published so the demo creator can apply, but
    // shown only to the appreview-* demo accounts.
    is_review_demo: v.optional(v.boolean()),
    // Set the first time this listing goes live and stay alerts fan out
    // (see stayAlerts.notifyForListing) — re-publishing a listing that was
    // pulled back to draft must never re-notify the same creators.
    stay_alerts_notified_at: v.optional(v.number()),
    // Set when the delayed non-founder wave has gone out.
    stay_alerts_public_at: v.optional(v.number()),
  }).index("by_location", ["location"]).index("by_host", ["host_id"]),

  collaborations: defineTable({
    listing_id: v.string(),
    property_name: v.optional(v.string()),
    location: v.optional(v.string()),
    host_name: v.optional(v.string()),
    image: v.optional(v.string()),
    status: v.string(),
    status_text: v.optional(v.string()),
    dates: v.optional(v.string()),
    deliverables: v.optional(v.string()),
    days_left: v.optional(v.number()),
    payment: v.optional(v.string()),
    is_active: v.boolean(),
    current_stage: v.string(),
    stages: v.optional(v.string()),
    drive_url: v.optional(v.string()),
    contract_id: v.optional(v.string()),
    listing_description: v.optional(v.string()),
    creator_id: v.optional(v.string()),
    creator_name: v.optional(v.string()),
    is_sample: v.optional(v.boolean()),
    host_id: v.optional(v.string()),
    pitch_id: v.optional(v.string()), // links back to the pitches row created in the same apply()
    // Ending an accepted collab needs both sides to agree: one party requests,
    // the other confirms. 'host' | 'creator' | undefined (no request pending).
    termination_requested_by: v.optional(v.string()),
    termination_requested_at: v.optional(v.number()),
    terminated_at: v.optional(v.number()),
    // Mobile host/creator pipeline (apps/mobile). contract_draft is the
    // negotiated-terms scratchpad from the phone app's contract UI
    // ({ history, signatures, locked }) — it is NOT the signed contracts-table
    // record that contract_id points at, and carries no payment or fee state.
    contract_draft: v.optional(v.string()),
    deliverable_submissions: v.optional(v.string()),
    host_note: v.optional(v.string()),
    ended_by: v.optional(v.string()),
    end_reason: v.optional(v.string()),
    // Creator's private CRM metadata (web /collabs + mobile Collaborations).
    // creator_archived hides it from the creator's active list without ending
    // it, so it's independent of is_active and invisible to the host.
    creator_pinned: v.optional(v.boolean()),
    creator_note: v.optional(v.string()),
    creator_archived: v.optional(v.boolean()),
  })
    .index("by_creator", ["creator_id"])
    .index("by_host", ["host_id"])
    .index("by_listing", ["listing_id"]),

  threads: defineTable({
    listing_title: v.string(),
    host_name: v.string(),
    host_avatar: v.optional(v.string()),
    tag: v.string(),
    last_message: v.string(),
    timestamp: v.optional(v.string()),
    unread: v.optional(v.number()),
    is_founder: v.optional(v.boolean()),
    collab_id: v.optional(v.string()),
    // Admin-brand messaging: owner_id is the "Collabnb" persona profile that
    // sent/owns the thread; participant_id is the user being messaged;
    // thread_key links to thread_messages (admin threads use "admin_<userId>").
    owner_id: v.optional(v.string()),
    participant_id: v.optional(v.string()),
    thread_key: v.optional(v.string()),
    // Read-tracking: last time each side actually opened this thread, so
    // "unread" reflects real read state instead of just "who sent last".
    owner_read_at: v.optional(v.number()),
    participant_read_at: v.optional(v.number()),
    // Profile ids who deleted this conversation from their own inbox. The
    // thread stays for the other party.
    hidden_for: v.optional(v.array(v.string())),
  })
    .index("by_collab", ["collab_id"])
    .index("by_owner", ["owner_id"])
    .index("by_participant", ["participant_id"])
    .index("by_thread_key", ["thread_key"]),

  contracts: defineTable({
    owner_id: v.optional(v.string()),
    host_id: v.optional(v.string()),
    creator_id: v.optional(v.string()),
    creator_name: v.string(),
    host_name: v.string(),
    property_name: v.optional(v.string()),
    location: v.optional(v.string()),
    dates: v.optional(v.string()),
    deliverables: v.optional(v.string()),
    currency: v.optional(v.string()),
    payment: v.optional(v.string()),
    // Structured cash-only contract value backing fee calculation — the source
    // of truth over parsing `payment`'s free-text display string.
    cash_value: v.optional(v.number()),
    // Snapshotted from the listing at contract creation — see listings.payout_handling.
    payout_handling: v.optional(v.union(v.literal("platform"), v.literal("in_person"))),
    // Structured stay window (epoch ms). `dates` above is free text kept for
    // display/back-compat; these are what the dashboard and calendar read.
    check_in: v.optional(v.number()),
    check_out: v.optional(v.number()),
    usage_rights: v.optional(v.string()),
    status: v.string(),
    creator_signed: v.optional(v.boolean()),
    host_signed: v.optional(v.boolean()),
    creator_signed_at: v.optional(v.string()),
    host_signed_at: v.optional(v.string()),
    summary_note: v.optional(v.string()),
    paid: v.optional(v.boolean()),
    payment_amount: v.optional(v.number()),
    stripe_session_id: v.optional(v.string()),
    // Saved-card + deferred-fee fields: card is saved at signing, fee charged on completion.
    host_stripe_customer_id: v.optional(v.string()),
    host_payment_method_id: v.optional(v.string()),
    // Set at card-save time (verifyFeeSetupSession) — "us_bank_account" means
    // the off-session charge will be an ACH debit: several business days to
    // settle instead of instant, and a longer creator-payout hold (see
    // ACH_PAYOUT_HOLD_MS in stripe.js) before the forward is released.
    host_payment_method_type: v.optional(v.union(v.literal("card"), v.literal("us_bank_account"))),
    fee_amount: v.optional(v.number()),
    payment_intent_id: v.optional(v.string()),
    fee_charge_failed: v.optional(v.boolean()),
    // True while an ACH debit is Stripe-side "processing" (not yet succeeded
    // or failed) — distinct from fee_charge_failed, which means the charge
    // needs manual completion. Cleared once the webhook confirms settlement.
    fee_charge_pending: v.optional(v.boolean()),
    sent_at: v.optional(v.number()),
    last_reminder_at: v.optional(v.number()),
    // Settings > Notifications > Collab reminders — fires once, ~3 days
    // before the deliverable deadline (turnaround_days from the linked
    // listing, counted from when both parties signed). See
    // contracts.checkCollabReminders.
    collab_reminder_sent_at: v.optional(v.number()),
    // True when checkCollabReminders couldn't resolve a linked collaboration
    // (fuzzy match failed) and fell back to a default turnaround instead of
    // the listing's real one — a data-quality signal, not an error state.
    collab_reminder_used_fallback: v.optional(v.boolean()),
    // Direct back-reference to the matched collaboration — set by
    // linkContractToCollab once a confident match is found, so later lookups
    // (e.g. the reminder cron) don't have to repeat the fuzzy scan. The
    // collaboration side (collaborations.contract_id) remains the primary
    // link; this just mirrors it for O(1) reads from the contract side.
    linked_collaboration_id: v.optional(v.string()),
    admin_dismissed: v.optional(v.boolean()),
    admin_dismissed_at: v.optional(v.number()),
    // Collect & forward: host is charged cash_value + fee_amount in one PaymentIntent
    // (gross_charge_amount); the creator's net (= cash_value) is then forwarded via
    // Stripe Connect transfer (instant) or Wise (admin-triggered, see stripe.js).
    gross_charge_amount: v.optional(v.number()),
    creator_payout_amount: v.optional(v.number()),
    creator_payout_method: v.optional(v.union(v.literal("stripe_connect"), v.literal("wise"))),
    creator_payout_status: v.optional(v.union(
      v.literal("pending"), v.literal("processing"), v.literal("paid"), v.literal("failed")
    )),
    creator_payout_reference: v.optional(v.string()),
    creator_payout_paid_at: v.optional(v.number()),
    // Dispute-resolution hold: the forward to the creator is scheduled for
    // this time (see chargeContractFee), not fired immediately, so admin has
    // a window to pause it if the host/creator raise a dispute first.
    creator_payout_release_at: v.optional(v.number()),
    creator_payout_held: v.optional(v.boolean()),
    host_receipt_sent_at: v.optional(v.number()),
    creator_receipt_sent_at: v.optional(v.number()),
    // Manual approval gate (Sep 2026) — chargeContractFee no longer charges
    // automatically on collab completion; it computes the amount, stores it
    // here, and stops. Nothing is charged until an admin approves it (with
    // the PAYOUT_APPROVAL_PASSKEY) from Money > Approvals — see
    // stripe.js requestChargeApproval / approveContractCharge.
    charge_approval_status: v.optional(v.union(
      v.literal("pending_approval"), v.literal("approved"), v.literal("declined")
    )),
    charge_approval_requested_at: v.optional(v.number()),
    // Snapshotted at request time so the queue can display the amount
    // without recomputing it, and so a later fee-rule change can't silently
    // change what an admin is approving.
    charge_approval_gross_amount: v.optional(v.number()),
    charge_approval_fee_amount: v.optional(v.number()),
    charge_approval_creator_payout: v.optional(v.number()),
    charge_approved_at: v.optional(v.number()),
    charge_declined_at: v.optional(v.number()),
    // Admin master off switch (set when Collabnb terminates the collaboration):
    // every charge, checkout and payout path in stripe.js refuses to run.
    payments_blocked: v.optional(v.boolean()),
    payments_blocked_at: v.optional(v.number()),
  })
    .index("by_owner", ["owner_id"])
    .index("by_host", ["host_id"])
    .index("by_creator", ["creator_id"])
    .index("by_payout_status", ["creator_payout_status"])
    .index("by_payout_reference", ["creator_payout_reference"])
    .index("by_charge_approval_status", ["charge_approval_status"]),

  collections: defineTable({
    name: v.string(),
    listing_ids: v.array(v.string()),
    creator_id: v.optional(v.string()),
  }).index("by_creator", ["creator_id"]),

  pitch_counts: defineTable({
    user_id: v.string(),
    month_key: v.string(), // "YYYY-MM"
    count: v.number(),
  }).index("by_user", ["user_id"]),

  suggestions: defineTable({
    text: v.string(),
    submitted_by: v.optional(v.string()),
    status: v.optional(v.string()), // 'pending' | 'approved' | 'implemented' | 'rejected'
  }),

  messages: defineTable({
    name: v.string(),
    email: v.string(),
    category: v.optional(v.string()),
    message: v.string(),
    is_read: v.optional(v.boolean()),
    is_archived: v.optional(v.boolean()),
    admin_reply: v.optional(v.string()),
    admin_reply_at: v.optional(v.number()),
    add_to_faq: v.optional(v.boolean()),
  }),

  admin_settings: defineTable({
    key: v.string(),
    value: v.string(),
  }).index("by_key", ["key"]),

  suggestion_votes: defineTable({
    suggestion_id: v.id("suggestions"),
    user_id: v.string(),
    vote: v.union(v.literal("up"), v.literal("down")),
  })
    .index("by_suggestion", ["suggestion_id"])
    .index("by_user_suggestion", ["user_id", "suggestion_id"]),

  referral_codes: defineTable({
    owner_id: v.string(),
    code: v.string(),
    use_count: v.number(),
    max_uses: v.number(),
  })
    .index("by_owner", ["owner_id"])
    .index("by_code", ["code"]),

  referral_uses: defineTable({
    code: v.string(),
    used_by_id: v.string(),
    referrer_id: v.string(),
    signup_bonus_awarded: v.boolean(),
  })
    .index("by_code", ["code"])
    .index("by_user", ["used_by_id"])
    .index("by_referrer", ["referrer_id"]),

  pitches: defineTable({
    listing_id: v.string(),
    listing_title: v.optional(v.string()),
    host_id: v.optional(v.string()),
    creator_id: v.string(),
    creator_name: v.string(),
    creator_username: v.optional(v.string()),
    creator_avatar: v.optional(v.string()),
    creator_tier: v.optional(v.string()),
    creator_followers: v.optional(v.number()),
    creator_engagement: v.optional(v.number()),
    creator_platforms: v.optional(v.array(v.string())),
    message: v.string(),
    status: v.string(), // 'pending' | 'under_review' | 'approved' | 'declined'
    type: v.string(),   // 'application' | 'pitch'
    created_at: v.number(),
    host_note: v.optional(v.string()),
    thread_key: v.optional(v.string()),
    contract_id: v.optional(v.string()),
    contract_history: v.optional(v.string()), // JSON: [{version, fields, modifiedBy, timestamp, note}]
    signatures: v.optional(v.string()),       // JSON: {hostSignature, hostSignedAt, hostSignedVersion, creatorSignature, ...}
    counter_pending: v.optional(v.string()),  // 'host' | 'creator' | null
    contract_locked: v.optional(v.boolean()),
    collaboration_id: v.optional(v.string()), // links to the collaborations row created at apply-time
    // Last time the host was nudged about this still-undecided application
    // (cron: checkStaleApplications). Gates the repeat interval.
    last_nudge_at: v.optional(v.number()),
    // Set once the host has gone unresponsive past the nudge window and the
    // creator has been told. Presence of this is what stops it repeating.
    host_unresponsive_notified_at: v.optional(v.number()),
  })
    .index("by_listing", ["listing_id"])
    .index("by_creator", ["creator_id"])
    .index("by_host", ["host_id"])
    .index("by_status", ["status"])
    .index("by_thread_key", ["thread_key"]),

  thread_messages: defineTable({
    thread_key: v.string(),
    sender_id: v.string(),
    sender_name: v.string(),
    sender_avatar: v.optional(v.string()),
    sender_role: v.string(), // 'creator' | 'host'
    text: v.string(),
    created_at: v.number(),
  })
    .index("by_thread", ["thread_key"])
    // Lets the awaiting-reply digest scan only recently-active threads
    // instead of every thread that has ever existed.
    .index("by_created", ["created_at"]),

  admin_audit_log: defineTable({
    action: v.string(),
    target_type: v.string(),
    target_id: v.string(),
    details: v.optional(v.string()),
    created_at: v.number(),
  }).index("by_action", ["action"]),

  // Snapshot taken by profiles.deleteProfile right before a user's data is
  // cascade-deleted — keeps the billing trail (Stripe/payout ids) and basic
  // identity around for bookkeeping even after everything else is gone.
  // profile_snapshot is the full original profile document, JSON-stringified,
  // as a complete backstop beyond the structured fields below.
  deleted_user_archives: defineTable({
    profile_id: v.string(),
    full_name: v.string(),
    email: v.string(),
    role: v.string(),
    username: v.optional(v.string()),
    is_founder: v.optional(v.boolean()),
    is_verified: v.optional(v.boolean()),
    joined_at: v.number(),
    stripe_customer_id: v.optional(v.string()),
    stripe_card_brand: v.optional(v.string()),
    stripe_card_last4: v.optional(v.string()),
    subscription_status: v.optional(v.string()),
    subscription_tier: v.optional(v.string()),
    subscription_expires_at: v.optional(v.number()),
    payout_method: v.optional(v.string()),
    stripe_connect_account_id: v.optional(v.string()),
    wise_recipient_id: v.optional(v.string()),
    collab_count: v.optional(v.number()),
    pitch_count: v.optional(v.number()),
    profile_snapshot: v.string(),
    deleted_at: v.number(),
    deleted_by: v.optional(v.string()),
  }).index("by_deleted_at", ["deleted_at"]),

  broadcasts: defineTable({
    audience: v.string(),
    subject: v.string(),
    recipient_count: v.number(),
    sent_at: v.number(),
  }).index("by_sent", ["sent_at"]),

  // Admin copy overrides for transactional emails; defaults live in emailCopy.ts.
  email_templates: defineTable({
    template_id: v.string(),
    subject: v.optional(v.string()),
    heading: v.optional(v.string()),
    body: v.optional(v.string()),
    calloutLabel: v.optional(v.string()),
    calloutText: v.optional(v.string()),
    callout2Label: v.optional(v.string()),
    callout2Text: v.optional(v.string()),
    buttonLabel: v.optional(v.string()),
    footnote: v.optional(v.string()),
    updated_at: v.number(),
  }).index("by_template", ["template_id"]),

  notifications: defineTable({
    user_id: v.string(),
    type: v.string(), // 'pitch_approved' | 'pitch_declined' | 'new_message' | 'host_reply'
    title: v.string(),
    body: v.optional(v.string()),
    link: v.optional(v.string()),
    read: v.boolean(),
    created_at: v.number(),
  }).index("by_user", ["user_id"]),

  // Places a creator wants to stay: a named hotel or just a destination.
  // Admin reads the aggregate (wishlist.adminDemand) to run demand-first
  // outreach: "3 creators want to stay with you".
  creator_wishlist: defineTable({
    user_id: v.string(),
    kind: v.string(),            // 'hotel' | 'location'
    name: v.string(),            // hotel name, or the destination itself
    place: v.optional(v.string()), // where the hotel is (hotel rows only)
    key: v.string(),             // normalised kind + name, for counting demand
    created_at: v.number(),
  }).index("by_user", ["user_id"]).index("by_key", ["key"]),

  // Creator-defined "tell me when a stay like this goes live" alerts. Each row
  // is one named filter set; a creator can have up to MAX_ALERTS_PER_USER of
  // them (see stayAlerts.ts). An omitted or empty filter field means "no
  // constraint on this dimension", so a brand-new alert matches everything.
  // The master on/off switch is profiles.notification_prefs.newListings —
  // these rows only narrow what gets through it.
  stay_alerts: defineTable({
    user_id: v.string(),
    name: v.string(),
    paused: v.optional(v.boolean()),
    // ── Core filters ──
    // Matched against listings.location_country (plus location/location_city as
    // a fallback for older rows). Empty/absent = anywhere.
    countries: v.optional(v.array(v.string())),
    // DELIVERABLE_TYPES values (photo | storyFrame | carousel | ugcReel |
    // influencerReel | youtubeVideo). A listing matches when EVERY deliverable
    // it asks for is one the creator accepts — not merely overlapping, since
    // the creator has to produce all of them.
    deliverable_types: v.optional(v.array(v.string())),
    // Compared against listings.cash_amount ONLY — never cash + stay_value.
    // A $300 minimum means $300 the creator can actually bank.
    min_cash: v.optional(v.number()),
    // 'paid' | 'hybrid'. Empty/absent = both.
    compensation_types: v.optional(v.array(v.string())),
    // ── Timing filters ──
    min_nights: v.optional(v.number()),
    // ISO yyyy-mm-dd travel window; a listing matches when any of its
    // date_ranges (or collab_start/collab_end) overlaps this window.
    travel_start: v.optional(v.string()),
    travel_end: v.optional(v.string()),
    // Per-alert email cadence. Instant in-app + wallet always fire on publish;
    // this only controls whether email goes out immediately or waits for the
    // weekly digest (the default).
    instant_email: v.optional(v.boolean()),
    // Listing ids matched since the last digest, drained by the weekly cron.
    pending_listing_ids: v.optional(v.array(v.string())),
    last_digest_at: v.optional(v.number()),
    last_matched_at: v.optional(v.number()),
    // Lifetime count of listings this alert has matched — shown in the UI so a
    // creator can tell a too-narrow alert from a working one.
    match_count: v.optional(v.number()),
    created_at: v.number(),
  }).index("by_user", ["user_id"]),

  // Outreach prospects for the Discovery tab — pre-scraped/imported Instagram
  // accounts split into creators (left panel) and hosts (right panel).
  prospects: defineTable({
    kind: v.string(),                    // 'creator' | 'host'
    instagram_handle: v.string(),
    display_name: v.optional(v.string()),
    avatar_url: v.optional(v.string()),
    follower_count: v.optional(v.number()),
    engagement_rate: v.optional(v.number()),
    tier: v.optional(v.string()),        // 'nano' | 'micro' | 'mid' | 'macro'
    location: v.optional(v.string()),
    country: v.optional(v.string()),
    niche: v.optional(v.string()),       // travel, lifestyle, boutique hotel, etc.
    email: v.optional(v.string()),       // from bio, for ToS-safe email outreach
    bio: v.optional(v.string()),
    website: v.optional(v.string()),
    source: v.string(),                  // 'manual' | 'apify' | 'csv' | 'referral'
    status: v.string(),                  // 'new' | 'queued' | 'emailed' | 'contacted' | 'replied' | 'signed' | 'declined' ('emailed'/'contacted' are host-only pipeline stages — see CRM_COLUMNS)
    dm_draft: v.optional(v.string()),
    brief_sent_at: v.optional(v.number()), // set when the audit/brief PDF has been sent to this prospect
    instant_launch_sent_at: v.optional(v.number()), // set when the hot-link / instant-launch claim link has been sent
    audit_pdf_sent_at: v.optional(v.number()), // set by hand when the hand-built audit PDF has been sent
    notes: v.optional(v.string()),
    // Host outreach pipeline reuses `status` for its Kanban stage (queued ->
    // emailed -> contacted -> replied), same field the CRM board already
    // renders columns from — see CRM_COLUMNS in Discovery.jsx.
    marketing_email: v.optional(v.string()), // verified contact/press/marketing address, found by scraping the real site (distinct from `email`, which may be any address pulled from the bio)
    email_sequence: v.optional(v.array(v.object({
      step: v.number(),          // 1, 2, 3
      subject: v.string(),
      body: v.string(),
      sent_at: v.optional(v.number()),
    }))),
    outreach_log: v.optional(v.array(v.object({
      at: v.number(),
      type: v.string(),          // 'confirmed' | 'email_sent' | 'dmed' | 'responded'
      note: v.optional(v.string()),
    }))),
    score: v.optional(v.number()),       // 0-100 composite fit score
    score_reach: v.optional(v.number()),   // 0-100, log-scale follower reach
    score_views: v.optional(v.number()),   // 0-100, avg video views vs followers
    score_quality: v.optional(v.number()), // 0-100, hybrid metrics + LLM judgment
    avg_video_views: v.optional(v.number()),
    recent_posts: v.optional(v.array(v.object({
      caption: v.string(),               // trimmed to ~300 chars
      type: v.string(),                  // 'video' | 'image' | 'carousel'
      views: v.optional(v.number()),
      likes: v.optional(v.number()),
      comments: v.optional(v.number()),
      url: v.optional(v.string()),
      taken_at: v.optional(v.number()),
    }))),                                // top 5 by engagement
    enriched_at: v.optional(v.number()),
    scraped_emails: v.optional(v.array(v.string())), // every address found on their site after they built a listing, best first
    scraped_phones: v.optional(v.array(v.string())),
    queued_for: v.optional(v.string()),  // 'YYYY-MM-DD' daily outreach date
    dm_angle: v.optional(v.string()),    // template id used for dm_draft, see HOST_OUTREACH_TEMPLATES
    published: v.optional(v.boolean()),  // admin reviewed + approved this draft to send
    contacted_at: v.optional(v.number()),
    ig_cache: v.optional(v.any()), // paid Instagram lookup kept 2 days: { handle, at, data }
    replied_at: v.optional(v.number()),
    ig_handle: v.optional(v.string()),   // real Instagram handle for hotels (their instagram_handle is a synthetic hc-… key)
    whatsapp: v.optional(v.string()),    // phone number, digits + country code (e.g. "15551234567") for the wa.me deep link
    whatsapped_at: v.optional(v.number()), // independent of `status` — a parallel channel, not a pipeline stage
    starred: v.optional(v.boolean()), // admin flag for "looks especially profitable" — click the avatar to toggle
    tags: v.optional(v.array(v.string())), // short codes — HC, SCR, contacted, contacted-opened, contacted-clicked (legend: PROSPECT_TAGS in Discovery.jsx)
    contact_url: v.optional(v.string()), // contact/influencer form for hotels that have no email yet
    decision_maker_name: v.optional(v.string()), // owner/GM/marketing lead found on the hotel's own site (find-decision-makers.py)
    decision_maker_role: v.optional(v.string()),
    target: v.optional(v.boolean()), // admin flag: independent property to actively pursue (separate from `starred`, which is follow-up)
    chain_override: v.optional(v.string()), // 'independent' | 'chain' — beats the CHAINS list in convex/lib/chains.ts (franchised/owner-run hotels)
    room_count: v.optional(v.number()), // scraped from the hotel's own site by find-decision-makers.py; blank when not found
    room_count_source: v.optional(v.string()), // 'scrape' | 'manual'
    contact_checked_at: v.optional(v.number()), // set once find-decision-makers.py has crawled the site + MX-checked its emails (green ring in Discovery)
    created_at: v.number(),
  })
    .index("by_kind_status", ["kind", "status"])
    .index("by_handle", ["instagram_handle"])
    .index("by_queued", ["queued_for"]),

  // Connected social accounts (Collabnb's own IG / TikTok) for the Social tab.
  social_accounts: defineTable({
    platform: v.string(),                // 'instagram' | 'tiktok'
    handle: v.string(),
    account_id: v.optional(v.string()),  // IG Business account id / TikTok open_id
    connected: v.boolean(),
    follower_count: v.optional(v.number()),
    following_count: v.optional(v.number()),
    media_count: v.optional(v.number()),
    profile_pic_url: v.optional(v.string()),
    last_synced_at: v.optional(v.number()),
    sync_error: v.optional(v.string()),
  }).index("by_platform", ["platform"]),

  // Synced posts + metrics powering the Social analytics dashboard.
  social_posts: defineTable({
    platform: v.string(),                // 'instagram' | 'tiktok'
    external_id: v.string(),
    caption: v.optional(v.string()),
    media_type: v.optional(v.string()),  // IMAGE | VIDEO | CAROUSEL | REEL
    media_url: v.optional(v.string()),
    thumbnail_url: v.optional(v.string()),
    permalink: v.optional(v.string()),
    posted_at: v.optional(v.number()),
    likes: v.optional(v.number()),
    comments: v.optional(v.number()),
    shares: v.optional(v.number()),
    saves: v.optional(v.number()),
    views: v.optional(v.number()),
    reach: v.optional(v.number()),
    synced_at: v.number(),
  })
    .index("by_platform", ["platform"])
    .index("by_external", ["external_id"]),

  // Instagram DMs + post comments, unified so the admin Social inbox can
  // reply to either without leaving Collabnb.
  social_inbox: defineTable({
    platform: v.string(),                // 'instagram'
    kind: v.union(v.literal("dm"), v.literal("comment")),
    thread_id: v.string(),               // conversation id (dm) or media id (comment)
    external_id: v.string(),             // message id or comment id
    from_username: v.optional(v.string()),
    text: v.optional(v.string()),
    post_permalink: v.optional(v.string()), // for comments, link back to the post
    created_at: v.number(),
    replied: v.boolean(),
    reply_text: v.optional(v.string()),
    replied_at: v.optional(v.number()),
  })
    .index("by_external", ["external_id"])
    .index("by_replied", ["replied"]),

  // Ambassador program (beta) — one exclusive partner per country, earning a
  // share of the platform fee on every completed contract involving a host
  // or creator who signed up through that ambassador's unique link.
  ambassador_countries: defineTable({
    country: v.string(),
    slug: v.string(),                         // unique link id, e.g. "thailand-hanna"
    status: v.string(),                       // 'taken' (active) | 'inactive' | 'removed'
    ambassador_name: v.optional(v.string()),
    ambassador_email: v.optional(v.string()),
    application_id: v.optional(v.string()),
    share_pct: v.number(),                    // % of platform fee, set per-link by admin
    approved_at: v.optional(v.number()),
    // Performance quota: at least quota_hosts new host signups through the
    // link in every rolling quota_days window, or the daily cron removes them.
    quota_hosts: v.optional(v.number()),
    quota_days: v.optional(v.number()),
    removed_at: v.optional(v.number()),
    removed_reason: v.optional(v.string()),
  })
    .index("by_slug", ["slug"])
    .index("by_country", ["country"]),

  ambassador_applications: defineTable({
    country: v.string(),
    full_name: v.string(),
    email: v.string(),
    based_in: v.optional(v.string()),
    instagram_handle: v.optional(v.string()),
    tiktok_handle: v.optional(v.string()),
    youtube_handle: v.optional(v.string()),
    audience_size: v.optional(v.string()),
    content_plan: v.string(),
    connections: v.string(),
    extra: v.optional(v.string()),
    agreed_terms: v.boolean(),
    status: v.string(),                       // 'pending' | 'interview' | 'approved' | 'declined'
    admin_note: v.optional(v.string()),
    interview_at: v.optional(v.number()),
    created_at: v.number(),
    reviewed_at: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_country", ["country"])
    .index("by_email", ["email"]),

  ambassador_earnings: defineTable({
    ambassador_slug: v.string(),
    country: v.string(),
    ambassador_name: v.optional(v.string()),
    ambassador_email: v.optional(v.string()),
    contract_id: v.string(),
    property_name: v.optional(v.string()),
    fee_amount: v.number(),
    share_pct: v.number(),
    amount: v.number(),
    status: v.string(),                       // 'pending' | 'paid' | 'reversed'
    clawback_until: v.number(),
    created_at: v.number(),
    paid_at: v.optional(v.number()),
    payout_note: v.optional(v.string()),
  })
    .index("by_ambassador", ["ambassador_slug"])
    .index("by_status", ["status"])
    .index("by_contract", ["contract_id"]),

  blog_posts: defineTable({
    title: v.string(),
    slug: v.string(),
    excerpt: v.string(),
    content: v.string(),            // HTML string
    status: v.string(),             // 'draft' | 'published' | 'rejected'
    category: v.string(),           // 'creators' | 'hosts' | 'industry' | 'stats'
    tags: v.optional(v.array(v.string())),
    hero_image_url: v.optional(v.string()),
    hero_image_alt: v.optional(v.string()),
    hero_image_credit: v.optional(v.string()),
    hero_image_credit_url: v.optional(v.string()),
    inline_image_1_url: v.optional(v.string()),
    inline_image_1_alt: v.optional(v.string()),
    inline_image_1_credit: v.optional(v.string()),
    inline_image_2_url: v.optional(v.string()),
    inline_image_2_alt: v.optional(v.string()),
    inline_image_2_credit: v.optional(v.string()),
    inline_image_3_url: v.optional(v.string()),
    inline_image_3_alt: v.optional(v.string()),
    inline_image_3_credit: v.optional(v.string()),
    pull_quote: v.optional(v.string()),
    author: v.optional(v.string()),
    instagram_embed_url: v.optional(v.string()),
    sources: v.optional(v.array(v.string())),
    seo_description: v.optional(v.string()),
    reading_time: v.optional(v.number()),
    generated_at: v.number(),
    published_at: v.optional(v.number()),
    is_stats_post: v.optional(v.boolean()),
    topic: v.optional(v.string()),
    review_notes: v.optional(v.string()),
    review_score: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_slug", ["slug"])
    .index("by_generated", ["generated_at"]),

  reports: defineTable({
    reported_user_id: v.string(),
    reporter_id: v.string(),
    reason: v.union(
      v.literal("inaccurate_information"),
      v.literal("poor_communication"),
      v.literal("failed_collaboration"),
      v.literal("unprofessional_behavior"),
      v.literal("harassment"),
      v.literal("spam"),
      v.literal("objectionable_content"),
      v.literal("other")
    ),
    details: v.optional(v.string()),
    context: v.optional(v.string()),
    status: v.union(v.literal("pending"), v.literal("dismissed"), v.literal("actioned")),
    admin_note: v.optional(v.string()),
    created_at: v.number(),
  }).index("by_reported", ["reported_user_id"]),

  // One row per client-side crash. Written by the ErrorBoundary's "Send to
  // dev team" button so a crash gets triaged without the user having to
  // manually copy/paste a stack trace.
  crashReports: defineTable({
    message: v.string(),
    stack: v.optional(v.string()),
    componentStack: v.optional(v.string()),
    url: v.string(),
    userAgent: v.string(),
    userEmail: v.optional(v.string()),
    status: v.union(v.literal("new"), v.literal("resolved")),
    created_at: v.number(),
  }).index("by_status", ["status"]),

  // ─── Web / marketing analytics ────────────────────────────────────────────
  // One row per visitor session (cookie-scoped to .collabnb.com, so a visit
  // that starts on the marketing site keeps the same session_id into the app).
  analyticsSessions: defineTable({
    session_id: v.string(),
    first_seen: v.number(),
    last_seen: v.number(),
    surface: v.optional(v.string()),        // 'marketing' | 'app'
    landing_page: v.optional(v.string()),   // first path seen (first-touch)
    last_path: v.optional(v.string()),      // most recent path — the exit page
    referrer: v.optional(v.string()),
    source: v.optional(v.string()),         // derived channel: google/instagram/direct/…
    utm_source: v.optional(v.string()),
    utm_medium: v.optional(v.string()),
    utm_campaign: v.optional(v.string()),
    utm_term: v.optional(v.string()),
    utm_content: v.optional(v.string()),
    device: v.optional(v.string()),         // 'mobile' | 'tablet' | 'desktop'
    user_id: v.optional(v.string()),        // profile _id once logged in (funnel stitch)
    user_email: v.optional(v.string()),
    first_click: v.optional(v.string()),    // label of the first thing they clicked
    clicked_signup: v.optional(v.boolean()),
    pageviews: v.optional(v.number()),
    clicks: v.optional(v.number()),
    max_scroll: v.optional(v.number()),     // deepest scroll %, 0–100
    duration_ms: v.optional(v.number()),
  })
    .index("by_session", ["session_id"])
    .index("by_first_seen", ["first_seen"])
    .index("by_user", ["user_id"]),

  analyticsEvents: defineTable({
    session_id: v.string(),
    type: v.string(),                       // 'pageview' | 'click' | 'scroll' | 'exit'
    path: v.optional(v.string()),
    target: v.optional(v.string()),         // click label / href
    ts: v.number(),
    dwell_ms: v.optional(v.number()),
    scroll_pct: v.optional(v.number()),
    surface: v.optional(v.string()),
    user_id: v.optional(v.string()),
  })
    .index("by_session", ["session_id"])
    .index("by_ts", ["ts"])
    .index("by_type", ["type"]),

  fee_records: defineTable({
    collaboration_id: v.string(),
    contract_id: v.optional(v.string()),
    amount: v.number(),
    basis: v.number(),
    method: v.string(),
    contract_value: v.number(),
    status: v.string(),
    payment_intent_id: v.optional(v.string()),
    amount_paid: v.optional(v.number()),
    paid_at: v.optional(v.number()),
    created_at: v.number(),
  }).index("by_collaboration", ["collaboration_id"]),

  reviews: defineTable({
    collab_id: v.string(),
    contract_id: v.optional(v.string()),
    reviewer_id: v.optional(v.string()),
    reviewer_role: v.string(), // 'creator' | 'host'
    reviewer_name: v.optional(v.string()),
    reviewee_name: v.optional(v.string()),
    property_name: v.optional(v.string()),
    rating: v.number(), // 1–5
    comment: v.optional(v.string()),
    created_at: v.number(),
  }).index("by_collab", ["collab_id"]),

  // Sliding-window rate limiting for sensitive mutations. `key` encodes the
  // action + actor, e.g. "message:<profileId>" or "signup:<email>" for
  // pre-account flows where no verified identity exists yet. See lib/rateLimit.ts.
  rateLimits: defineTable({
    key: v.string(),
    count: v.number(),
    windowStart: v.number(),
  }).index("by_key", ["key"]),

  // Apple's PassKit web service protocol requires the issuer to track which
  // physical devices have a given pass installed, so an update push (APNs)
  // can be sent to each of them — unlike Google Wallet, where Google tracks
  // this and addMessage is all we call. One row per (device, pass) pair; a
  // pass can be on several devices (e.g. iPhone + iPad) and a device can hold
  // several Collabnb passes only in theory (one per profile in practice).
  apple_pass_registrations: defineTable({
    device_library_identifier: v.string(),
    pass_type_identifier: v.string(),
    serial_number: v.string(),
    push_token: v.string(),
  })
    .index("by_device_and_serial", ["device_library_identifier", "serial_number"])
    .index("by_serial", ["serial_number"])
    .index("by_device", ["device_library_identifier"]),

  // A host/creator's own AI provider key (BYO), used to draft (never
  // auto-send) reply suggestions in Inbox. encrypted_key/iv are AES-GCM
  // ciphertext — the raw key is decrypted only inside aiAssistant.draftReply
  // and is never returned to the client. See lib/crypto.ts and aiAssistant.ts.
  ai_assistant_keys: defineTable({
    owner_id: v.string(),
    provider: v.union(v.literal("openai"), v.literal("anthropic"), v.literal("openrouter")),
    encrypted_key: v.string(),
    iv: v.string(),
    created_at: v.number(),
    last_used_at: v.optional(v.number()),
  }).index("by_owner", ["owner_id"]),

  // Personal keys for the Collabnb MCP server (POST /mcp in http.ts, tools in
  // mcp.ts) — lets a user drive their own account from Claude, Codex, Grok,
  // Hermes etc. Only the SHA-256 of the key is stored; the raw key is shown
  // once at creation and never again.
  mcp_api_keys: defineTable({
    owner_id: v.string(),
    name: v.string(),
    key_hash: v.string(),
    key_prefix: v.string(),
    created_at: v.number(),
    last_used_at: v.optional(v.number()),
  }).index("by_owner", ["owner_id"]).index("by_hash", ["key_hash"]),

  // Comment-keyword -> auto-DM rules ("OpenReply"-style), fired from the Meta
  // webhook in http.ts. Reuses the same META_ACCESS_TOKEN / IG_BUSINESS_ACCOUNT_ID
  // already wired up for Social/Inbox — no separate connected-account concept.
  autoreply_rules: defineTable({
    post_id: v.optional(v.string()), // Instagram media id this rule targets; undefined = every post
    keywords: v.array(v.string()),
    match_mode: v.union(v.literal("contains"), v.literal("word")), // whole-word vs substring
    dm_message: v.string(),
    public_reply: v.optional(v.string()), // also posted as a public reply under the comment, if set
    active: v.boolean(),
    trigger_count: v.number(),
    created_at: v.number(),
    // Follow-up DM sequence (see autoreply.ts checkFollowUps / sendTier4).
    // signup_url is the page the tracked {{link}} in dm_message redirects to
    // (defaults to the join page) — the redirect also tags the visit with
    // ?igref=<token> so a completed signup can be attributed back here.
    signup_url: v.optional(v.string()),
    short_path: v.optional(v.string()), // {{link}} renders as collabnb.com/<short_path>/<token>; needs a matching public/_redirects entry
    tier2_message: v.optional(v.string()), // ~24h later, unless they signed up
    tier3_message: v.optional(v.string()), // ~72h later, unless they signed up
    tier4_message: v.optional(v.string()), // sent right after signup completes (welcome + follow-ask)
  }),

  autoreply_log: defineTable({
    rule_id: v.optional(v.id("autoreply_rules")), // undefined if the comment matched nothing
    comment_id: v.string(),
    post_id: v.optional(v.string()),
    commenter_username: v.optional(v.string()),
    comment_text: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed"), v.literal("no_match")),
    error: v.optional(v.string()),
    created_at: v.number(),
    // Follow-up tracking — only set when the rule's dm_message used {{link}}.
    ref_token: v.optional(v.string()),
    recipient_igsid: v.optional(v.string()), // IG-scoped user id, captured from the private-reply response, needed to DM again for tiers 2-4
    link_clicked_at: v.optional(v.number()),
    signed_up_at: v.optional(v.number()),
    signed_up_profile_id: v.optional(v.string()),
    tier2_sent_at: v.optional(v.number()),
    tier3_sent_at: v.optional(v.number()),
    tier4_sent_at: v.optional(v.number()),
    followup_error: v.optional(v.string()), // latest Meta rejection for a follow-up DM; retried on the next cron tick
  })
    .index("by_comment", ["comment_id"])
    .index("by_ref_token", ["ref_token"])
    .index("by_created_at", ["created_at"]),

  // A creator's linked Instagram / TikTok (OAuth, verified) or YouTube (public
  // API lookup, unverified). Tokens are AES-GCM encrypted (lib/crypto.ts) and
  // are never returned by any query — see creatorSocial.ts.
  creator_social_connections: defineTable({
    profile_id: v.string(),
    platform: v.union(v.literal("instagram"), v.literal("tiktok"), v.literal("youtube")),
    verified: v.boolean(),
    handle: v.optional(v.string()),
    account_id: v.optional(v.string()),
    access_token_enc: v.optional(v.string()),
    access_token_iv: v.optional(v.string()),
    refresh_token_enc: v.optional(v.string()),
    refresh_token_iv: v.optional(v.string()),
    expires_at: v.optional(v.number()),
    refresh_expires_at: v.optional(v.number()),
    follower_count: v.optional(v.number()),
    media_count: v.optional(v.number()),
    avg_views: v.optional(v.number()),
    avg_likes: v.optional(v.number()),
    avg_comments: v.optional(v.number()),
    posts_sampled: v.optional(v.number()),
    connected_at: v.number(),
    last_synced_at: v.optional(v.number()),
    sync_error: v.optional(v.string()),
    needs_reconnect: v.optional(v.boolean()),
  })
    .index("by_profile", ["profile_id"])
    .index("by_profile_platform", ["profile_id", "platform"]),

  // Posts a creator chose to show on their profile. embed_url/permalink are
  // always built server-side from validated ids, never taken from the client.
  creator_portfolio_items: defineTable({
    profile_id: v.string(),
    platform: v.union(v.literal("instagram"), v.literal("tiktok"), v.literal("youtube")),
    source: v.union(v.literal("connected"), v.literal("url")),
    external_id: v.string(),
    permalink: v.string(),
    embed_url: v.string(),
    thumbnail_url: v.optional(v.string()),
    caption: v.optional(v.string()),
    media_type: v.optional(v.string()),
    posted_at: v.optional(v.number()),
    views: v.optional(v.number()),
    likes: v.optional(v.number()),
    comments: v.optional(v.number()),
    sort_order: v.number(),
    created_at: v.number(),
    synced_at: v.optional(v.number()),
  }).index("by_profile", ["profile_id"]),

  // Single-use OAuth `state` values (10 min TTL) tying a callback back to the
  // profile that started it.
  creator_social_oauth_states: defineTable({
    state: v.string(),
    profile_id: v.string(),
    platform: v.union(v.literal("instagram"), v.literal("tiktok")),
    created_at: v.number(),
  }).index("by_state", ["state"]),

  // Founders' lounge: top-level threads (parent_id unset) and replies, one room per role.
  founder_posts: defineTable({
    room: v.union(v.literal("creator"), v.literal("host")),
    author_id: v.string(),
    parent_id: v.optional(v.id("founder_posts")),
    text: v.string(),
    reactions: v.optional(v.array(v.object({ emoji: v.string(), user_ids: v.array(v.string()) }))),
    created_at: v.number(),
  }).index("by_room", ["room", "created_at"]).index("by_parent", ["parent_id"]),

  // Pre-built listing a prospect hotel can claim from an outreach email link
  // (/claim/:token). `prefill` holds listing fields scraped ahead of time.
  listing_claims: defineTable({
    token: v.string(),
    hotel_name: v.string(),
    email: v.optional(v.string()),
    prefill: v.any(),
    preview: v.optional(v.any()),
    status: v.string(), // 'open' | 'claimed'
    view_count: v.optional(v.number()),
    first_viewed_at: v.optional(v.number()),
    last_viewed_at: v.optional(v.number()),
    claimed_by: v.optional(v.string()),
    claimed_at: v.optional(v.number()),
    listing_id: v.optional(v.string()),
    profile_id: v.optional(v.string()),
    clerk_user_id: v.optional(v.string()),
    last_email_at: v.optional(v.number()), // an email with the one-click link just went out; scanners open it within minutes
    created_at: v.number(),
  }).index("by_token", ["token"]),

  // autoOutreach: one per emailed hotel. The claim (account + listing) is only
  // built when the hotel clicks "Build my listing" on /audit/:token.
  hotel_audits: defineTable({
    token: v.string(),
    prospect_id: v.id("prospects"),
    hotel_name: v.string(),
    email: v.string(),
    handle: v.string(),
    website: v.optional(v.string()),
    phone: v.optional(v.string()),
    city: v.optional(v.string()),
    country: v.optional(v.string()),
    greeting: v.string(),
    subject: v.string(),
    variant: v.optional(v.string()), // A/B/C email copy
    followups_sent: v.optional(v.number()),
    followup_retries: v.optional(v.number()),
    followup_lock_at: v.optional(v.number()), // in-flight follow-up send; stops the sweep and the scheduled job double-sending
    suppressed_at: v.optional(v.number()), // Resend bounce/complaint/suppression: no further sends
    suppressed_reason: v.optional(v.string()),
    human_confirmed: v.optional(v.boolean()), // build click carried real pointer/keyboard activity
    publish_reminders: v.optional(v.number()),
    published_at: v.optional(v.number()),
    last_followup_at: v.optional(v.number()),
    bot_views: v.optional(v.number()), // opens within minutes of a send (mail scanners)
    bot_reset_at: v.optional(v.number()),
    bot_build: v.optional(v.boolean()), // build started within minutes of a send: a scanner clicked, not the hotel
    bot_build_attempts: v.optional(v.number()),
    bot_removed_at: v.optional(v.number()), // unpublished bot build cleaned up after 14 days
    demo: v.optional(v.boolean()), // demo send to Ben: hidden from stats, no follow-ups, build doesn't touch the prospect
    audit: v.any(),
    build_step: v.optional(v.number()), // 1 photos, 2 copy, 3 account, 4 done
    build_error: v.optional(v.string()),
    build_started_at: v.optional(v.number()),
    build_photos: v.optional(v.array(v.string())),
    build_ideas: v.optional(v.array(v.string())),
    claim_token: v.optional(v.string()),
    built_at: v.optional(v.number()),
    view_count: v.optional(v.number()),
    first_viewed_at: v.optional(v.number()),
    last_viewed_at: v.optional(v.number()),
    created_at: v.number(),
  }).index("by_token", ["token"]).index("by_email", ["email"]).index("by_handle", ["handle"]).index("by_bot_build", ["bot_build"]),
});

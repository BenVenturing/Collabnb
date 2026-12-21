import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { hikerGet, findMarketingContact } from "./prospects";
import { llmChat } from "./blog";
import { detectChain, outreachRank } from "./lib/chains";
import { requireAdmin } from "./lib/auth";
import { renderTemplate } from "./emailCopy";

// Daily automated hotel outreach: named-person email with a real IG audit page
// (collabnb.com/audit/<token>) + one-click pre-filled claim link, A/B/C copy
// rotation, 3 follow-ups (day 3/7/14, stop on build click), and a DM nudge drafted into the CRM for Ben to send by hand.
// Config lives in admin_settings "auto_outreach" (see setConfig).

const CONFIG_KEY = "auto_outreach";
const BANNER = "https://collabnb.com/email/host-outreach/banner.jpg?v=2";
const LOGO = "https://media.collabnb.com/claims/somewhere-lombok/email/logo.png";
const REPLY_TO = "ben@collabnb.com";
const FALLBACK_FROM = "Benjamin at Collabnb <ben@outreach.collabnb.com>";
const VIBE_TAG_POOL = [
  "Cozy", "Luxury", "Adventure", "Minimalist", "Romantic", "Rustic", "Modern",
  "Tropical", "Boho", "Family-Friendly", "Pet-Friendly", "Remote Work", "Wellness",
  "Beachfront", "Mountain View", "Secluded", "Urban", "Historic", "Eco-Friendly",
  "Instagrammable", "Off-Grid", "Wine Country", "Desert", "Lakeside", "Treehouse",
  "Glamping", "Chef's Kitchen", "Pool Access", "Ski-In/Ski-Out", "Artsy",
];

type Config = { enabled: boolean; start: string; startCap: number; step: number; everyDays: number; max: number; bcc?: string; budget: number; reserve: number };

const todayKey = () => new Date().toISOString().slice(0, 10);
const DAY = 86_400_000;
// Corporate mail scanners open every link within seconds of delivery; a person rarely does.
const BOT_WINDOW = 10 * 60_000; // scanners re-open links for ~5 min after delivery
const lastSendAt = (a: any) => Math.max(a.created_at || 0, a.last_followup_at || 0);

function readConfig(settings: Record<string, string>): Config {
  let c: any = {};
  try { c = JSON.parse(settings[CONFIG_KEY] || "{}"); } catch { /* default */ }
  return { enabled: false, start: todayKey(), startCap: 15, step: 5, everyDays: 3, max: 50, budget: 100, reserve: 20, ...c };
}

function dailyCap(cfg: Config): number {
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(cfg.start)) / DAY));
  const ramp = cfg.startCap + cfg.step * Math.floor(days / cfg.everyDays);
  const max = cfg.max;
  return Math.min(max, ramp);
}

// Resend's daily quota counts every recipient, so a BCC'd email costs 2. New sends only get
// what is left after today's follow-ups (sent or still due) and a reserve for reminders/claims.
const FOLLOWUP_DUE_DAYS = [3, 7, 14];
function budgetUsage(audits: any[], cfg: Config) {
  const per = cfg.bcc ? 2 : 1;
  const day = todayKey();
  const dayOf = (t?: number) => (t ? new Date(t).toISOString().slice(0, 10) : "");
  let first = 0, followups = 0, due = 0;
  for (const a of audits) {
    if (a.demo) continue;
    if (dayOf(a.created_at) === day) first++;
    if (dayOf(a.last_followup_at) === day) followups++;
    const k = a.followups_sent || 0;
    if (k < FOLLOWUP_DUE_DAYS.length && !(a.claim_token || a.build_step || a.built_at) && dayOf(a.created_at + FOLLOWUP_DUE_DAYS[k] * DAY) === day && dayOf(a.last_followup_at) !== day) due++;
  }
  const used = (first + followups) * per;
  const room = Math.max(0, Math.floor((cfg.budget - cfg.reserve - used - due * per) / per));
  return { budget: cfg.budget, reserve: cfg.reserve, per, first, followups, due, used, room, ramp: dailyCap(cfg), cap: Math.min(dailyCap(cfg), first + room) };
}

const validEmail = (e?: string) => !!e && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e) && !/example|sentry|wix|domain\.com/i.test(e);
const realHandle = (p: any): string | undefined => {
  // hc- (Hotel Creators) and mp- (Google Maps place) keys are placeholders, not Instagram handles.
  const h = p.ig_handle || (/^(hc|mp)-/.test(String(p.instagram_handle || "")) ? undefined : p.instagram_handle);
  return h ? String(h).replace(/^@/, "").toLowerCase() : undefined;
};
const isAutoToday = (p: any, day: string) =>
  (p.outreach_log || []).some((e: any) => e.type === "email_sent" && String(e.note || "").startsWith("auto ") && new Date(e.at).toISOString().slice(0, 10) === day);

// ─── Config ──────────────────────────────────────────────────────────────────
// npx convex run --prod autoOutreach:setConfig '{"enabled":true}'
export const setConfig = internalMutation({
  args: { enabled: v.optional(v.boolean()), startCap: v.optional(v.number()), step: v.optional(v.number()), everyDays: v.optional(v.number()), max: v.optional(v.number()), bcc: v.optional(v.string()), budget: v.optional(v.number()), reserve: v.optional(v.number()), restartRamp: v.optional(v.boolean()) },
  handler: async (ctx, { restartRamp, ...patch }) => {
    const row = await ctx.db.query("admin_settings").withIndex("by_key", (q) => q.eq("key", CONFIG_KEY)).first();
    let cur: any = {};
    try { cur = JSON.parse(row?.value || "{}"); } catch { /* reset */ }
    const next = { ...cur, ...Object.fromEntries(Object.entries(patch).filter(([, x]) => x !== undefined)) };
    if (!next.start || restartRamp || (patch.enabled && !cur.enabled)) next.start = todayKey();
    const value = JSON.stringify(next);
    if (row) await ctx.db.patch(row._id, { value });
    else await ctx.db.insert("admin_settings", { key: CONFIG_KEY, value });
    return { ...readConfig({ [CONFIG_KEY]: value }), capToday: dailyCap(readConfig({ [CONFIG_KEY]: value })) };
  },
});

const MAX_FOLLOWERS = 25_000;
const FREEMAIL = /^(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|aol|proton|protonmail|gmx|mail)\./i;
const GENERIC_INBOX = /^(reservations?|reserv|frontdesk|front\.desk|front-desk|reception|booking|bookings|concierge|guestservices|guest\.services|res|stay|rooms)@/i;
const emailDomain = (e?: string) => (validEmail(e) ? String(e).split("@")[1].toLowerCase() : "");
const SHARED_DOMAIN_MIN = 3;
const BIG_PROPERTY = /\b(resort|resorts|casino|convention|conference cent(er|re)|shingle creek|halekulani|tower|towers|club|vacation (club|rentals?)|timeshare|condo(minium)?s?)\b/i;

// ─── Candidate pool ──────────────────────────────────────────────────────────
// Read in pages of 250 so no single query touches the whole prospects table (Convex's per-function read cap).
const SLIM_DROP = ["recent_posts", "bio", "dm_draft", "email_sequence", "scraped_emails", "scraped_phones", "notes", "ig_cache", "avatar_url"];
export const poolPage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()), numItems: v.number() },
  handler: async (ctx, { cursor, numItems }) => {
    const r = await ctx.db.query("prospects").withIndex("by_kind_status", (q) => q.eq("kind", "host")).paginate({ cursor, numItems });
    const page = r.page.map((row: any) => {
      const slim: any = { ...row };
      for (const k of SLIM_DROP) delete slim[k];
      slim.outreach_log = (row.outreach_log || []).map((e: any) => ({ type: e.type, at: e.at, note: String(e.note || "").slice(0, 12) }));
      return slim;
    });
    return { page, isDone: r.isDone, cursor: r.continueCursor };
  },
});

async function loadPool(ctx: any, limit: number) {
  const rows: any[] = [];
  let cursor: string | null = null;
  for (;;) {
    const r: any = await ctx.runQuery(internal.autoOutreach.poolPage, { cursor, numItems: 250 });
    rows.push(...r.page);
    if (r.isDone) break;
    cursor = r.cursor;
  }
  return computePool(rows, limit);
}

function computePool(rows: any[], limit: number) {
    const day = todayKey();
    const sentToday = rows.filter((p) => isAutoToday(p, day)).length;
    const domCount = new Map<string, number>();
    for (const r of rows) { const d = emailDomain(r.marketing_email || r.email); if (d && !FREEMAIL.test(d)) domCount.set(d, (domCount.get(d) || 0) + 1); }
    const stats = { hosts: rows.length, fresh: 0, withHandle: 0, withEmail: 0, independent: 0, eligible: 0 };
    const eligible = rows.filter((p) => {
      if (!["new", "queued"].includes(p.status)) return false;
      if ((p.outreach_log || []).some((e: any) => e.type === "email_sent") || p.brief_sent_at || p.instant_launch_sent_at || p.audit_pdf_sent_at || p.contacted_at) return false;
      if ((p.tags || []).some((t: string) => t.startsWith("contacted") || t.startsWith("auto"))) return false;
      stats.fresh++;
      if (!realHandle(p) && !p.website) return false;
      stats.withHandle++;
      // processOne finds the email from the IG business profile or the bio-link site.
      if (!validEmail(p.marketing_email) && !validEmail(p.email) && !p.website && !realHandle(p)) return false;
      stats.withEmail++;
      if (detectChain(p)) return false;
      const ed = emailDomain(p.marketing_email || p.email);
      if (ed && detectChain({ display_name: p.display_name, website: `https://${ed}` } as any)) return false;
      if (ed && (domCount.get(ed) || 0) >= SHARED_DOMAIN_MIN) return false;
      if (GENERIC_INBOX.test(String(p.marketing_email || p.email || "")) && !p.decision_maker_name) return false;
      if (BIG_PROPERTY.test(String(p.display_name || ""))) return false;
      if ((p.follower_count ?? 0) > MAX_FOLLOWERS) return false;
      stats.independent++;
      return true;
    });
    stats.eligible = eligible.length;
    const key = (p: any) => [String(p.marketing_email || p.email || "").toLowerCase(), String(realHandle(p) || "").toLowerCase()].filter(Boolean);
    const taken = new Set<string>();
    rows.filter((p) => (p.tags || []).some((t: string) => t.startsWith("auto") || t.startsWith("contacted")) || p.status === "emailed").forEach((p) => key(p).forEach((k) => taken.add(k)));
    const seen = new Set(taken);
    const unique = eligible.filter((p) => { const ks = key(p); if (ks.some((k) => seen.has(k))) return false; ks.forEach((k) => seen.add(k)); return true; });
    eligible.length = 0; eligible.push(...unique);
    // Smaller, boutique accounts first; unknown size sits in the middle.
    const sizeBonus = (p: any) => (p.follower_count == null ? 0.5 : 1 - Math.min(1, p.follower_count / MAX_FOLLOWERS));
    const rank = (p: any) => outreachRank(p) + (p.score ?? 0) / 100 + sizeBonus(p) + (realHandle(p) ? 1 : 0);
    eligible.sort((a, b) => rank(b) - rank(a));
    // Light shuffle: keep the overall order but mix within blocks of 10.
    for (let i = 0; i < eligible.length; i += 10) {
      const block = eligible.slice(i, i + 10).sort(() => Math.random() - 0.5);
      eligible.splice(i, block.length, ...block);
    }
    return { sentToday, stats, ids: eligible.slice(0, limit).map((p) => p._id) };
}

export const sentTodayCount = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.db.query("prospects").withIndex("by_kind_status", (q) => q.eq("kind", "host").eq("status", "emailed")).collect()) as any[];
    return rows.filter((p) => isAutoToday(p, todayKey())).length;
  },
});

export const budgetToday = internalQuery({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db.query("admin_settings").withIndex("by_key", (q) => q.eq("key", CONFIG_KEY)).first();
    const cfg = readConfig(row ? { [CONFIG_KEY]: row.value } : {});
    // Follow-ups only ever happen on audits from the last ~3 weeks, so a creation-time window is enough.
    const recent = await ctx.db.query("hotel_audits").withIndex("by_creation_time", (q) => q.gte("_creationTime", Date.now() - 21 * DAY)).collect();
    return budgetUsage(recent as any[], cfg);
  },
});

async function auditExists(ctx: any, email: string, handle: string) {
  const e = email.toLowerCase().trim(), h = handle.toLowerCase();
  return !!(await ctx.db.query("hotel_audits").withIndex("by_email", (q: any) => q.eq("email", e)).first())
    || !!(await ctx.db.query("hotel_audits").withIndex("by_handle", (q: any) => q.eq("handle", h)).first());
}

export const alreadyAudited = internalQuery({
  args: { email: v.string(), handle: v.string() },
  handler: async (ctx, { email, handle }) => {
    return await auditExists(ctx, email, handle);
  },
});

export const profileExists = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) =>
    !!(await ctx.db.query("profiles").withIndex("by_email", (q) => q.eq("email", email.toLowerCase().trim())).unique()),
});

// ─── Daily entry point (cron) ────────────────────────────────────────────────
export const runDaily = internalAction({
  args: { dryRun: v.optional(v.boolean()), force: v.optional(v.number()) },
  handler: async (ctx, { dryRun, force }): Promise<any> => {
    const settings: Record<string, string> = await ctx.runQuery(internal.admin.getSettingsInternal, {});
    const cfg = readConfig(settings);
    const budget = await ctx.runQuery(internal.autoOutreach.budgetToday, {});
    const cap = force ?? budget.cap;
    const full = await loadPool(ctx, 1_000_000);
    const peek = { sentToday: full.sentToday };
    const remaining = Math.max(0, cap - peek.sentToday);
    const stats = full.stats;
    const ids = full.ids.slice(0, Math.ceil(remaining * 3));
    const summary = { enabled: cfg.enabled, cap, sentToday: peek.sentToday, scheduling: ids.length, budget, pool: stats, from: process.env.OUTREACH_FROM || FALLBACK_FROM };
    if (dryRun || (!cfg.enabled && force === undefined) || !remaining) return summary;
    // One candidate every ~90s: an Apify lookup takes up to 90s, and overlapping runs get refused.
    const spread = 90_000;
    await Promise.all(ids.map((id: any, i: number) =>
      ctx.scheduler.runAfter(Math.round(i * spread + Math.random() * 10_000), internal.autoOutreach.processOne, { id, cap })));
    return summary;
  },
});

// ─── Instagram audit ─────────────────────────────────────────────────────────
type Post = { likes: number; comments: number; views?: number; video: boolean; at?: number; image?: string; code?: string; caption: string };

function mediaImage(m: any): string | undefined {
  const r = m.resources?.[0];
  return m.thumbnail_url || m.image_versions2?.candidates?.[0]?.url || r?.thumbnail_url || r?.image_versions2?.candidates?.[0]?.url;
}

async function fetchIgApify(handle: string) {
  const res = await fetch(`https://api.apify.com/v2/actors/apify~instagram-scraper/run-sync-get-dataset-items?token=${process.env.APIFY_TOKEN}&timeout=90`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ directUrls: [`https://www.instagram.com/${handle}/`], resultsType: "details", resultsLimit: 1, addParentData: false }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Apify ${res.status}: ${body.slice(0, 120)}`);
  const items: any[] = JSON.parse(body);
  const u = items.find((x) => x && (x.username || x.latestPosts)) || null;
  if (!u || u.private || u.error) return null;
  const posts: Post[] = (u.latestPosts || []).slice(0, 12).map((m: any) => ({
    likes: Math.max(0, Number(m.likesCount) || 0),
    comments: Math.max(0, Number(m.commentsCount) || 0),
    views: m.videoPlayCount ?? m.videoViewCount ?? undefined,
    video: m.type === "Video" || /clips/i.test(String(m.productType || "")),
    at: m.timestamp ? Date.parse(m.timestamp) || undefined : undefined,
    image: m.displayUrl,
    code: m.shortCode,
    caption: String(m.caption || "").slice(0, 280),
  }));
  return {
    followers: Number(u.followersCount || 0),
    fullName: u.fullName as string | undefined,
    bio: String(u.biography || ""),
    website: u.externalUrl as string | undefined,
    avatar: (u.profilePicUrlHD || u.profilePicUrl) as string | undefined,
    email: (u.businessEmail as string | undefined) || undefined,
    phone: (u.businessPhoneNumber as string | undefined) || undefined,
    city: (u.businessAddress?.city_name as string | undefined) || undefined,
    mediaCount: Number(u.postsCount || 0),
    posts: posts.sort((a, b) => (b.at || 0) - (a.at || 0)),
  };
}

async function fetchIg(handle: string) {
  if (process.env.APIFY_TOKEN) return fetchIgApify(handle);
  const u = await hikerGet("/v1/user/by/username", { username: handle });
  if (!u?.pk || u.is_private) return null;
  const raw = await hikerGet("/v1/user/medias", { user_id: String(u.pk), amount: 12 });
  const items: any[] = Array.isArray(raw) ? raw : raw?.items || raw?.response?.items || [];
  const posts: Post[] = items.map((m) => {
    const t = typeof m.taken_at_ts === "number" ? m.taken_at_ts * 1000 : typeof m.taken_at === "number" ? (m.taken_at > 1e12 ? m.taken_at : m.taken_at * 1000) : Date.parse(m.taken_at) || undefined;
    return {
      likes: m.like_count || 0,
      comments: m.comment_count || 0,
      views: m.play_count ?? m.view_count ?? undefined,
      video: m.media_type === 2 || /clips/i.test(String(m.product_type || "")),
      at: t,
      image: mediaImage(m),
      code: m.code,
      caption: String(m.caption_text || "").slice(0, 280),
    };
  });
  return {
    followers: Number(u.follower_count || 0),
    fullName: u.full_name as string | undefined,
    bio: String(u.biography || ""),
    website: u.external_url as string | undefined,
    avatar: (u.profile_pic_url_hd || u.profile_pic_url) as string | undefined,
    email: (u.public_email as string | undefined) || undefined,
    phone: u.public_phone_country_code && u.public_phone_number ? `${u.public_phone_country_code}${u.public_phone_number}` : undefined,
    city: u.city_name as string | undefined,
    mediaCount: Number(u.media_count || 0),
    posts: posts.sort((a, b) => (b.at || 0) - (a.at || 0)),
  };
}

function buildAudit(ig: NonNullable<Awaited<ReturnType<typeof fetchIg>>>) {
  const posts = ig.posts;
  const n = posts.length;
  const f = Math.max(1, ig.followers);
  const engs = posts.map((p) => ((p.likes + p.comments) / f) * 100);
  const eng = n ? engs.reduce((a, b) => a + b, 0) / n : 0;
  const daysSince = posts[0]?.at ? Math.floor((Date.now() - posts[0].at) / DAY) : 999;
  const last30 = posts.filter((p) => p.at && Date.now() - p.at < 30 * DAY).length;
  const reels = posts.filter((p) => p.video).length;
  const best = n ? Math.max(...engs) : 0;
  const bestX = eng > 0 ? best / eng : 0;
  const bestPost = posts[engs.indexOf(best)];
  const reelEng = reels ? posts.filter((p) => p.video).reduce((a, p) => a + (p.likes + p.comments), 0) / reels : 0;
  const imgEng = n - reels ? posts.filter((p) => !p.video).reduce((a, p) => a + (p.likes + p.comments), 0) / (n - reels) : 0;

  const findings: { title: string; detail: string; severity: "high" | "medium" | "good" }[] = [];
  if (eng < 1 && ig.followers >= 500) findings.push({ severity: "high", title: `${eng.toFixed(1)}% average engagement`, detail: `Your last ${n} posts averaged ${eng.toFixed(1)}% engagement on ${ig.followers.toLocaleString()} followers. Hospitality accounts that post creator content usually sit between 1% and 3%.` });
  else if (eng >= 3) findings.push({ severity: "good", title: `${eng.toFixed(1)}% average engagement`, detail: `Your audience is engaged. Creator content would put that engagement in front of new audiences who don't follow you yet.` });
  else findings.push({ severity: "medium", title: `${eng.toFixed(1)}% average engagement`, detail: `Your last ${n} posts averaged ${eng.toFixed(1)}% engagement on ${ig.followers.toLocaleString()} followers.` });
  if (daysSince >= 14) findings.push({ severity: daysSince >= 30 ? "high" : "medium", title: `${daysSince} days since your last post`, detail: `The algorithm favours accounts that post consistently. You posted ${last30} time${last30 === 1 ? "" : "s"} in the last 30 days.` });
  if (reels <= n * 0.25) findings.push({ severity: "high", title: `${reels} of your last ${n} posts were Reels`, detail: `Reels are how hotels reach people who don't already follow them.${reelEng && imgEng && reelEng > imgEng ? ` Yours already earn ${(reelEng / imgEng).toFixed(1)}x the interactions of your photo posts.` : ""}` });
  else if (reelEng && imgEng && reelEng > imgEng * 1.3) findings.push({ severity: "good", title: `Reels earn ${(reelEng / imgEng).toFixed(1)}x more interactions`, detail: `Your Reels clearly outperform photo posts, so more short-form video is the fastest lever.` });
  if (bestX >= 2.5 && bestPost) findings.push({ severity: "good", title: `Your best post did ${bestX.toFixed(1)}x your average`, detail: `One recent post earned ${bestX.toFixed(1)}x your average engagement. That's the kind of content creators can make on repeat.` });

  let teaser: string;
  if (eng < 1 && ig.followers >= 500) teaser = `your last ${n} posts averaged ${eng.toFixed(1)}% engagement`;
  else if (daysSince >= 21 && daysSince < 999) teaser = `no new Instagram post in ${daysSince} days`;
  else if (reels <= n * 0.25) teaser = `only ${reels} of your last ${n} posts were Reels`;
  else if (bestX >= 2) teaser = `your best recent post got ${bestX.toFixed(1)}x your average engagement`;
  else teaser = `your last ${n} posts averaged ${eng.toFixed(1)}% engagement`;

  return {
    followers: ig.followers, posts_analyzed: n, engagement: Number(eng.toFixed(2)), days_since_post: daysSince,
    posts_last_30: last30, reels, best_x: Number(bestX.toFixed(1)), best_post_url: bestPost?.code ? `https://www.instagram.com/p/${bestPost.code}/` : undefined,
    best_post: bestPost ? { image: bestPost.image, caption: bestPost.caption, likes: bestPost.likes, comments: bestPost.comments, views: bestPost.views, video: bestPost.video, at: bestPost.at } : undefined,
    findings, teaser,
  };
}

const IG_CACHE_TTL = 2 * DAY; // Instagram CDN image URLs in the cached posts expire quickly
// 402/408/429/5xx from the provider, or no HTTP status at all (network, timeout, abort).
const IG_TRANSIENT = /\b(402|408|429|5\d\d)\b|fetch failed|timeout|timed out|aborted|network|ECONN|ETIMEDOUT|EAI_AGAIN/i;

async function cheapFollowers(handle: string): Promise<number | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(`https://www.instagram.com/${encodeURIComponent(handle)}/`, { signal: ctrl.signal, headers: { "User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)" } });
    clearTimeout(t);
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 200_000);
    const m = html.match(/content="([\d.,]+)\s*([KkMm])?\s+Followers/);
    if (!m) return null;
    const n = parseFloat(m[1].replace(/,/g, ""));
    if (!isFinite(n)) return null;
    return Math.round(n * (/k/i.test(m[2] || "") ? 1e3 : /m/i.test(m[2] || "") ? 1e6 : 1));
  } catch { return null; }
}

export const cacheIg = internalMutation({
  args: { id: v.id("prospects"), handle: v.string(), data: v.any() },
  handler: async (ctx, { id, handle, data }) => { await ctx.db.patch(id, { ig_cache: { handle, at: Date.now(), data } }); },
});

const IG_RESERVED = new Set(["p", "reel", "reels", "explore", "accounts", "stories", "tv", "share", "instagram"]);
async function igFromWebsite(website?: string): Promise<string | undefined> {
  if (!website) return undefined;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(website.startsWith("http") ? website : `https://${website}`, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (Macintosh) Chrome/128 Safari/537.36" } });
    clearTimeout(t);
    const html = (await res.text()).slice(0, 600_000);
    for (const m of html.matchAll(/instagram\.com\/([A-Za-z0-9_.]{2,30})/g)) {
      const h = m[1].replace(/\.$/, "").toLowerCase();
      if (!IG_RESERVED.has(h)) return h;
    }
  } catch { /* unreachable site */ }
  return undefined;
}

// ─── Decision maker from the hotel's own site ────────────────────────────────
function htmlToText(html: string) {
  return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&amp;|&#39;|&quot;/g, " ").replace(/\s+/g, " ");
}

async function findDecisionMaker(website?: string): Promise<{ name: string; role: string } | null> {
  if (!website) return null;
  let base: URL;
  try { base = new URL(website.startsWith("http") ? website : `https://${website}`); } catch { return null; }
  let text = "";
  for (const path of ["/", "/about", "/about-us", "/our-story", "/team", "/contact"]) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(new URL(path, base).toString(), { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (Macintosh) Chrome/128 Safari/537.36" } });
      clearTimeout(t);
      if (res.ok) text += " " + htmlToText((await res.text()).slice(0, 400_000)).slice(0, 5000);
    } catch { /* skip page */ }
    if (text.length > 16_000) break;
  }
  if (text.length < 200) return null;
  try {
    const out = await llmChat([
      { role: "system", content: "Extract one real person from hotel website text. Return JSON only." },
      { role: "user", content: `From this hotel website text, find the person most responsible for marketing decisions: marketing/PR/social media manager first, then owner/founder, then general manager. Only use a name that appears verbatim in the text. Return {"name":"Full Name","role":"Their role"} or {"name":null}.\n\n${text.slice(0, 15000)}` },
    ], 200, 30_000);
    const j = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
    if (!j?.name || !text.includes(j.name) || j.name.trim().split(/\s+/).length < 2 || j.name.split(" ").length > 4) return null;
    if (/\b(chef|sous|cook|bartender|sommelier|server|housekeep)/i.test(`${j.name} ${j.role || ""}`)) return null;
    return { name: String(j.name), role: String(j.role || "") };
  } catch { return null; }
}

// ─── Listing copy ────────────────────────────────────────────────────────────
// Template copy (no LLM): fast and predictable. Ideas and vibe tags come from
// keywords in the bio and recent captions; hosts edit the draft before publishing.
const IDEA_THEMES: { re: RegExp; idea: (h: string) => string; tags: string[] }[] = [
  { re: /beach|ocean|sea\b|seaside|shore|sand/i, idea: () => "Golden-hour Reel from the beach to your doorstep", tags: ["Beachfront", "Tropical"] },
  { re: /pool|swim/i, idea: () => "Slow pool-day POV Reel", tags: ["Tropical"] },
  { re: /surf/i, idea: () => "Dawn surf session and the walk back for breakfast", tags: ["Adventure"] },
  { re: /breakfast|restaurant|kitchen|chef|dining|brunch|cocktail|bar\b|coffee/i, idea: (h) => `A full day of eating and drinking at ${h}`, tags: [] },
  { re: /spa|yoga|wellness|massage|retreat|sauna/i, idea: () => "Wellness morning: spa, yoga or a quiet reset", tags: ["Wellness"] },
  { re: /hike|mountain|volcano|trail|jungle|forest/i, idea: () => "Adventure day out from the hotel and back by sunset", tags: ["Adventure", "Mountain View"] },
  { re: /histor|heritage|since 1|original|vintage|classic/i, idea: (h) => `The story behind ${h}: details guests miss`, tags: ["Historic"] },
  { re: /downtown|city|neighbou?rhood|walk to|district/i, idea: () => "Neighbourhood guide: where to eat and wander nearby", tags: ["Urban"] },
  { re: /garden|eco|sustainab|farm|organic/i, idea: () => "Behind the scenes of your garden and sustainable touches", tags: ["Eco-Friendly"] },
  { re: /romantic|honeymoon|couple/i, idea: () => "Couples' getaway story from check-in to sunset", tags: ["Romantic"] },
  { re: /pet|dog/i, idea: () => "A stay through the eyes of a travelling dog", tags: ["Pet-Friendly"] },
];

function draftListingCopy(hotel: string, p: any, ig: any) {
  const text = [ig.bio, ...ig.posts.slice(0, 12).map((x: Post) => x.caption || "")].join("\n");
  const hits = IDEA_THEMES.filter((t) => t.re.test(text));
  const ideas = [`Room tour Reel: arriving at ${hotel}`, ...hits.map((t) => t.idea(hotel)), `24 hours at ${hotel}`]
    .filter((x, i, arr) => arr.indexOf(x) === i).slice(0, 3);
  if (ideas.length < 3) ideas.push(`Local guide: the best spots near ${hotel}`);
  const vibe_tags = Array.from(new Set(["Cozy", ...hits.flatMap((t) => t.tags)])).filter((t) => VIBE_TAG_POOL.includes(t)).slice(0, 4);
  const city = p.location || ig.city || undefined;
  const where = [city, p.country].filter(Boolean).join(", ");
  const bio = String(ig.bio || "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  const about = `${hotel} is a boutique stay${where ? ` in ${where}` : ""}.${bio ? ` ${bio}` : ""}`;
  const brief = `We're looking for creators to capture what a stay at ${hotel} actually feels like. Ideas we'd love to see: ${ideas.map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join("; ")}.`;
  return { city: undefined as string | undefined, country: undefined as string | undefined, about, brief, ideas: ideas.slice(0, 3), perks: [] as string[], vibe_tags };
}

async function rehost(ctx: any, url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  try {
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const blob = await res.blob();
    if (blob.size < 5000) return undefined;
    const id = await ctx.storage.store(blob);
    return (await ctx.storage.getUrl(id)) || undefined;
  } catch { return undefined; }
}

// ─── Email ───────────────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export type Variant = "A" | "B" | "C";
const VARIANTS: Variant[] = ["A", "B", "C"];
const SIGNOFF = "Warmly,\nBenjamin\nFounder, Collabnb\nWhatsApp +1 623-221-2170";

function variantSubject(v: Variant, hotel: string, teaser: string) {
  if (v === "B") return `Fresh Reels for ${hotel}, without the shoot`;
  if (v === "C") return `I put together a few notes on ${hotel}`;
  return `${hotel}: ${teaser}`;
}

// Each variant: paragraphs before the teaser box, after it, then CTA, then closing line.
// {AUDIT} marks the audit link sentence.
function variantCopy(v: Variant, hotel: string) {
  if (v === "B") return {
    lead: `Most boutique stays I talk to have the same problem: beautiful rooms, and not enough new content to show them off. I looked at ${hotel}'s Instagram and saw it there too:`,
    body: [
      `I'm Benjamin, and I run Collabnb. We match independent stays with vetted travel creators. They stay with you, then shoot Reels and photos you're free to use on your own channels. You host the room, and they handle the content.`,
      `I've put what I found in a short audit of your account. {AUDIT}`,
      `If you'd like to try it, we'll set up your listing for you from your existing feed: photos, location, and a creator brief aimed at the gaps above. It takes one click.`,
    ],
    auditLabel: "Read the audit.",
    close: "Founding Hosts join free, and you review everything before it goes live.",
  };
  if (v === "C") return {
    lead: `I spent a few minutes on ${hotel}'s Instagram this week. The quickest win I found:`,
    body: [
      `The notes are here: {AUDIT} It's free, and you don't need to sign up.`,
      `I'm Benjamin from Collabnb. We send travel creators to independent stays like yours: they stay, and you get Reels and photos to post. To make it easy, your listing is ready to build. One click pulls your best photos and location from your feed and writes the creator brief for you.`,
    ],
    auditLabel: "Read the audit.",
    close: "Free for our first hotels, and nothing is public until you say so.",
  };
  return {
    lead: `I'm Benjamin, founder of Collabnb. I ran a quick audit of ${hotel}'s Instagram, and one number stood out:`,
    body: [
      `{AUDIT} (free, no signup).`,
      `Collabnb connects boutique stays with pre-vetted creators who make Reels and photos in exchange for a stay. Your listing is one click away: we build it for you from your feed, with your best photos, your location and a creator brief built around the gaps in the audit. No password or signup form.`,
    ],
    auditLabel: "Read the full audit",
    close: "It's free for Founding Hosts, and nothing goes live until you publish.",
  };
}

function emailParts(o: { variant: Variant; greeting: string; hotel: string; teaser: string; auditUrl: string; buildUrl: string }) {
  const c = variantCopy(o.variant, o.hotel);
  const teaser = o.teaser.charAt(0).toUpperCase() + o.teaser.slice(1);
  const text = [
    o.greeting,
    `${c.lead} ${o.teaser}.`,
    ...c.body.map((b) => b.replace("{AUDIT}", `${c.auditLabel}\n${o.auditUrl}\n`)),
    `Build my listing:\n${o.buildUrl}`,
    c.close,
    SIGNOFF,
  ].join("\n\n");

  const p = (s: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#1f2a24">${s}</p>`;
  const auditLink = `<a href="${o.auditUrl}" style="color:#3f6b52;font-weight:bold">${esc(c.auditLabel)}</a>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6f3" bgcolor="#f4f6f3">
<table width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f6f3" style="background:#f4f6f3"><tr><td align="center" style="padding:28px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;font-family:Helvetica,Arial,sans-serif">
<tr><td style="line-height:0;border-radius:14px 14px 0 0;overflow:hidden"><img src="${BANNER}" width="560" alt="Collabnb: where boutique stays and creators collab" style="display:block;width:100%;height:auto;border:0;border-radius:14px 14px 0 0"></td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:0 0 14px 14px;padding:28px 26px">
${p(esc(o.greeting))}
${p(esc(c.lead))}
<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px"><tr><td bgcolor="#e8f4ec" style="background:#e8f4ec;border-radius:10px;padding:14px 16px;font-size:16px;font-weight:bold;color:#1f2a24">${esc(teaser)}</td></tr></table>
${c.body.map((b) => p(esc(b).replace("{AUDIT}", auditLink))).join("\n")}
<table cellpadding="0" cellspacing="0" style="margin:4px 0 20px"><tr><td bgcolor="#3f6b52" style="background:#3f6b52;border-radius:999px;padding:13px 26px"><a href="${o.buildUrl}" style="text-decoration:none"><font color="#ffffff" style="color:#ffffff;font-size:15px;font-weight:bold">Build my listing</font></a></td></tr></table>
${p(esc(c.close))}
${p(esc(SIGNOFF).replace(/\n/g, "<br>"))}
</td></tr>
<tr><td align="center" style="padding:22px 0 0;font-size:12px;color:#6b7a70"><img src="${LOGO}" width="80" alt="Collabnb" style="display:block;margin:0 auto 8px">Collabnb · Lombok, Indonesia</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}

// Follow-ups: plain-text replies in the same thread. Each one stops once the hotel clicks Build my listing.
const FOLLOWUP_GAPS_DAYS = [3, 4, 7]; // day 3, day 7, day 14 after the first email
function followUpText(n: number, greeting: string, hotel: string, buildUrl: string, auditUrl: string) {
  if (n === 1) return `${greeting}

Quick follow-up on the audit I sent. In case it helps to picture it: a creator books one or two nights at ${hotel} on dates that suit you, posts a few Reels and stories while they're there, and you keep the photos and video for your own feed and website. You approve every creator first.

Your listing is still ready to build:
${buildUrl}

Benjamin`;
  if (n === 2) return `${greeting}

One thing I should have said more clearly: there's no fee, no contract and no minimum. You choose which creators to accept, on which dates, and you can pause your listing any time. The only cost to you is a room on a night it would otherwise be empty.

If that sounds fair, here's ${hotel}'s listing:
${buildUrl}

Benjamin`;
  return `${greeting}

I won't keep filling your inbox, so this is my last note. If creator stays aren't a priority right now, that's completely fine, and the audit is yours to keep:
${auditUrl}

If you'd like to try it later, your listing will be waiting here:
${buildUrl}

Thanks for reading,
Benjamin`;
}

async function sendEmail(to: string, subject: string, html: string, text: string, bcc?: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.OUTREACH_FROM || FALLBACK_FROM,
      reply_to: REPLY_TO,
      to: [to],
      ...(bcc && bcc.toLowerCase() !== to.toLowerCase() ? { bcc: [bcc] } : {}),
      subject, html, text,
    }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Resend ${res.status}: ${body}`);
  return body;
}

function newToken(hotel: string) {
  const slug = hotel.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "hotel";
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(9))).map((b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
  return `${slug}-${rand}`;
}

// ─── Step 1, every hotel: audit + email (no claim, no account, no photos) ────
export const processOne = internalAction({
  args: { id: v.id("prospects"), cap: v.optional(v.number()), preview: v.optional(v.boolean()), variant: v.optional(v.string()) },
  handler: async (ctx, { id, cap, preview, variant: forced }): Promise<any> => {
    const p: any = await ctx.runQuery(internal.prospects.getById, { id });
    if (!p) return { skipped: "missing" };
    const skip = async (reason: string) => {
      if (!preview) await ctx.runMutation(internal.autoOutreach.markSkipped, { id, reason });
      return { skipped: reason, hotel: p.display_name };
    };
    if (!preview && cap !== undefined && (await ctx.runQuery(internal.autoOutreach.sentTodayCount, {})) >= cap) return { skipped: "cap reached" };

    const handle = realHandle(p) || (await igFromWebsite(p.website));
    if (!handle) return skip("no instagram handle");
    let ig: Awaited<ReturnType<typeof fetchIg>>;
    const cache = p.ig_cache;
    if (cache && cache.handle === handle && Date.now() - cache.at < IG_CACHE_TTL && cache.data) ig = cache.data;
    else {
      // Free pre-check before the paid fetch: public follower count from the profile's meta tags.
      const pre = await cheapFollowers(handle);
      if (pre != null && pre > MAX_FOLLOWERS * 1.15) return skip(`too large for boutique outreach (${pre} followers, pre-check)`);
      if (pre != null && pre < 80) return skip("private, inactive or tiny instagram (pre-check)");
      try { ig = await fetchIg(handle); } catch (e: any) {
        const msg = String(e?.message || e);
        const tries = (p.outreach_log || []).filter((x: any) => x.type === "auto_retry_later" && String(x.note || "").startsWith("instagram")).length;
        if (IG_TRANSIENT.test(msg) && tries < 5) {
          // Not tagged auto-skip, so the next run retries; logged so it isn't silent.
          if (!preview) await ctx.runMutation(internal.autoOutreach.logEvent, { id, type: "auto_retry_later", note: `instagram provider unavailable (try ${tries + 1}): ${msg.slice(0, 80)}` });
          return { skipped: `instagram provider unavailable, retry later: ${msg.slice(0, 80)}` };
        }
        return skip(`instagram fetch failed: ${msg.slice(0, 80)}`);
      }
      // Keep the paid result so a later requeue (email found by hand) doesn't pay twice.
      if (!preview && ig) await ctx.runMutation(internal.autoOutreach.cacheIg, { id, handle, data: JSON.parse(JSON.stringify(ig)) });
    }
    if (!ig || ig.posts.length < 3 || ig.followers < 100) return skip("private, inactive or tiny instagram");
    if (ig.followers > MAX_FOLLOWERS) return skip("too large for boutique outreach");

    const website = p.website || ig.website;
    let email = validEmail(p.marketing_email) ? p.marketing_email : undefined;
    let phone = p.whatsapp;
    if (!email) {
      const found = await findMarketingContact({ ...p, website });
      email = validEmail(found.email) ? found.email : validEmail(ig.email) ? ig.email : undefined;
      phone = phone || found.phone || ig.phone;
    }
    if (!email) return skip("no email found");
    if (await ctx.runQuery(internal.autoOutreach.profileExists, { email })) return skip("email already has a Collabnb account");
    if (!preview && (await ctx.runQuery(internal.autoOutreach.alreadyAudited, { email, handle }))) return skip("same email or instagram already audited");
    const chain = detectChain({ display_name: p.display_name, website: `https://${email.split("@")[1]}` } as any) || detectChain({ display_name: p.display_name, website } as any);
    if (chain) return skip(`chain or management group (${chain.group})`);
    if (GENERIC_INBOX.test(email) && !p.decision_maker_name) return skip("generic front-desk inbox only");

    const hotel = String(p.display_name || ig.fullName || handle).replace(/\s*[|·•-]\s.*$/, "").trim().slice(0, 80);
    const okName = (n?: string, r?: string) => !!n && n.trim().split(/\s+/).length >= 2 && !/\b(chef|sous|cook|bartender|sommelier|server|housekeep)/i.test(`${n} ${r || ""}`);
    const dm = okName(p.decision_maker_name, p.decision_maker_role) ? { name: p.decision_maker_name, role: p.decision_maker_role || "" } : await findDecisionMaker(website);
    const first = dm?.name?.split(" ")[0];
    const greeting = first ? `Hi ${first},` : `Hi ${hotel} team,`;
    const audit = buildAudit(ig);
    const token = newToken(hotel);
    const auditUrl = `https://collabnb.com/audit/${token}`;
    const buildUrl = `${auditUrl}?build=1`;
    const pick = (VARIANTS as string[]).includes(forced || "") ? (forced as Variant) : undefined;
    if (preview) {
      const variant = pick || "A";
      const subject = variantSubject(variant, hotel, audit.teaser);
      const { text } = emailParts({ variant, greeting, hotel, teaser: audit.teaser, auditUrl, buildUrl });
      return { hotel, handle, email, decisionMaker: dm, variant, subject, text, audit };
    }
    const variant: Variant = pick || (await ctx.runMutation(internal.autoOutreach.nextVariant, {}));
    const subject = variantSubject(variant, hotel, audit.teaser);
    const { html, text } = emailParts({ variant, greeting, hotel, teaser: audit.teaser, auditUrl, buildUrl });

    const [avatar, bestImage] = await Promise.all([rehost(ctx, ig.avatar), rehost(ctx, audit.best_post?.image)]);
    if (audit.best_post) audit.best_post.image = bestImage;
    const reserved = await ctx.runMutation(internal.autoOutreach.createAudit, {
      token, prospect_id: id, hotel_name: hotel, email, handle,
      website, phone, city: ig.city || p.location || undefined, country: p.country || undefined,
      greeting, subject, variant,
      audit: { ...audit, hotel, handle, avatar, created_at: Date.now() },
    });
    if (!reserved) return skip("same email or instagram already audited");

    const settings: Record<string, string> = await ctx.runQuery(internal.admin.getSettingsInternal, {});
    try {
      await sendEmail(email, subject, html, text, readConfig(settings).bcc);
    } catch (e: any) {
      const msg = String(e?.message || e).slice(0, 120);
      // Free the audit row so tomorrow's run can build a fresh one; it also stops a failed send counting against today's budget.
      await ctx.runMutation(internal.autoOutreach.deleteUnsentAudit, { token });
      const tries = (p.outreach_log || []).filter((x: any) => x.type === "auto_retry_later" && String(x.note || "").startsWith("send failed")).length;
      // 400/422 = Resend rejected the address itself; anything else (429, 5xx, bad key) is worth retrying, up to 4 times.
      if (/Resend (400|422)\b/.test(msg) || tries >= 4) return skip(`send failed: ${msg}`);
      await ctx.runMutation(internal.autoOutreach.logEvent, { id, type: "auto_retry_later", note: `send failed (try ${tries + 1}): ${msg}` });
      return { skipped: `send failed, retry later: ${msg}`, hotel: p.display_name };
    }

    const nudge = `Hi${first ? ` ${first}` : ""}! I just sent ${first ? "you" : `the ${hotel} team`} a quick Instagram audit at ${email}. Short version: ${audit.teaser}. There's also a one-click button in there that builds ${hotel} a ready-to-publish Collabnb listing from your feed. Happy to walk you through it here.`;
    await ctx.runMutation(internal.autoOutreach.markSent, {
      id, token, email, nudge,
      dmName: dm?.name, dmRole: dm?.role, phone,
      nudgeDate: new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10),
    });
    await ctx.scheduler.runAfter(FOLLOWUP_GAPS_DAYS[0] * DAY, internal.autoOutreach.followUp, { id, token, n: 1 });
    return { sent: true, hotel, token, variant };
  },
});

// Old scheduled jobs (no n) count as follow-up 1. A reply, a bounce/complaint (Resend webhook) or a click on
// Build my listing stops the sequence.
export const followUp = internalAction({
  args: { id: v.id("prospects"), token: v.string(), n: v.optional(v.number()) },
  handler: async (ctx, { id, token, n = 1 }) => {
    const p: any = await ctx.runQuery(internal.prospects.getById, { id });
    const a: any = await ctx.runQuery(internal.autoOutreach.getAuditInternal, { token });
    if (!p || !a) return { skipped: "missing" };
    if (a.claim_token || a.build_step || a.built_at) return { skipped: "clicked build" };
    if ((a.followups_sent || 0) >= n) return { skipped: "already sent" };
    if (a.suppressed_at) return { skipped: `suppressed (${a.suppressed_reason || "bounce"})` };
    if (p.replied_at || p.status === "replied" || p.status === "signed" || p.status === "declined") {
      await ctx.runMutation(internal.autoOutreach.logEvent, { id, type: "auto_followups_stopped", note: `follow-up ${n} not sent: hotel replied` });
      return { skipped: "replied" };
    }
    if (!(await ctx.runMutation(internal.autoOutreach.lockFollowUp, { token }))) return { skipped: "another follow-up send is in flight" };
    const buildUrl = `https://collabnb.com/audit/${token}?build=1`;
    const auditUrl = `https://collabnb.com/audit/${token}`;
    const text = followUpText(n, a.greeting, a.hotel_name, buildUrl, auditUrl);
    const link = (u: string) => `<a href="${u}" style="color:#3f6b52">${u}</a>`;
    const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#1f2a24">${esc(text).split(buildUrl).join(link(buildUrl)).split(auditUrl + "<").join(link(auditUrl) + "<").replace(/\n/g, "<br>")}</div>`;
    const settings: Record<string, string> = await ctx.runQuery(internal.admin.getSettingsInternal, {});
    try {
      await sendEmail(a.email, `Re: ${a.subject}`, html, text, readConfig(settings).bcc);
    } catch (e: any) {
      // Retry the same step about a day later, up to 3 times, instead of letting the sequence die silently.
      const tries = (a.followup_retries || 0) + 1;
      const msg = String(e?.message || e).slice(0, 120);
      await ctx.runMutation(internal.autoOutreach.logEvent, { id, type: "auto_retry_later", note: `follow-up ${n} send failed (try ${tries}): ${msg}` });
      if (tries > 3 || /Resend (400|422)\b/.test(msg)) return { failed: true, n, error: msg };
      await ctx.runMutation(internal.autoOutreach.patchAudit, { token, patch: { followup_retries: tries, followup_lock_at: undefined } });
      await ctx.scheduler.runAfter(DAY, internal.autoOutreach.followUp, { id, token, n });
      return { retryInDay: true, n, tries };
    }
    await ctx.runMutation(internal.autoOutreach.patchAudit, { token, patch: { followups_sent: n, last_followup_at: Date.now(), followup_retries: 0, followup_lock_at: undefined } });
    const replied = !!p.replied_at || p.status === "replied";
    await ctx.runMutation(internal.autoOutreach.logEvent, { id, type: "email_sent", note: `auto-followup-${n}${replied ? " (already replied)" : ""}` });
    if (n < FOLLOWUP_GAPS_DAYS.length) await ctx.scheduler.runAfter(FOLLOWUP_GAPS_DAYS[n] * DAY, internal.autoOutreach.followUp, { id, token, n: n + 1 });
    return { sent: true, n, replied };
  },
});

// Demo for Ben: clones a real audit (default: newest) under a new token + email, sends that variant's email.
export const sendDemo = internalAction({
  args: { to: v.string(), from: v.optional(v.string()), variant: v.optional(v.string()) },
  handler: async (ctx, { to, from, variant }): Promise<any> => {
    const src: any = await ctx.runMutation(internal.autoOutreach.insertDemoAudit, { to, from, token: newToken("demo") });
    if (!src) return { error: "no source audit" };
    if (!src.audit.best_post?.image) {
      try {
        const ig = await fetchIg(src.handle);
        if (ig) {
          const fresh: any = buildAudit(ig);
          if (fresh.best_post) fresh.best_post.image = await rehost(ctx, fresh.best_post.image);
          src.audit = { ...src.audit, ...fresh, created_at: Date.now() };
          await ctx.runMutation(internal.autoOutreach.patchAudit, { token: src.token, patch: { audit: src.audit } });
        }
      } catch { /* fall back to the cloned audit */ }
    }
    const v_ = ((VARIANTS as string[]).includes(variant || "") ? variant : "A") as Variant;
    const auditUrl = `https://collabnb.com/audit/${src.token}`;
    const subject = variantSubject(v_, src.hotel_name, src.audit.teaser);
    const { html, text } = emailParts({ variant: v_, greeting: src.greeting, hotel: src.hotel_name, teaser: src.audit.teaser, auditUrl, buildUrl: `${auditUrl}?build=1` });
    await sendEmail(to, subject, html, text);
    return { sent: true, hotel: src.hotel_name, auditUrl };
  },
});

export const insertDemoAudit = internalMutation({
  args: { to: v.string(), from: v.optional(v.string()), token: v.string() },
  handler: async (ctx, { to, from, token }) => {
    const rows = (await ctx.db.query("hotel_audits").collect()) as any[];
    const src = (from ? rows.filter((r) => r.token === from || r.hotel_name.toLowerCase().includes(from.toLowerCase())) : rows.filter((r) => !r.demo))
      .sort((x, y) => y.created_at - x.created_at)[0];
    if (!src) return null;
    const row = {
      token, prospect_id: src.prospect_id, hotel_name: src.hotel_name, email: to, handle: src.handle,
      website: src.website, phone: src.phone, city: src.city, country: src.country,
      greeting: src.greeting, subject: src.subject, variant: src.variant, audit: { ...src.audit, created_at: Date.now() },
      demo: true, created_at: Date.now() - 10 * 60_000,
    };
    await ctx.db.insert("hotel_audits", row);
    return row;
  },
});

export const nextVariant = internalMutation({
  args: {},
  handler: async (ctx): Promise<Variant> => {
    const row = await ctx.db.query("admin_settings").withIndex("by_key", (q) => q.eq("key", "auto_outreach_variant_seq")).first();
    const seq = Number(row?.value || 0);
    if (row) await ctx.db.patch(row._id, { value: String(seq + 1) });
    else await ctx.db.insert("admin_settings", { key: "auto_outreach_variant_seq", value: "1" });
    return VARIANTS[seq % VARIANTS.length];
  },
});

// ─── Step 2, only on click: build the one-click claim ────────────────────────
// Steps drive the loading screen: 1 photos, 2 listing copy, 3 account, 4 done.
export const requestBuild = mutation({
  args: { token: v.string(), human: v.optional(v.object({ ms: v.number(), n: v.number(), trusted: v.boolean() })) },
  handler: async (ctx, { token, human }) => {
    const a = await ctx.db.query("hotel_audits").withIndex("by_token", (q) => q.eq("token", token)).unique();
    if (!a) return { ok: false };
    if (a.claim_token || (a.build_step && a.build_step > 0 && !a.build_error)) return { ok: true };
    // Security scanners open the email link and click the button within minutes of delivery.
    const retryAt = lastSendAt(a) + BOT_WINDOW;
    if (!a.demo && Date.now() < retryAt) {
      await ctx.db.patch(a._id, { bot_build_attempts: (a.bot_build_attempts || 0) + 1 });
      return { ok: false, retryAt };
    }
    // Scanners that click later than BOT_WINDOW: require real, trusted pointer/keyboard activity on the page
    // and a few seconds of dwell time. A person who trips this just taps the button again.
    if (!a.demo && !(human && human.trusted && human.n >= 2 && human.ms >= 3000)) {
      await ctx.db.patch(a._id, { bot_build_attempts: (a.bot_build_attempts || 0) + 1 });
      return { ok: false, needsHuman: true };
    }
    await ctx.db.patch(a._id, { build_step: 1, build_error: undefined, build_started_at: Date.now(), build_photos: [], human_confirmed: true });
    await ctx.scheduler.runAfter(0, internal.autoOutreach.buildClaim, { token });
    return { ok: true };
  },
});

export const buildClaim = internalAction({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const a: any = await ctx.runQuery(internal.autoOutreach.getAuditInternal, { token });
    if (!a || a.claim_token) return;
    const step = (patch: Record<string, any>) => ctx.runMutation(internal.autoOutreach.patchAudit, { token, patch });
    try {
      const ig = await fetchIg(a.handle);
      if (!ig) throw new Error("Instagram profile unavailable");
      const photos: string[] = [];
      const candidates = ig.posts.filter((x) => x.image && !x.video).concat(ig.posts.filter((x) => x.image && x.video)).slice(0, 10);
      const avatarP = a.audit?.avatar ? Promise.resolve(a.audit.avatar) : rehost(ctx, ig.avatar);
      await Promise.all(candidates.map(async (post) => {
        const url = await rehost(ctx, post.image);
        if (url && photos.length < 8) { photos.push(url); await step({ build_photos: [...photos] }); }
      }));
      await step({ build_step: 2 });
      const copy = draftListingCopy(a.hotel_name, { location: a.city, country: a.country }, ig);
      await step({ build_step: 3, build_ideas: copy.ideas });
      const avatar = await avatarP;
      const username = (a.handle.replace(/[^a-z0-9_]/g, "") || "host").slice(0, 30);
      const res: any = await ctx.runMutation(internal.claims.createClaim, {
        hotel_name: a.hotel_name,
        email: a.email,
        host: { full_name: a.hotel_name, username, avatar_url: avatar, instagram_handle: a.handle },
        preview: { avatar_url: avatar, instagram_handle: a.handle },
        prefill: {
          title: a.hotel_name,
          location_city: copy.city || a.city,
          location_country: copy.country || a.country,
          property_url: a.website,
          contact_phone: a.phone,
          about: copy.about,
          collaboration_brief: copy.brief,
          gallery_images: photos,
          vibe_tags: copy.vibe_tags,
          perks: copy.perks,
          nights: 2,
          compensation_type: "hybrid",
          deliverables: [{ type: "ugcReel", quantity: 3 }, { type: "storyFrame", quantity: 4 }, { type: "photo", quantity: 5 }],
        },
      });
      await step({ build_step: 4, claim_token: res.token, built_at: Date.now() });
      if (a.demo) return;
      await ctx.runMutation(internal.autoOutreach.markBuilt, { id: a.prospect_id, token: res.token });
      await ctx.scheduler.runAfter(0, internal.autoOutreach.enrichBuilt, { token });
      if (res.listing_id && res.profile_id) await ctx.scheduler.runAfter(PUBLISH_NUDGE_MS, internal.autoOutreach.publishReminder, { token, listing_id: res.listing_id, profile_id: res.profile_id, claim_token: res.token, stage: 1 });
      // Hot lead: tell Ben right away.
      let alertErr = "";
      for (let tryN = 0; tryN < 2; tryN++) try {
        alertErr = "";
        await sendEmail(REPLY_TO, `🔥 ${a.hotel_name} just built their Collabnb listing`,
          `<p>${esc(a.hotel_name)} (@${esc(a.handle)}, ${esc(a.email)}) clicked "Build my listing" and their draft is ready.</p><p>Audit: https://collabnb.com/audit/${token}<br>Teaser: ${esc(a.audit?.teaser || "")}</p><p>Good moment for a personal WhatsApp or DM, or say "target ${esc(a.hotel_name)}" for the hand-built PDF.</p>`,
          `${a.hotel_name} (@${a.handle}, ${a.email}) clicked "Build my listing". Audit: https://collabnb.com/audit/${token}`);
        break;
      } catch (e: any) { alertErr = String(e?.message || e).slice(0, 150); }
      if (alertErr) await ctx.runMutation(internal.autoOutreach.logEvent, { id: a.prospect_id, type: "alert_failed", note: `hot-lead alert not delivered: ${alertErr}` });
    } catch (e: any) {
      await step({ build_error: String(e?.message || e).slice(0, 200) });
    }
  },
});

// Same-day publish nudge: in-app at +4h, then email at +8h, only while the listing is still a draft.
const PUBLISH_NUDGE_MS = 4 * 3_600_000;
export const publishReminder = internalAction({
  args: { token: v.string(), listing_id: v.string(), profile_id: v.string(), claim_token: v.string(), stage: v.number() },
  handler: async (ctx, args) => {
    const r: any = await ctx.runMutation(internal.autoOutreach.publishNudgeStep, args);
    if (!r?.email) return;
    const url = `https://collabnb.com/claim/${args.claim_token}?go=1`;
    const t: any = await ctx.runQuery(internal.emailTemplates.getCopy, { templateId: "publish_reminder" });
    const { html } = renderTemplate(t, { hotelName: esc(r.hotel) }, url);
    const subject = String(t.subject || "").replace(/\{\{hotelName\}\}/g, r.hotel);
    await ctx.runMutation(internal.claims._markEmailed, { token: args.claim_token });
    const text = `${r.greeting}\n\nYour Collabnb listing for ${r.hotel} is built and waiting, but it isn't published yet, so creators can't find it.\n\nCheck the photos and dates, then hit Publish:\n${url}\n\nBenjamin`;
    try { await sendEmail(r.email, subject, html, text); }
    catch (e: any) { await ctx.runMutation(internal.autoOutreach.patchAudit, { token: args.token, patch: { build_error: `reminder: ${String(e?.message || e).slice(0, 150)}` } }); }
  },
});

export const publishNudgeStep = internalMutation({
  args: { token: v.string(), listing_id: v.string(), profile_id: v.string(), claim_token: v.string(), stage: v.number() },
  handler: async (ctx, args) => {
    const a: any = await ctx.db.query("hotel_audits").withIndex("by_token", (q) => q.eq("token", args.token)).unique();
    const listing: any = await ctx.db.get(args.listing_id as any).catch(() => null);
    if (!a || !listing || a.bot_build) return null;
    if (listing.status === "published") { if (!a.published_at) await ctx.db.patch(a._id, { published_at: Date.now() }); return null; }
    await ctx.db.patch(a._id, { publish_reminders: args.stage });
    if (args.stage === 1) {
      await ctx.db.insert("notifications", {
        user_id: args.profile_id, type: "publish_reminder",
        title: "Your listing is ready to publish",
        body: `${a.hotel_name} is built but not live yet. Check it over and hit Publish so creators can find you.`,
        link: "/host", read: false, created_at: Date.now(),
      });
      await ctx.scheduler.runAfter(PUBLISH_NUDGE_MS, internal.autoOutreach.publishReminder, { ...args, stage: 2 });
      return null;
    }
    return { email: a.email, hotel: a.hotel_name, greeting: a.greeting || "Hi there," };
  },
});

// ─── Writes ──────────────────────────────────────────────────────────────────
export const createAudit = internalMutation({
  args: {
    token: v.string(), prospect_id: v.id("prospects"), hotel_name: v.string(), email: v.string(), handle: v.string(),
    website: v.optional(v.string()), phone: v.optional(v.string()), city: v.optional(v.string()), country: v.optional(v.string()),
    greeting: v.string(), subject: v.string(), variant: v.optional(v.string()), audit: v.any(),
  },
  // Re-checks inside the mutation (serialized) so two parallel sends can't both claim the same hotel.
  handler: async (ctx, a) => {
    if (await auditExists(ctx, a.email, a.handle)) return false;
    await ctx.db.insert("hotel_audits", { ...a, email: a.email.toLowerCase().trim(), handle: a.handle.toLowerCase(), created_at: Date.now() });
    return true;
  },
});

export const patchAudit = internalMutation({
  args: { token: v.string(), patch: v.any() },
  handler: async (ctx, { token, patch }) => {
    const a = await ctx.db.query("hotel_audits").withIndex("by_token", (q) => q.eq("token", token)).unique();
    if (a) await ctx.db.patch(a._id, patch);
  },
});

export const lockFollowUp = internalMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const a: any = await ctx.db.query("hotel_audits").withIndex("by_token", (q) => q.eq("token", token)).unique();
    if (!a) return false;
    if (a.followup_lock_at && Date.now() - a.followup_lock_at < 10 * 60_000) return false;
    await ctx.db.patch(a._id, { followup_lock_at: Date.now() });
    return true;
  },
});

// Resend webhook (http.ts): a hard bounce, complaint or suppression stops every further send to that address.
export const markSuppressed = internalMutation({
  args: { email: v.string(), reason: v.string() },
  handler: async (ctx, { email, reason }) => {
    const e = email.toLowerCase().trim();
    const audits = await ctx.db.query("hotel_audits").withIndex("by_email", (q) => q.eq("email", e)).collect();
    for (const a of audits as any[]) {
      if (a.demo) continue;
      if (!a.suppressed_at) await ctx.db.patch(a._id, { suppressed_at: Date.now(), suppressed_reason: reason });
      const p: any = await ctx.db.get(a.prospect_id);
      if (p) await ctx.db.patch(p._id, {
        tags: Array.from(new Set([...(p.tags || []), reason])),
        outreach_log: [...(p.outreach_log || []), { at: Date.now(), type: "auto_followups_stopped", note: `${reason}: ${e}` }],
      });
    }
    return { matched: audits.length };
  },
});

// Daily: a scheduled follow-up that never ran (crashed job, deploy gap) is re-run once it is a day overdue.
// Audits mid-retry (followup_retries > 0) are left to their own retry job.
export const overdueFollowUps = internalQuery({
  args: {},
  handler: async (ctx) => {
    const audits = await ctx.db.query("hotel_audits").withIndex("by_creation_time", (q) => q.gte("_creationTime", Date.now() - 40 * DAY)).collect();
    const out: any[] = [];
    for (const a of audits as any[]) {
      const k = a.followups_sent || 0;
      if (a.demo || a.suppressed_at || a.bot_removed_at || k >= FOLLOWUP_DUE_DAYS.length || (a.followup_retries || 0) > 0) continue;
      if (a.claim_token || a.build_step || a.built_at) continue;
      if (Date.now() < a.created_at + FOLLOWUP_DUE_DAYS[k] * DAY + DAY) continue;
      if (a.last_followup_at && Date.now() - a.last_followup_at < 2 * DAY) continue;
      out.push({ id: a.prospect_id, token: a.token, n: k + 1 });
    }
    return out;
  },
});

export const sweepFollowUps = internalAction({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }): Promise<any> => {
    const due: any[] = (await ctx.runQuery(internal.autoOutreach.overdueFollowUps, {})).slice(0, 40);
    if (dryRun) return due;
    // Same 90s-ish spacing as the daily run so a backlog doesn't hit Resend in one burst.
    await Promise.all(due.map((d, i) => ctx.scheduler.runAfter(i * 30_000, internal.autoOutreach.followUp, d)));
    return due;
  },
});

// Daily health check: one email to Ben when the run sent nothing or the pool can't fill the cap.
export const claimAlertDay = internalMutation({
  args: {},
  handler: async (ctx) => {
    const key = "auto_outreach_alert_day";
    const row = await ctx.db.query("admin_settings").withIndex("by_key", (q) => q.eq("key", key)).first();
    if (row?.value === todayKey()) return false;
    if (row) await ctx.db.patch(row._id, { value: todayKey() });
    else await ctx.db.insert("admin_settings", { key, value: todayKey() });
    return true;
  },
});

export const healthCheck = internalAction({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }): Promise<any> => {
    const settings: Record<string, string> = await ctx.runQuery(internal.admin.getSettingsInternal, {});
    if (!readConfig(settings).enabled) return { skipped: "disabled" };
    const budget = await ctx.runQuery(internal.autoOutreach.budgetToday, {});
    const full = await loadPool(ctx, 1_000_000);
    const problems: string[] = [];
    if (budget.cap > 0 && full.sentToday === 0) problems.push(`The daily run sent 0 new outreach emails today (cap ${budget.cap}).`);
    if (full.ids.length < budget.cap) problems.push(`Only ${full.ids.length} hotels are eligible to email, under today's cap of ${budget.cap}. Import or find more hotels with an Instagram handle.`);
    const res: any = { sentToday: full.sentToday, cap: budget.cap, eligible: full.ids.length, problems };
    if (!problems.length || dryRun) return res;
    if (!(await ctx.runMutation(internal.autoOutreach.claimAlertDay, {}))) return { ...res, alreadyAlerted: true };
    const text = `Collabnb auto outreach needs a look:\n\n- ${problems.join("\n- ")}\n\nAdmin: https://collabnb.com/admin`;
    await sendEmail(REPLY_TO, "Collabnb auto outreach needs attention", `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6">${esc(text).replace(/\n/g, "<br>")}</div>`, text);
    return { ...res, alerted: true };
  },
});

export const deleteUnsentAudit = internalMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const a: any = await ctx.db.query("hotel_audits").withIndex("by_token", (q) => q.eq("token", token)).unique();
    if (a && !a.demo && !a.followups_sent && !a.claim_token && !a.build_step) await ctx.db.delete(a._id);
  },
});

export const getAuditInternal = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => ctx.db.query("hotel_audits").withIndex("by_token", (q) => q.eq("token", token)).unique(),
});

export const markSent = internalMutation({
  args: { id: v.id("prospects"), token: v.string(), email: v.string(), nudge: v.string(), nudgeDate: v.string(), dmName: v.optional(v.string()), dmRole: v.optional(v.string()), phone: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const p: any = await ctx.db.get(a.id);
    if (!p) return;
    const now = Date.now();
    await ctx.db.patch(a.id, {
      status: "emailed",
      marketing_email: a.email,
      ...(a.dmName && !p.decision_maker_name ? { decision_maker_name: a.dmName, decision_maker_role: a.dmRole } : {}),
      ...(a.phone && !p.whatsapp ? { whatsapp: a.phone.replace(/\D/g, "") } : {}),
      ig_cache: undefined,
      brief_sent_at: now,
      instant_launch_sent_at: now,
      dm_draft: a.nudge,
      dm_angle: "audit-nudge",
      queued_for: a.nudgeDate,
      tags: Array.from(new Set([...(p.tags || []), "auto"])),
      outreach_log: [...(p.outreach_log || []), { at: now, type: "email_sent", note: `auto ${a.token}` }],
    });
  },
});

// ─── Deep contact scrape once a hotel builds its listing ─────────────────────
// A build is the strongest signal we get, so spend the extra fetches here: every
// contact-ish page on their site, mailto/tel/wa.me links, plus the existing
// marketing-email endpoint and decision-maker lookup. Never overwrites a value
// that is already on the prospect.
const CONTACT_PATHS = ["/", "/contact", "/contact-us", "/contacts", "/kontakt", "/contacto", "/about", "/about-us", "/team", "/press", "/media", "/partnerships", "/collaborations", "/collab"];
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const JUNK_EMAIL = /noreply|no-reply|example|sentry|wix|wordpress|domain\.com|\.(png|jpe?g|gif|svg|webp)$|@\d|schema\.org/i;
const emailRank = (e: string) => /marketing|press|media|pr@|partnership|collab|influencer|social/i.test(e) ? 3 : /hello|hi@|info|contact|stay|welcome|reservation|booking|book@/i.test(e) ? 2 : /^[a-z]+(\.[a-z]+)?@/i.test(e) ? 1 : 0;

async function fetchText(url: string, ms = 8000): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (Macintosh) Chrome/128 Safari/537.36" } });
    return res.ok ? (await res.text()).slice(0, 600_000) : "";
  } catch { return ""; } finally { clearTimeout(t); }
}

async function scrapeContacts(website?: string) {
  const out = { emails: [] as string[], whatsapp: undefined as string | undefined, phones: [] as string[], contact_url: undefined as string | undefined, pages: 0 };
  if (!website) return out;
  let base: URL;
  try { base = new URL(website.startsWith("http") ? website : `https://${website}`); } catch { return out; }
  const emails = new Map<string, number>();
  const phones = new Set<string>();
  const seen = new Set<string>();
  const paths = [...CONTACT_PATHS];
  for (let i = 0; i < paths.length && out.pages < 10; i++) {
    const url = new URL(paths[i], base).toString();
    if (seen.has(url)) continue;
    seen.add(url);
    const html = await fetchText(url);
    if (!html) continue;
    out.pages++;
    if (out.pages === 1) {
      // discover the site's own contact-ish links from the homepage nav
      for (const m of html.matchAll(/href=["']([^"'#?]+)["']/gi)) {
        const href = m[1];
        if (/contact|kontakt|contacto|about|team|press|media|partner|collab/i.test(href) && !/\.(pdf|jpg|png)$/i.test(href)) {
          try { const u = new URL(href, base); if (u.host === base.host && paths.length < 24) paths.push(u.pathname); } catch { /* skip */ }
        }
      }
    }
    for (const m of html.matchAll(/mailto:([^"'?\s>]+)/gi)) { const e = decodeURIComponent(m[1]).toLowerCase(); if (!JUNK_EMAIL.test(e)) emails.set(e, (emails.get(e) || 0) + 3); }
    for (const m of htmlToText(html).matchAll(EMAIL_RE)) { const e = m[0].toLowerCase(); if (!JUNK_EMAIL.test(e)) emails.set(e, (emails.get(e) || 0) + 1); }
    for (const m of html.matchAll(/(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=|whatsapp:\/\/send\?phone=)\+?(\d{7,15})/gi)) out.whatsapp = out.whatsapp || m[1];
    for (const m of html.matchAll(/tel:\+?([\d\s().-]{7,20})/gi)) { const d = m[1].replace(/\D/g, ""); if (d.length >= 8) phones.add(d); }
    for (const m of html.matchAll(/\+\d[\d\s().-]{8,18}\d/g)) { const d = m[0].replace(/\D/g, ""); if (d.length >= 9 && d.length <= 15) phones.add(d); }
    if (!out.contact_url && /contact|kontakt|contacto/i.test(url) && /<form/i.test(html)) out.contact_url = url;
  }
  out.emails = [...emails.entries()].sort((a, b) => (emailRank(b[0]) * 10 + b[1]) - (emailRank(a[0]) * 10 + a[1])).map(([e]) => e).slice(0, 8);
  out.phones = [...phones].slice(0, 5);
  return out;
}

export const enrichBuilt = internalAction({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const a: any = await ctx.runQuery(internal.autoOutreach.getAuditInternal, { token });
    if (!a || a.demo) return { skipped: "no audit" };
    const p: any = await ctx.runQuery(internal.prospects.getById, { id: a.prospect_id });
    if (!p) return { skipped: "no prospect" };
    const website = p.website || a.website;
    const site = await scrapeContacts(website);
    const [endpoint, dm] = await Promise.all([
      findMarketingContact({ ...p, marketing_email: undefined, whatsapp: undefined, website }).catch(() => ({} as { email?: string; phone?: string })),
      p.decision_maker_name ? Promise.resolve(null) : findDecisionMaker(website).catch(() => null),
    ]);
    const emails = Array.from(new Set([endpoint.email, ...site.emails, a.email, p.marketing_email, p.email].filter((e): e is string => validEmail(e)).map((e) => e.toLowerCase())));
    const whatsapp = site.whatsapp || (endpoint.phone || a.phone || site.phones[0] || "").replace(/\D/g, "") || undefined;
    const res = await ctx.runMutation(internal.autoOutreach.applyEnrichment, {
      id: p._id, website: website || undefined, emails, whatsapp, phones: site.phones, contact_url: site.contact_url,
      dmName: dm?.name, dmRole: dm?.role, pages: site.pages,
    });
    return { hotel: a.hotel_name, pages: site.pages, emails, whatsapp, phones: site.phones, contact_url: site.contact_url, dm, ...res };
  },
});

// npx convex run --prod autoOutreach:enrichAllBuilt '{}'  (every hotel that built; skips ones already enriched unless force)
export const enrichAllBuilt = internalAction({
  args: { force: v.optional(v.boolean()) },
  handler: async (ctx, { force }): Promise<any> => {
    const tokens: string[] = await ctx.runQuery(internal.autoOutreach.builtTokens, { force: !!force });
    const out: any[] = [];
    for (const token of tokens) out.push(await ctx.runAction(internal.autoOutreach.enrichBuilt, { token }));
    return out;
  },
});

export const builtTokens = internalQuery({
  args: { force: v.boolean() },
  handler: async (ctx, { force }) => {
    const audits = (await ctx.db.query("hotel_audits").collect()) as any[];
    const out: string[] = [];
    for (const a of audits) {
      if (a.demo || !a.built_at) continue;
      const p: any = await ctx.db.get(a.prospect_id);
      if (p && (force || !p.scraped_emails)) out.push(a.token);
    }
    return out;
  },
});

export const applyEnrichment = internalMutation({
  args: {
    id: v.id("prospects"), website: v.optional(v.string()), emails: v.array(v.string()), whatsapp: v.optional(v.string()), phones: v.array(v.string()),
    contact_url: v.optional(v.string()), dmName: v.optional(v.string()), dmRole: v.optional(v.string()), pages: v.number(),
  },
  handler: async (ctx, a) => {
    const p: any = await ctx.db.get(a.id);
    if (!p) return {};
    const best = a.emails.sort((x, y) => emailRank(y) - emailRank(x))[0];
    const patch: Record<string, any> = { enriched_at: Date.now(), scraped_emails: a.emails, scraped_phones: a.phones };
    if (a.website && !p.website) patch.website = a.website;
    if (best && !validEmail(p.marketing_email)) patch.marketing_email = best;
    if (best && !p.email) patch.email = best;
    if (a.whatsapp && !p.whatsapp) patch.whatsapp = a.whatsapp;
    if (a.contact_url && !p.contact_url) patch.contact_url = a.contact_url;
    if (a.dmName && !p.decision_maker_name) { patch.decision_maker_name = a.dmName; patch.decision_maker_role = a.dmRole; }
    const summary = `${a.pages} pages · ${a.emails.length} email${a.emails.length === 1 ? "" : "s"}${a.whatsapp ? " · WhatsApp" : a.phones.length ? ` · ${a.phones.length} phone` : ""}${a.dmName ? ` · ${a.dmName}` : ""}`;
    patch.outreach_log = [...(p.outreach_log || []), { at: Date.now(), type: "enriched", note: summary }];
    await ctx.db.patch(a.id, patch);
    return { patched: Object.keys(patch).filter((k) => !["enriched_at", "outreach_log"].includes(k)) };
  },
});

export const markBuilt = internalMutation({
  args: { id: v.id("prospects"), token: v.string() },
  handler: async (ctx, { id, token }) => {
    const p: any = await ctx.db.get(id);
    if (!p) return;
    await ctx.db.patch(id, {
      target: true,
      tags: (p.tags || []).filter((t: string) => t !== "auto-built"),
      outreach_log: [...(p.outreach_log || []), { at: Date.now(), type: "claim_built", note: token }],
    });
  },
});

// One-off: hotels that built a listing before builds set `target` were starred instead.
export const builtStarToTarget = internalMutation({
  args: { dryRun: v.optional(v.boolean()), hotels: v.optional(v.array(v.string())) },
  handler: async (ctx, { dryRun, hotels }) => {
    const audits = (await ctx.db.query("hotel_audits").collect()) as any[];
    const want = hotels?.map((h) => h.toLowerCase().trim());
    const out: string[] = [];
    for (const a of audits) {
      if (a.demo) continue;
      if (want ? !want.includes(String(a.hotel_name).toLowerCase().trim()) : !a.built_at) continue;
      const p: any = await ctx.db.get(a.prospect_id);
      if (!p || (p.target && !p.starred)) continue;
      out.push(a.hotel_name);
      if (!dryRun) await ctx.db.patch(p._id, { target: true, starred: false });
    }
    return { dryRun: !!dryRun, changed: out };
  },
});

export const starHotels = internalMutation({
  args: { names: v.array(v.string()), dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { names, dryRun }) => {
    const audits = (await ctx.db.query("hotel_audits").collect()) as any[];
    const want = names.map((n) => n.toLowerCase().trim());
    const out: Record<string, string[]> = {};
    for (const n of want) out[n] = [];
    for (const a of audits) {
      if (a.demo) continue;
      const hn = String(a.hotel_name).toLowerCase();
      const hit = want.find((n) => hn.includes(n));
      if (!hit) continue;
      out[hit].push(a.hotel_name);
      if (!dryRun) await ctx.db.patch(a.prospect_id, { starred: true });
    }
    return { dryRun: !!dryRun, matched: out };
  },
});

export const markSkipped = internalMutation({
  args: { id: v.id("prospects"), reason: v.string() },
  handler: async (ctx, { id, reason }) => {
    const p: any = await ctx.db.get(id);
    if (!p) return;
    await ctx.db.patch(id, {
      tags: Array.from(new Set([...(p.tags || []), "auto-skip"])),
      outreach_log: [...(p.outreach_log || []), { at: Date.now(), type: "auto_skipped", note: reason }],
    });
  },
});

// After an email is found by hand for a skipped hotel: drop auto-skip so the next run retries it.
// npx convex run --prod autoOutreach:requeueSkipped '{"handles":["hc-…","somehotel"]}'
export const requeueSkipped = internalMutation({
  args: { handles: v.array(v.string()), force: v.optional(v.boolean()) },
  handler: async (ctx, { handles, force }) => {
    const want = new Set(handles.map((h) => h.toLowerCase()));
    const rows = (await ctx.db.query("prospects").withIndex("by_kind_status", (q) => q.eq("kind", "host")).collect()) as any[];
    const out: any[] = [];
    for (const p of rows) {
      if (!want.has(String(p.instagram_handle).toLowerCase())) continue;
      if (!(p.tags || []).includes("auto-skip")) { out.push({ handle: p.instagram_handle, skipped: "not auto-skipped" }); continue; }
      if (!force && !validEmail(p.marketing_email) && !validEmail(p.email)) { out.push({ handle: p.instagram_handle, skipped: "still no email" }); continue; }
      await ctx.db.patch(p._id, {
        tags: (p.tags || []).filter((t: string) => t !== "auto-skip"),
        outreach_log: [...(p.outreach_log || []), { at: Date.now(), type: "auto_requeued", note: force ? "wrongly skipped" : "email found by hand" }],
      });
      out.push({ handle: p.instagram_handle, requeued: true });
    }
    return out;
  },
});

export const logEvent = internalMutation({
  args: { id: v.id("prospects"), type: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, { id, type, note }) => {
    const p: any = await ctx.db.get(id);
    if (p) await ctx.db.patch(id, { outreach_log: [...(p.outreach_log || []), { at: Date.now(), type, note }] });
  },
});

export const markViewed = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const a = await ctx.db.query("hotel_audits").withIndex("by_token", (q) => q.eq("token", token)).unique();
    if (!a) return;
    const now = Date.now();
    if (now - lastSendAt(a) < BOT_WINDOW) {
      await ctx.db.patch(a._id, { bot_views: (a.bot_views || 0) + 1 });
      return;
    }
    await ctx.db.patch(a._id, { view_count: (a.view_count || 0) + 1, first_viewed_at: a.first_viewed_at || now, last_viewed_at: now });
  },
});

// ─── Public: audit page + build progress (collabnb.com/audit/:token) ─────────
export const getAudit = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const a: any = await ctx.db.query("hotel_audits").withIndex("by_token", (q) => q.eq("token", token)).unique();
    if (!a) return null;
    return {
      hotel_name: a.hotel_name,
      audit: a.audit,
      build: { step: a.build_step || 0, error: a.build_error, photos: a.build_photos || [], ideas: a.build_ideas || [], claim_token: a.claim_token },
    };
  },
});


// ─── Admin tracking (read-only over hotel_audits + prospect replies) ─────────
export const todayStats = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const settings = await ctx.db.query("admin_settings").withIndex("by_key", (q) => q.eq("key", CONFIG_KEY)).first();
    const cfg = readConfig(settings ? { [CONFIG_KEY]: settings.value } : {});
    const start = new Date(); start.setUTCHours(0, 0, 0, 0);
    const t0 = start.getTime();
    const audits = ((await ctx.db.query("hotel_audits").collect()) as any[]).filter((a) => !a.demo);
    const prospects = (await ctx.db.query("prospects").collect()) as any[];
    const logToday = (p: any, type: string) => (p.outreach_log || []).some((e: any) => e.type === type && e.at >= t0);
    return {
      enabled: cfg.enabled,
      cap: dailyCap(cfg),
      sent: audits.filter((a) => a.created_at >= t0).length,
      opened: audits.filter((a) => (a.first_viewed_at || 0) >= t0).length,
      replies: prospects.filter((p) => (p.replied_at || 0) >= t0).length,
      dms: prospects.filter((p) => logToday(p, "dm_sent")).length,
      claims: audits.filter((a) => (a.built_at || 0) >= t0).length,
    };
  },
});

export const adminFunnel = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const settings = await ctx.db.query("admin_settings").withIndex("by_key", (q) => q.eq("key", CONFIG_KEY)).first();
    const cfg = readConfig(settings ? { [CONFIG_KEY]: settings.value } : {});
    const audits = ((await ctx.db.query("hotel_audits").collect()) as any[]).filter((a) => !a.demo);
    const now = Date.now();
    const rows: any[] = [];
    for (const a of audits.sort((x, y) => y.created_at - x.created_at).slice(0, 150)) {
      const p: any = await ctx.db.get(a.prospect_id);
      rows.push({
        token: a.token, hotel: a.hotel_name, email: a.email, handle: a.handle, subject: a.subject,
        teaser: a.audit?.teaser, followers: a.audit?.followers,
        sent_at: a.created_at, viewed: a.view_count || 0, first_viewed_at: a.first_viewed_at,
        built_at: a.built_at, build_error: a.build_error, claim_token: a.claim_token,
        publish_reminders: a.publish_reminders || 0, published_at: a.published_at,
        variant: a.variant || "A", followups: a.followups_sent || 0, last_followup_at: a.last_followup_at,
        clicked: !!(a.claim_token || a.build_step || a.built_at),
        bot_views: a.bot_views || 0, bot_reset: !!a.bot_reset_at, bot_build: !!a.bot_build,
        replied: !!p?.replied_at || p?.status === "replied", status: p?.status, dm_draft: p?.dm_draft, dm_done: (p?.outreach_log || []).some((e: any) => e.type === "dm_sent"),
      });
    }
    const since = (ms: number) => audits.filter((a) => now - a.created_at < ms);
    const stat = (list: any[]) => ({ sent: list.length, viewed: list.filter((a) => a.view_count).length, built: list.filter((a) => (a.built_at || a.claim_token) && !a.bot_build).length });
    const days: Record<string, number> = {};
    audits.forEach((a) => { const d = new Date(a.created_at).toISOString().slice(0, 10); days[d] = (days[d] || 0) + 1; });
    const manual = await ctx.db.query("admin_settings").withIndex("by_key", (q) => q.eq("key", MANUAL_RUN_KEY)).first();
    return {
      lastManualRun: Number(manual?.value || 0) || null,
      enabled: cfg.enabled, capToday: budgetUsage(audits, cfg).cap, max: cfg.max, budget: budgetUsage(audits, cfg),
      today: stat(since(DAY)), week: stat(since(7 * DAY)), all: stat(audits),
      replied: rows.filter((r) => r.replied).length,
      byVariant: VARIANTS.map((v) => ({ variant: v, ...stat(audits.filter((a) => (a.variant || "A") === v)) })),
      perDay: Object.entries(days).sort().slice(-14).map(([date, n]) => ({ date, n })),
      rows,
    };
  },
});

// Admin "Run now": same as the 01:00 UTC cron, still capped by today's budget.
const MANUAL_RUN_KEY = "auto_outreach_manual_run_at";
const MANUAL_RUN_LOCK = 60 * 60_000;
export const adminRunNow = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const row = await ctx.db.query("admin_settings").withIndex("by_key", (q) => q.eq("key", MANUAL_RUN_KEY)).first();
    const last = Number(row?.value || 0);
    if (Date.now() - last < MANUAL_RUN_LOCK) return { ok: false, last };
    const value = String(Date.now());
    if (row) await ctx.db.patch(row._id, { value });
    else await ctx.db.insert("admin_settings", { key: MANUAL_RUN_KEY, value });
    await ctx.scheduler.runAfter(0, internal.autoOutreach.runDaily, {});
    return { ok: true };
  },
});

export const adminSetEnabled = mutation({
  args: { enabled: v.boolean() },
  handler: async (ctx, { enabled }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.query("admin_settings").withIndex("by_key", (q) => q.eq("key", CONFIG_KEY)).first();
    let cur: any = {};
    try { cur = JSON.parse(row?.value || "{}"); } catch { /* reset */ }
    const next = { ...cur, enabled };
    if (!next.start || (enabled && !cur.enabled)) next.start = todayKey();
    const value = JSON.stringify(next);
    if (row) await ctx.db.patch(row._id, { value });
    else await ctx.db.insert("admin_settings", { key: CONFIG_KEY, value });
  },
});

// One-off: npx convex run --prod autoOutreach:tidyAutoTags
export const tidyAutoTags = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.db.query("prospects").withIndex("by_kind_status", (q) => q.eq("kind", "host")).collect()) as any[];
    let n = 0;
    for (const p of rows) {
      const auto = (p.tags || []).includes("auto");
      const hasBuilt = (p.tags || []).includes("auto-built");
      if (!auto && !hasBuilt) continue;
      await ctx.db.patch(p._id, {
        tags: (p.tags || []).filter((t: string) => t !== "auto-built"),
        ...(auto && !p.instant_launch_sent_at ? { instant_launch_sent_at: p.brief_sent_at || Date.now() } : {}),
      });
      n++;
    }
    return { updated: n };
  },
});

// Daily: a bot build still unpublished after 14 days, with no reply, is removed: draft listing,
// claim, the account this flow made (Convex + Clerk), the Target mark; follow-ups resume.
// Dry run: npx convex run --prod autoOutreach:cleanupBotBuilds '{"dryRun":true}'
const BOT_BUILD_TTL = 14 * DAY;
export const botBuildCandidates = internalQuery({
  args: {},
  handler: async (ctx) => {
    const audits = (await ctx.db.query("hotel_audits").withIndex("by_bot_build", (q) => q.eq("bot_build", true)).collect()) as any[];
    const out: any[] = [];
    for (const a of audits) {
      if (a.demo || !a.bot_build || !a.built_at || a.bot_removed_at || Date.now() - a.built_at < BOT_BUILD_TTL) continue;
      const claim: any = a.claim_token ? await ctx.db.query("listing_claims").withIndex("by_token", (q) => q.eq("token", a.claim_token)).unique() : null;
      const listing: any = claim?.listing_id ? await ctx.db.get(claim.listing_id as any).catch(() => null) : null;
      if (listing && listing.status !== "draft") continue;
      const p: any = await ctx.db.get(a.prospect_id);
      if (p && (p.replied_at || p.status === "replied" || p.status === "signed")) continue;
      out.push({ token: a.token, hotel: a.hotel_name, clerk_user_id: claim?.clerk_user_id });
    }
    return out;
  },
});

export const cleanupBotBuilds = internalAction({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }): Promise<any[]> => {
    // Flag scanner builds first, otherwise nothing is ever flagged and this cleanup never fires.
    if (!dryRun) await ctx.runMutation(internal.autoOutreach.flagBotBuilds, {});
    const list: any[] = await ctx.runQuery(internal.autoOutreach.botBuildCandidates, {});
    if (dryRun) return list;
    const key = process.env.CLERK_SECRET_KEY;
    const out: any[] = [];
    for (const c of list) {
      let clerk = "none";
      if (c.clerk_user_id && key) {
        const headers = { Authorization: `Bearer ${key}` };
        const u = await fetch(`https://api.clerk.com/v1/users/${c.clerk_user_id}`, { headers });
        // Only delete Clerk users this claim flow created (username host_<token>).
        if (u.ok && String((await u.json()).username || "").startsWith("host_")) {
          clerk = (await fetch(`https://api.clerk.com/v1/users/${c.clerk_user_id}`, { method: "DELETE", headers })).ok ? "deleted" : "delete failed";
        } else clerk = u.ok ? "kept (not made by claim flow)" : "not found";
      }
      const r = await ctx.runMutation(internal.autoOutreach.removeBotBuild, { token: c.token });
      out.push({ hotel: c.hotel, clerk, ...r });
    }
    return out;
  },
});

export const removeBotBuild = internalMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const a: any = await ctx.db.query("hotel_audits").withIndex("by_token", (q) => q.eq("token", token)).unique();
    if (!a || !a.bot_build || a.bot_removed_at) return { skipped: true };
    const claim: any = a.claim_token ? await ctx.db.query("listing_claims").withIndex("by_token", (q) => q.eq("token", a.claim_token)).unique() : null;
    const r: any = {};
    if (claim) {
      const listing: any = claim.listing_id ? await ctx.db.get(claim.listing_id as any).catch(() => null) : null;
      if (listing && listing.status !== "draft") return { skipped: "listing is live" };
      if (listing) { await ctx.db.delete(listing._id); r.listing = "deleted"; }
      const prof: any = claim.profile_id ? await ctx.db.get(claim.profile_id as any).catch(() => null) : null;
      if (prof && !prof.is_admin) {
        const other = await ctx.db.query("listings").withIndex("by_host", (q) => q.eq("host_id", String(prof._id))).first();
        if (!other) { await ctx.db.delete(prof._id); r.profile = "deleted"; }
      }
      await ctx.db.delete(claim._id);
    }
    await ctx.db.patch(a._id, { bot_removed_at: Date.now(), claim_token: undefined, built_at: undefined, build_step: undefined, build_started_at: undefined, build_photos: undefined, build_ideas: undefined, build_error: undefined, publish_reminders: undefined });
    const p: any = await ctx.db.get(a.prospect_id);
    if (p) {
      await ctx.db.patch(p._id, {
        target: false,
        tags: Array.from(new Set([...(p.tags || []).filter((t: string) => t !== "auto-built"), "auto-removed"])),
        outreach_log: [...(p.outreach_log || []), { at: Date.now(), type: "bot_build_removed", note: token }],
      });
      const n = (a.followups_sent || 0) + 1;
      if (n <= FOLLOWUP_DUE_DAYS.length) { await ctx.scheduler.runAfter(DAY, internal.autoOutreach.followUp, { id: p._id, token, n }); r.followUp = n; }
    }
    return r;
  },
});

// Flags builds that started within BOT_WINDOW of any send (first email or follow-up) as scanner clicks.
// Run: npx convex run --prod autoOutreach:flagBotBuilds '{"dryRun":true}'
export const flagBotBuilds = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }) => {
    const audits = (await ctx.db.query("hotel_audits").collect()) as any[];
    const out: any[] = [];
    for (const a of audits) {
      if (a.demo || !a.build_started_at || a.bot_build || a.human_confirmed) continue;
      const gap = a.build_started_at - lastSendAt(a);
      if (gap < 0 || gap >= BOT_WINDOW) continue;
      out.push({ hotel: a.hotel_name, minsAfterSend: Math.round(gap / 60_000) });
      if (!dryRun) await ctx.db.patch(a._id, { bot_build: true });
    }
    return out;
  },
});

// One-off cleanup for listings that mail scanners built before the build needed a real click.
// Only touches builds started within BOT_WINDOW of the email that nobody has claimed.
// Run: npx convex run --prod autoOutreach:resetBotBuilds '{"dryRun":true}'
export const resetBotBuilds = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }) => {
    const audits = (await ctx.db.query("hotel_audits").collect()) as any[];
    const out: any[] = [];
    for (const a of audits) {
      const quickView = a.first_viewed_at && a.first_viewed_at - a.created_at < BOT_WINDOW;
      const quickBuild = a.build_started_at && a.build_started_at - a.created_at < BOT_WINDOW;
      if (!quickView && !quickBuild) continue;
      const claim: any = a.claim_token ? await ctx.db.query("listing_claims").withIndex("by_token", (q) => q.eq("token", a.claim_token)).unique() : null;
      const claimed = claim && (claim.status === "claimed" || claim.clerk_user_id);
      if (claimed) { out.push({ hotel: a.hotel_name, kept: "claimed by a real sign-in" }); continue; }
      const allQuick = !a.last_viewed_at || a.last_viewed_at - a.created_at < BOT_WINDOW;
      const botViews = allQuick ? a.view_count || 0 : 1;
      const row: any = { hotel: a.hotel_name, botViews, removedBuild: !!quickBuild };
      if (!dryRun) {
        if (quickBuild && claim) {
          const listing: any = claim.listing_id ? await ctx.db.get(claim.listing_id as any) : null;
          if (listing && listing.status === "draft") { await ctx.db.delete(listing._id); row.listing = "deleted"; }
          const prof: any = claim.profile_id ? await ctx.db.get(claim.profile_id as any) : null;
          if (prof && !prof.clerk_registered && !prof.is_admin) {
            const other = await ctx.db.query("listings").withIndex("by_host", (q) => q.eq("host_id", String(prof._id))).first();
            if (!other) { await ctx.db.delete(prof._id); row.profile = "deleted"; }
          }
          await ctx.db.delete(claim._id);
        }
        await ctx.db.patch(a._id, {
          view_count: Math.max(0, (a.view_count || 0) - botViews) || undefined,
          ...(allQuick ? { first_viewed_at: undefined, last_viewed_at: undefined } : {}),
          bot_views: (a.bot_views || 0) + botViews,
          bot_reset_at: Date.now(),
          ...(quickBuild ? { claim_token: undefined, built_at: undefined, build_step: undefined, build_started_at: undefined, build_photos: undefined, build_ideas: undefined, build_error: undefined } : {}),
        });
        if (quickBuild) {
          const p: any = await ctx.db.get(a.prospect_id);
          if (p) await ctx.db.patch(p._id, { starred: false, outreach_log: [...(p.outreach_log || []), { at: Date.now(), type: "bot_build_reset", note: a.token }] });
        }
      }
      out.push(row);
    }
    return out;
  },
});

import { pendingClaimProfileIds } from "./lib/pendingClaims";
import { query } from "./_generated/server";

// Founding cohort size per side — mirrors the cap already used on the
// pricing page (CREATOR_CAP / HOST_CAP in PricingPage.jsx).
const FOUNDING_CAP = 100;

// Live counts powering the signup sidebar, marketing counters, and listing
// previews. All counts reflect ONLY verified profiles / published listings —
// never pending, unverified, or draft records.
export const getStats = query({
  args: {},
  handler: async (ctx) => {
    const [profiles, listings] = await Promise.all([
      ctx.db.query("profiles").collect(),
      ctx.db.query("listings").collect(),
    ]);

    const pending = await pendingClaimProfileIds(ctx);
    const verifiedHosts = profiles.filter((p: any) => p.role === "host" && p.is_verified === true && !pending.has(String(p._id)));
    const verifiedCreators = profiles.filter((p: any) => p.role === "creator" && p.is_verified === true);
    const foundingHosts = verifiedHosts.filter((p: any) => p.is_founder === true).length;
    const foundingCreators = verifiedCreators.filter((p: any) => p.is_founder === true).length;

    const published = listings.filter(
      (l: any) => l.status === "published" && !l.is_sample && !l.needs_compensation_review
    );
    const countries = new Set(
      published.map((l: any) => l.location_country).filter((c: any) => !!c)
    );

    return {
      totalVerifiedHosts: verifiedHosts.length,
      totalVerifiedCreators: verifiedCreators.length,
      totalPublishedListings: published.length,
      totalCountries: countries.size,
      foundingHostSpotsRemaining: Math.max(0, FOUNDING_CAP - foundingHosts),
      foundingCreatorSpotsRemaining: Math.max(0, FOUNDING_CAP - foundingCreators),
    };
  },
});

// Public creator reach for the marketing site. Same creator filter as
// waitlist.getCounts. Followers and views come only from accounts the creator
// linked and that are still verified (never self-reported numbers), so the
// figures are safe to show publicly. Returns aggregates only.
export const getCreatorReach = query({
  args: {},
  handler: async (ctx) => {
    const [profiles, conns] = await Promise.all([
      ctx.db.query("profiles").withIndex("by_role", (q) => q.eq("role", "creator")).collect(),
      ctx.db.query("creator_social_connections").collect(),
    ]);
    const isTest = (p: any) => p.is_admin === true || (typeof p.email === "string" && p.email.startsWith("appreview-"));
    const creatorIds = new Set(
      profiles
        .filter((p: any) => p.is_verified === true && p.is_rejected !== true && !isTest(p))
        .map((p: any) => String(p._id)),
    );

    let combinedFollowers = 0;
    let combinedAvgViews = 0;
    let verifiedAccounts = 0;
    const withFollowers = new Set<string>();
    const withViews = new Set<string>();
    for (const c of conns as any[]) {
      if (!creatorIds.has(c.profile_id) || !c.verified || c.needs_reconnect) continue;
      verifiedAccounts++;
      if (typeof c.follower_count === "number" && c.follower_count > 0) {
        combinedFollowers += c.follower_count;
        withFollowers.add(c.profile_id);
      }
      if (typeof c.avg_views === "number" && c.avg_views > 0) {
        combinedAvgViews += Math.round(c.avg_views);
        withViews.add(c.profile_id);
      }
    }

    return {
      creators: creatorIds.size,
      verifiedAccounts,
      creatorsWithFollowers: withFollowers.size,
      creatorsWithViews: withViews.size,
      combinedFollowers,
      combinedAvgViews,
    };
  },
});

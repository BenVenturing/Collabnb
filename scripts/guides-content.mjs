// Answer pages for /guides/. Each page opens with the answer in its first line.
// Edit here, then run `node scripts/build-guides.mjs` to regenerate guides/**/index.html.
// Only state what the sources below or Collabnb's own published pages support.

export const UPDATED = '2026-12-28';

const SRC = {
  ftc: { name: 'FTC: Endorsement Guides, what people are asking', url: 'https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking' },
  launchpoint: { name: 'LaunchPoint: travel nano-influencer rates (Mar 2026)', url: 'https://www.launchpointhq.com/guides/rates/how-much-do-travel-nano-influencers-charge' },
  mews: { name: 'Mews: influencer marketing for hotels (Dec 2025)', url: 'https://www.mews.com/en/blog/influencer-marketing-for-hotels' },
  modash: { name: 'Modash: how to find hotel influencers (Nov 2026)', url: 'https://www.modash.io/blog/how-to-find-hotel-influencers' },
  pricing: { name: 'Collabnb pricing', url: 'https://www.collabnb.com/pricing/' },
  faq: { name: 'Collabnb FAQ', url: 'https://www.collabnb.com/faq.html' },
};

export const guides = [
  // ── Creators ──────────────────────────────────────────────
  {
    slug: 'free-hotel-stays-for-creators',
    audience: 'creator',
    question: 'How do I get free hotel stays as a creator?',
    title: 'How to get free hotel stays as a creator',
    answer: 'Pitch small, independent hotels with a short email that shows your best work and offers specific content in exchange for the stay.',
    description: 'How content creators get comped hotel stays: who to pitch, what to offer, and what hotels expect in return.',
    sections: [
      ['Start with independent hotels', '<p>Small boutique hotels and guesthouses decide quickly and often have no agency between you and the owner. They are more likely to say yes to a creator they have never worked with than a big chain is.</p>'],
      ['Offer something specific', '<p>A pitch that says "I would love to collaborate" is easy to ignore. Say exactly what you will make, such as two Reels and ten edited photos, and when you will deliver it.</p>'],
      ['Show work that fits the property', '<p>Link two or three pieces that look like the content the hotel would want. A cabin wants cozy, slow video; a design hotel wants clean interiors. Fit matters more than follower count.</p>'],
      ['Agree it in writing before you go', '<p>Confirm the dates, room, what is included and the deliverables by email or in a contract. It protects you and the hotel if plans change.</p>'],
    ],
    faq: [
      ['Do hotels really give free stays to creators?', 'Yes. Many small hotels trade a comped stay for content they can post, especially outside peak season. Larger brands more often pay creators or run formal programs.'],
      ['Do I need to disclose a free stay?', 'In the US, yes. The FTC says you should disclose free travel and accommodations, and #ad at the start of a post is an accepted way to do it.'],
    ],
    sources: ['ftc'],
    related: ['hotel-pitch-email', 'followers-needed-for-hotel-collabs', 'disclose-free-hotel-stay'],
  },
  {
    slug: 'followers-needed-for-hotel-collabs',
    audience: 'creator',
    question: 'How many followers do I need to work with hotels?',
    title: 'How many followers you need to work with hotels',
    answer: 'There is no fixed number: many boutique hotels care more about the quality and fit of your photos and video than your follower count.',
    description: 'Follower counts and hotel collaborations: what small hotels look at, and how creators with small accounts get started.',
    sections: [
      ['What hotels look at instead', '<p>Hotels look at whether your content looks like something they would post, whether your audience could become their guests, and whether your engagement is real. A small account with strong video can beat a large account with weak content.</p>'],
      ['UGC needs no audience', '<p>If you make user-generated content (UGC), the hotel posts your videos on its own channels or uses them in ads. Your follower count matters even less there, because your audience is not the point.</p>'],
      ['Collabnb tiers start at zero', '<p>Collabnb lists creators in tiers, starting with UGC Beginner for 0 to 5K followers. Hosts choose which tiers they want for each stay, so you can see which collabs are open to you before you apply.</p>'],
    ],
    faq: [
      ['Is 1,000 followers enough for a hotel collab?', 'It can be, for small hotels and UGC work, if your content is strong and fits the property. Expect most early yeses to be a comped stay rather than a fee.'],
      ['Do hotels check for fake followers?', 'Many do. They compare likes and comments to follower count and read the comments, so real engagement matters more than size.'],
    ],
    sources: ['faq'],
    related: ['free-hotel-stays-for-creators', 'travel-creator-media-kit', 'spot-fake-influencers'],
  },
  {
    slug: 'hotel-pitch-email',
    audience: 'creator',
    question: 'How do I pitch a hotel for a collaboration?',
    title: 'How to pitch a hotel for a collaboration',
    answer: 'Send a short email to the hotel\'s marketing contact with who you are, why their property fits your audience, what you will create, and the dates you have in mind.',
    description: 'A short, specific hotel collaboration pitch for creators, with a template you can adapt.',
    sections: [
      ['Find the right person', '<p>Look for a marketing or partnerships email on the hotel\'s website or Instagram. At a small property the owner or manager is often the right person. A general reservations inbox is a last resort.</p>'],
      ['Keep it under 150 words', '<p>Say who you are in one line, why this hotel in one line, what you will deliver, your dates, and a link to your work or media kit. Ask one clear question at the end.</p>'],
      ['A template to adapt', '<blockquote><p>Hi [name],</p><p>I\'m [your name], a [niche] creator who films [type of content]. Your [specific detail you love] is exactly what my audience saves and shares.</p><p>I\'d like to stay [dates] and create two Reels and ten edited photos for you to post, delivered within two weeks. My recent work is here: [link].</p><p>Would you be open to a hosted stay on those dates?</p><p>[your first name]</p></blockquote>'],
      ['Follow up once', '<p>If you hear nothing in about a week, send one short follow-up. After that, move on to the next hotel.</p>'],
    ],
    faq: [
      ['Should I pitch hotels by email or Instagram DM?', 'Email is easier for a hotel to forward and keep on record. A DM can work for small properties where the owner runs the account.'],
      ['When should I pitch?', 'Pitch weeks ahead of your dates, and suggest quieter times of year, when hotels have empty rooms to offer.'],
    ],
    sources: [],
    related: ['travel-creator-media-kit', 'free-hotel-stays-for-creators', 'how-much-to-charge-hotels'],
  },
  {
    slug: 'how-much-to-charge-hotels',
    audience: 'creator',
    question: 'How much should I charge a hotel for content?',
    title: 'How much to charge a hotel for content',
    answer: 'US nano creators (1K to 10K followers) commonly quote about $100 to $500 for an Instagram Reel, often alongside or instead of a comped stay.',
    description: 'Typical creator rates for hotel content by format, and when to charge on top of a free stay.',
    sections: [
      ['Typical rates for nano creators', '<p>LaunchPoint\'s March 2026 guide to US travel and hospitality nano creators (1K to 10K followers) lists these per-post ranges:</p><ul><li>Instagram Reel: $100 to $500</li><li>TikTok video: $50 to $300</li><li>Instagram Stories: $25 to $150</li><li>YouTube vlog: $200 to $800</li></ul><p>The same guide notes that many creators accept comped rooms in place of high fees.</p>'],
      ['When to charge on top of the stay', '<p>Charge a fee when the hotel wants to use your content in paid ads or keep it for a long time, when it needs a fast turnaround, or when the stay is worth less than the work. LaunchPoint lists full usage rights as raising the base rate by 50 to 100%.</p>'],
      ['Price the work, not the room', '<p>Add up your shooting and editing time and the formats asked for. Then decide whether the stay alone covers it, or whether you need a fee as well.</p>'],
    ],
    faq: [
      ['Should I work for a free stay only?', 'A stay alone is common for small creators and small hotels. Ask for a fee as well when the hotel wants ad rights or a lot of content.'],
      ['Do hotels pay creators on Collabnb?', 'Some listings are stays only and some include cash. Each host sets the terms on the listing, so you can see them before you apply.'],
    ],
    sources: ['launchpoint'],
    related: ['hotel-pitch-email', 'how-much-hotels-pay-influencers', 'travel-creator-media-kit'],
  },
  {
    slug: 'travel-creator-media-kit',
    audience: 'creator',
    question: 'What should a travel creator media kit include?',
    title: 'What to put in a travel creator media kit',
    answer: 'A one-page summary of your niche, audience, recent reach, sample work, past partners and what you offer, with a way to contact you.',
    description: 'What hotels look for in a creator media kit, in the order they read it.',
    sections: [
      ['The essentials', '<ul><li>Who you are and your niche, in one line</li><li>Where your audience lives and their age range</li><li>Recent reach or views, with the date</li><li>Three to six samples that look like hotel work</li><li>Past partners, if you have any</li><li>What you offer and how to reach you</li></ul>'],
      ['Keep the numbers current', '<p>Hotels check. Use figures from your own analytics and say when you took them. Out-of-date numbers cost more trust than small ones.</p>'],
      ['One page beats ten', '<p>A link or a one-page PDF is easier to forward to an owner than a long deck. Put your best sample first.</p>'],
    ],
    faq: [
      ['Do I need rates in my media kit?', 'Not always. Many creators send rates on request, so they can price each collab by what the hotel asks for.'],
      ['Can I make a media kit with no past partners?', 'Yes. Lead with sample work you shot yourself at places you paid for. It shows hotels what they would get.'],
    ],
    sources: [],
    related: ['hotel-pitch-email', 'followers-needed-for-hotel-collabs', 'how-much-to-charge-hotels'],
  },
  {
    slug: 'disclose-free-hotel-stay',
    audience: 'creator',
    question: 'Do I have to disclose a free hotel stay?',
    title: 'Do you have to disclose a free hotel stay?',
    answer: 'Yes, in the US the FTC says you should disclose free travel and accommodations, and #ad at the start of a post is an accepted way to do it.',
    description: 'How the FTC treats comped hotel stays, and which disclosures it says work.',
    sections: [
      ['What the FTC says', '<p>The FTC\'s guidance for endorsers says: "You should disclose that you received free travel and accommodations." A free stay is a connection that can change how people weigh your review.</p>'],
      ['What counts as a clear disclosure', '<p>The FTC lists #ad at the start of a post as likely to be effective. A plain "thanks" to the hotel is not enough on its own, but "Thanks [hotel] for the free stay" is. Tagging the hotel is not a disclosure.</p>'],
      ['Outside the US', '<p>Other countries have their own advertising rules. Check the rules where you and your audience live.</p>'],
    ],
    faq: [
      ['Is tagging the hotel enough?', 'No. The FTC says a tag is an endorsement, not a disclosure that you have a connection to the brand.'],
      ['Do I disclose if the stay was only discounted?', 'If the discount could affect how people weigh your review, disclose it. The FTC advises erring toward disclosure.'],
    ],
    sources: ['ftc'],
    related: ['free-hotel-stays-for-creators', 'hotel-influencer-agreement', 'hotel-pitch-email'],
  },

  // ── Hotels ────────────────────────────────────────────────
  {
    slug: 'find-influencers-for-your-hotel',
    audience: 'host',
    question: 'How do I find influencers for my hotel?',
    title: 'How to find influencers for your hotel',
    answer: 'Start with creators who already post about places like yours, check that their engagement is real, and invite a few to apply for a stay.',
    description: 'Free and low-cost ways for small hotels to find creators whose audience matches their guests.',
    sections: [
      ['Search where your guests look', '<p>On Instagram and TikTok, search hashtags and keywords for your area and your kind of stay, sorted by recent. Note creators whose content looks like what you would post. The "suggested accounts" on a good profile usually lead to more.</p>'],
      ['Look at your tagged posts', '<p>Guests who already tag your property and make good content are the easiest yes. They know the place and want to come back.</p>'],
      ['Check before you invite', '<p>Read their comments, compare likes to followers, and ask where their audience lives. A creator with 8K followers in your target city can be worth more than one with 200K elsewhere.</p>'],
      ['Let creators come to you', '<p>On Collabnb you list a stay with dates, the content you want and the creator tier you prefer, and creators apply. Listing is free for hosts.</p>'],
    ],
    faq: [
      ['Should I use an influencer database?', 'Paid databases help with large programs. A small hotel can usually find its first creators by searching social apps and its own tagged posts.'],
      ['How many creators should I start with?', 'Start with two or three, so you can compare results before you commit more rooms.'],
    ],
    sources: ['modash', 'pricing'],
    related: ['spot-fake-influencers', 'influencer-marketing-small-hotels', 'free-stay-for-influencers'],
  },
  {
    slug: 'influencer-marketing-small-hotels',
    audience: 'host',
    question: 'Is influencer marketing worth it for a small hotel?',
    title: 'Is influencer marketing worth it for a small hotel?',
    answer: 'It can be, when you work with small creators whose audience matches your guests, agree the content in writing, and track bookings from each one.',
    description: 'When influencer marketing pays off for boutique hotels, and how to tell if it did.',
    sections: [
      ['When it tends to work', '<ul><li>The creator\'s audience lives where your guests come from</li><li>You fill a quiet date, not a night you could sell</li><li>You get content you can reuse on your own channels</li><li>You can trace bookings back to the creator</li></ul>'],
      ['When it tends not to', '<p>It rarely pays off when the deal is vague, the audience is in the wrong place, or you have no way to see what it brought in.</p>'],
      ['How to tell if it worked', '<p>Give each creator their own booking link or code, then compare the bookings and revenue it brings in to the value of the room and any fee. Mews suggests running a pilot of four to eight weeks before judging results.</p>'],
    ],
    faq: [
      ['What does it cost a small hotel?', 'Often one or two otherwise empty nights. Some creators also charge a fee, especially if you want to use their content in ads.'],
      ['Is the content worth it even without bookings?', 'Photos and video you can post and reuse have value of their own, as long as the agreement gives you the right to use them.'],
    ],
    sources: ['mews'],
    related: ['how-much-hotels-pay-influencers', 'free-stay-for-influencers', 'find-influencers-for-your-hotel'],
  },
  {
    slug: 'how-much-hotels-pay-influencers',
    audience: 'host',
    question: 'How much do hotels pay influencers?',
    title: 'How much hotels pay influencers',
    answer: 'Many small creators accept a comped stay, and US nano creators (1K to 10K followers) commonly charge about $100 to $500 per Reel when a fee is added.',
    description: 'Typical influencer rates for hotels, when a comped stay is enough, and what raises the price.',
    sections: [
      ['Comped stays come first for small creators', '<p>Small creators often accept a hosted stay for content, especially for small properties. Mews puts mid-tier creators at a stay plus about $500 to $2,000, though it gives no source for that range.</p>'],
      ['Typical cash rates', '<p>LaunchPoint\'s March 2026 guide to US travel nano creators lists $100 to $500 for an Instagram Reel, $50 to $300 for a TikTok video and $200 to $800 for a YouTube vlog.</p>'],
      ['What raises the price', '<p>Rights to use the content in your ads, long usage periods, peak-season dates and rush delivery all add to the fee. LaunchPoint lists full usage rights as adding 50 to 100% to the base rate.</p>'],
    ],
    faq: [
      ['Should I pay or only offer a stay?', 'Offer a stay for organic posts on the creator\'s channels. Expect to pay as well if you want ad rights or a lot of content.'],
      ['What does Collabnb charge hosts?', 'Listing is free. Collabnb charges hosts a $20 flat fee on completed collaborations under $500 in cash value and 5% at $500 and above. Creators never pay it.'],
    ],
    sources: ['launchpoint', 'mews', 'pricing'],
    related: ['influencer-marketing-small-hotels', 'hotel-influencer-agreement', 'free-stay-for-influencers'],
  },
  {
    slug: 'free-stay-for-influencers',
    audience: 'host',
    question: 'Should I give an influencer a free stay?',
    title: 'Should you give an influencer a free stay?',
    answer: 'Only when you have agreed in writing what they will create, by when, and how you can use it, and the night would otherwise sit empty.',
    description: 'How small hotels decide whether to say yes to a free stay request from a creator.',
    sections: [
      ['Say yes to a plan, not a request', '<p>A good request names the content, the dates and the deadline. If it only asks for a free stay, reply asking for their media kit and what they would create.</p>'],
      ['Check the fit first', '<p>Look at their recent posts, their comments and where their audience lives. If their content would not look right on your own feed, the stay is unlikely to pay off.</p>'],
      ['Protect your paying guests', '<p>Agree where and when they can film, so guests are not in shots without asking, and offer dates when you are not full.</p>'],
    ],
    faq: [
      ['How do I say no politely?', 'Thank them, say the dates or fit don\'t work right now, and invite them to stay as a guest. A short, kind no protects your reviews.'],
      ['How many nights should I offer?', 'One or two nights covers most short-form content for a small property.'],
    ],
    sources: [],
    related: ['hotel-influencer-agreement', 'spot-fake-influencers', 'influencer-marketing-small-hotels'],
  },
  {
    slug: 'spot-fake-influencers',
    audience: 'host',
    question: 'How do I spot fake influencers?',
    title: 'How to spot fake influencers',
    answer: 'Compare likes and comments to follower count, read the comments for real conversation, and look for sudden jumps in followers.',
    description: 'Quick checks a small hotel can run before hosting a creator.',
    sections: [
      ['Five quick checks', '<ul><li>Likes and comments that are tiny next to the follower count</li><li>Comments that are only emoji or "nice pic" from unrelated accounts</li><li>A sudden jump in followers with no viral post to explain it</li><li>An audience mostly in countries that don\'t match the content</li><li>Views on Reels far below their follower count, post after post</li></ul>'],
      ['Ask for screenshots', '<p>Ask the creator for recent screenshots of their audience location and reach from their own analytics. Real creators are used to this request.</p>'],
      ['Look at the work itself', '<p>Even a real audience is no use if the content would not suit you. Judge the quality and style as closely as the numbers.</p>'],
    ],
    faq: [
      ['Does Collabnb check creators?', 'Collabnb reviews creator applications by hand, looking at their profiles and content quality, before they are approved.'],
      ['Is a small account a red flag?', 'No. Small accounts with real comments and strong content are often the best fit for boutique stays.'],
    ],
    sources: ['faq'],
    related: ['find-influencers-for-your-hotel', 'free-stay-for-influencers', 'followers-needed-for-hotel-collabs'],
  },
  {
    slug: 'hotel-influencer-agreement',
    audience: 'host',
    question: 'What should a hotel influencer agreement include?',
    title: 'What to include in a hotel influencer agreement',
    answer: 'Stay dates and what is included, the exact deliverables, deadlines, disclosure, usage rights, and what happens if either side cancels.',
    description: 'A checklist of terms for a hosted stay or paid collaboration between a hotel and a creator.',
    sections: [
      ['The checklist', '<ul><li>Dates, room type and what is included (meals, experiences)</li><li>Deliverables: formats, number of posts, tags and links</li><li>Deadlines for posting and for raw files</li><li>Disclosure, such as #ad on every post</li><li>Usage rights: where you can use the content, and for how long</li><li>Any fee and when it is paid</li><li>What happens if either side cancels or content is late</li></ul>'],
      ['Usage rights are the part people skip', '<p>Posting on the creator\'s account does not give you the right to use the content in your ads or on your website. Write down what you can use and for how long.</p>'],
      ['Keep it short and in writing', '<p>For a small hosted stay, a clear email both sides reply to can be enough. For paid work or ad rights, use a written contract. This page is not legal advice.</p>'],
    ],
    faq: [
      ['Do I own the photos a creator takes at my hotel?', 'Not by default. The agreement has to grant you the right to use them.'],
      ['Does Collabnb provide an agreement?', 'Collabnb handles the collaboration agreement between host and creator in the app, with the deliverables set on the listing.'],
    ],
    sources: ['ftc'],
    related: ['free-stay-for-influencers', 'how-much-hotels-pay-influencers', 'disclose-free-hotel-stay'],
  },
];

export { SRC };

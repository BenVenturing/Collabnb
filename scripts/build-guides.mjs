// Generates the static answer pages in guides/ from scripts/guides-content.mjs.
// Run: node scripts/build-guides.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { guides, SRC, UPDATED } from './guides-content.mjs';

const origin = 'https://www.collabnb.com';
const outDir = resolve('guides');
const bySlug = Object.fromEntries(guides.map((g) => [g.slug, g]));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const json = (obj) => JSON.stringify(obj, null, 2).replace(/</g, '\\u003c');
const prettyDate = new Date(`${UPDATED}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

const cta = {
  creator: { href: '/join.html?role=creator&join=true', label: 'Join as a creator', note: 'Browse stays open to creators and apply on Collabnb.' },
  host: { href: '/join.html?role=host&join=true', label: 'List your stay', note: 'List a stay for free and let creators apply on Collabnb.' },
};

function shell({ title, description, canonical, schema, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)} | Collabnb</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${canonical}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:type" content="article" />
  <meta property="og:image" content="${origin}/og-image.png" />
  <link rel="icon" href="/assets/favicon.png" type="image/png" />
  <link rel="preconnect" href="https://api.fontshare.com" />
  <link href="https://api.fontshare.com/v2/css?f[]=satoshi@400,700&f[]=cabinet-grotesk@700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/guides/guides.css" />
  <script type="application/ld+json">
${json(schema)}
  </script>
</head>
<body>
  <header class="g-header">
    <a href="/index.html" class="g-logo"><img src="/assets/collabnb-logo.webp" alt="" width="24" height="24" /> Collabnb</a>
    <nav aria-label="Guides"><a href="/guides/">Guides</a><a href="/how-it-works.html">How it works</a><a href="/join.html" class="g-nav-cta">Join</a></nav>
  </header>
  <main id="main" class="g-main">
${body}
  </main>
  <footer class="g-footer">
    <p>Collabnb connects content creators with boutique stays. <a href="/faq.html">FAQ</a> · <a href="/pricing/">Pricing</a> · <a href="/privacy-policy.html">Privacy</a></p>
  </footer>
</body>
</html>
`;
}

function guidePage(g) {
  const url = `${origin}/guides/${g.slug}/`;
  const c = cta[g.audience];
  const faqs = [[g.question, g.answer], ...g.faq];
  const sources = g.sources.map((k) => SRC[k]);
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Guides', item: `${origin}/guides/` },
          { '@type': 'ListItem', position: 3, name: g.title, item: url },
        ],
      },
      {
        '@type': 'FAQPage',
        '@id': url,
        dateModified: UPDATED,
        mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
      },
    ],
  };
  const body = `    <article class="g-article">
      <p class="g-eyebrow">${g.audience === 'creator' ? 'For creators' : 'For hotels and hosts'}</p>
      <h1>${esc(g.question)}</h1>
      <p class="g-answer">${esc(g.answer)}</p>
      <p class="g-cta"><a class="g-btn" href="${c.href}">${c.label}</a><span>${c.note}</span></p>
${g.sections.map(([h, html]) => `      <section>\n        <h2>${esc(h)}</h2>\n        ${html}\n      </section>`).join('\n')}
      <section class="g-faq">
        <h2>Related questions</h2>
${g.faq.map(([q, a]) => `        <h3>${esc(q)}</h3>\n        <p>${esc(a)}</p>`).join('\n')}
      </section>
      <p class="g-cta g-cta-end"><a class="g-btn" href="${c.href}">${c.label}</a><span>${c.note}</span></p>
      <nav class="g-related" aria-label="More guides">
        <h2>More answers</h2>
        <ul>
${g.related.map((s) => `          <li><a href="/guides/${s}/">${esc(bySlug[s].question)}</a></li>`).join('\n')}
        </ul>
      </nav>
${sources.length ? `      <section class="g-sources">\n        <h2>Sources</h2>\n        <ul>\n${sources.map((s) => `          <li><a href="${s.url}" rel="noopener">${esc(s.name)}</a></li>`).join('\n')}\n        </ul>\n      </section>\n` : ''}      <p class="g-updated">Updated <time datetime="${UPDATED}">${prettyDate}</time></p>
    </article>`;
  return shell({ title: g.title, description: g.description, canonical: url, schema, body });
}

function indexPage() {
  const url = `${origin}/guides/`;
  const group = (aud) => guides.filter((g) => g.audience === aud)
    .map((g) => `          <li><a href="/guides/${g.slug}/"><strong>${esc(g.question)}</strong><span>${esc(g.answer)}</span></a></li>`).join('\n');
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Collabnb guides',
    url,
    hasPart: guides.map((g) => ({ '@type': 'WebPage', name: g.question, url: `${origin}/guides/${g.slug}/` })),
  };
  const body = `    <article class="g-article">
      <h1>Hotel collab questions, answered</h1>
      <p class="g-answer">Short answers to what creators and boutique hotels ask before working together.</p>
      <section>
        <h2>For creators</h2>
        <ul class="g-list">
${group('creator')}
        </ul>
      </section>
      <section>
        <h2>For hotels and hosts</h2>
        <ul class="g-list">
${group('host')}
        </ul>
      </section>
    </article>`;
  return shell({ title: 'Hotel collab questions, answered', description: 'Short answers for content creators and boutique hotels about hosted stays, pitches, rates, disclosure and agreements.', canonical: url, schema, body });
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'index.html'), indexPage());
for (const g of guides) {
  mkdirSync(join(outDir, g.slug), { recursive: true });
  writeFileSync(join(outDir, g.slug, 'index.html'), guidePage(g));
}
console.log(`Wrote ${guides.length + 1} pages to guides/`);

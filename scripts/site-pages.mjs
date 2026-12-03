import { mkdirSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { pages, posts } from "../web/landing/content.mjs";
import { lookDeck } from "../web/landing/look-deck.mjs";
import { renderThirdPartyNoticesPage } from "./third-party-notices.mjs";

const supplied = process.env.MENO_SITE_ORIGIN ?? "";
let origin = "";
if (supplied) {
  const url = new URL(supplied);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error(
      "MENO_SITE_ORIGIN must be a public HTTPS origin without a path",
    );
  origin = url.origin;
}
// This date describes when the editorial notes were written. Sitemap lastmod is
// intentionally omitted: generation time is not the same as content modified time.
const articleDate = "2026-11-17";
const esc = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const clean = (value) =>
  value
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
const absolute = (path) => origin + path;
const json = (value) => JSON.stringify(value).replaceAll("<", "\\u003c");
const mark = `<img src="/brand/meno-product-mark-colour.svg" width="35" height="31" alt="">`;
const brand = `<a class="logo" href="/" aria-label="Meno home">${mark}<b>meno<span>.</span></b></a>`;
const nav = `<div class="reading-progress" aria-hidden="true"></div><nav class="site-nav" aria-label="Primary">${brand}<div class="desktop-links"><a href="/landing/features/">Possibilities</a><a href="/landing/character-swap/">Character Swap</a><a href="/landing/pricing/">Credits</a><a href="/landing/blog/">Journal</a></div><div class="nav-end"><a class="nav-studio" href="/studio/" data-studio-entry>Enter the studio ↗</a><button class="menu-toggle" aria-expanded="false" aria-controls="mobile-menu" aria-label="Open navigation"><span></span><span></span></button></div></nav><div id="mobile-menu" hidden><a href="/landing/features/">Possibilities</a><a href="/landing/character-swap/">Character Swap</a><a href="/landing/pricing/">Credits & licence</a><a href="/landing/blog/">Journal</a><a href="/landing/faq/">Questions</a><a href="/studio/" data-studio-entry>Enter the studio</a></div>`;
export const footer = `<footer class="wrap editorial-footer"><div class="footer-directory"><div>${brand}<p>A new look. Still you.<br>MenoCorp · Smarter. Together.</p></div><nav aria-label="Product"><span class="label">THE STUDIO</span><a href="/landing/character-swap/">Character Swap</a><a href="/landing/features/">All possibilities</a><a href="/landing/how-it-works/">How it works</a><a href="/landing/pricing/">Credits & licence</a><a href="/landing/download/">Platform readiness</a></nav><nav aria-label="Resources"><span class="label">A CLEARER PICTURE</span><a href="/landing/blog/">The Meno journal</a><a href="/landing/faq/">Questions & answers</a><a href="/landing/about/">About MenoCorp</a><a href="/landing/privacy/">Privacy notice</a><a href="/landing/terms/">Terms & licence</a></nav></div><div class="footer-bottom"><span>© 2026 MenoCorp. All rights reserved.</span><span>Evaluation release · illustrative visuals</span><a href="#top">BACK TO TOP ↑</a></div></footer>`;
const publicFooter = footer.replace(
  '<a href="/landing/terms/">Terms & licence</a>',
  '<a href="/landing/terms/">Terms & licence</a><a href="/landing/third-party-notices/">Third-party notices</a>',
);
export const demo = `<section class="swap-film wrap" id="character-film" aria-labelledby="film-title"><div class="film-heading"><div><span class="label">A CHARACTER DIRECTION / CONCEPT FILM</span><h2 id="film-title">Keep the movement.<br><em>Explore the possibility.</em></h2></div><p>A short visual concept for the reference-led workflow. This is an animated illustration, not footage from a live MenoSwap session.</p></div><figure class="demo-player"><video id="character-demo" width="1280" height="720" controls playsinline preload="none" data-poster="/media/character-swap-poster.jpg" aria-describedby="film-caption"><source src="/media/character-swap-concept.mp4" type="video/mp4"><track kind="captions" src="/media/character-swap-en.vtt" srclang="en" label="English" default><p>Your browser cannot play this video. ${'<a href="/media/character-swap-concept.mp4">Download the illustrative concept film</a>'}.</p></video><figcaption id="film-caption"><span>08 SECONDS / CONCEPT FILM / NO AUDIO</span><span>Generated fictional adult · illustrative transformation</span></figcaption></figure><a class="underlined-link" href="/landing/character-swap/">Explore Character Swap <span aria-hidden="true">↗</span></a></section>`;
const sourceReelClips = [
  {
    file: "portrait-source",
    poster: "portrait-source",
    title: "Small expressions",
    caption: "A quiet look, a breath and a change in focus.",
    kind: "Portrait",
    alt: "Silent source footage of a woman looking into the camera.",
    shape: "portrait",
    size: "506 960",
  },
  {
    file: "creator-source",
    poster: "creator-source",
    title: "Natural conversation",
    caption: "Hand movement, speech rhythm and changing expression.",
    kind: "Creator",
    alt: "Silent source footage of a man speaking to the camera.",
    shape: "landscape",
    size: "960 540",
  },
  {
    file: "portrait-diverse-source",
    poster: "portrait-diverse-source",
    title: "A steady, direct gaze",
    caption: "A different face and framing, with movement kept natural.",
    kind: "Portrait",
    alt: "Silent source portrait footage of a woman with natural hair looking toward the camera.",
    shape: "portrait",
    size: "540 960",
  },
  {
    file: "creator-vertical-source",
    poster: "creator-vertical-source",
    title: "A creator at ease",
    caption: "A relaxed, conversational camera presence.",
    kind: "Creator",
    alt: "Silent vertical source footage of a man talking to the camera.",
    shape: "portrait",
    size: "540 960",
  },
  {
    file: "portrait-fashion-source",
    poster: "portrait-fashion-source",
    title: "A change in expression",
    caption: "A close portrait with small shifts in gaze and mood.",
    kind: "Portrait",
    alt: "Silent vertical source portrait of a woman looking toward the camera.",
    shape: "portrait",
    size: "540 960",
  },
  {
    file: "duo-creator-source",
    poster: "duo-creator-source",
    title: "Two people, one frame",
    caption: "A shared scene with natural movement and expressions.",
    kind: "People",
    alt: "Silent vertical source footage of two adults in a home workspace.",
    shape: "portrait",
    size: "540 960",
  },
];
export const sourceReel = `<section class="source-reel wrap" id="source-reel" role="region" aria-labelledby="source-reel-title"><div class="film-heading"><div><span class="label">REAL CAMERA MOMENTS</span><h2 id="source-reel-title">Expressions move.<br><em>Your look can follow.</em></h2></div><p>These licensed Pexels clips show different people, framing and natural movement. They are unaltered source footage, not MenoSwap or Lucy output. Start your own camera in the studio to see a live preview.</p></div><div class="source-reel-grid">${sourceReelClips.map((clip) => `<figure class="source-reel-card reveal"><div class="source-reel-frame source-reel-frame-${clip.shape}"><video width="${clip.size.split(" ")[0]}" height="${clip.size.split(" ")[1]}" controls playsinline preload="none" data-poster="/media/${clip.poster}-poster.jpg" aria-label="${clip.alt}"><source src="/media/${clip.file}-loop.mp4" type="video/mp4">Your browser cannot play this video.</video><span class="source-reel-tag">SOURCE FOOTAGE / ${clip.kind.toUpperCase()}</span></div><figcaption><strong>${clip.title}</strong><span>${clip.caption}</span></figcaption></figure>`).join("")}</div><p class="source-reel-note">Sample footage by Pexels contributors. Playback starts only when you press play. Meno does not process these clips.</p></section>`;
const postCards = (posts) =>
  `<div class="journal-grid">${posts.map((p, i) => `<a class="journal-card reveal" href="/landing/blog/${p.slug}/"><div class="journal-art art-${i % 4}" aria-hidden="true"><span>0${i + 1}</span></div><span class="label">${p.category} / ${p.read}</span><h3>${p.title}</h3><p>${p.intro}</p><span class="text-link">Read the note ↗</span></a>`).join("")}</div>`;
function meta(page, path, schemas = []) {
  const title = page.seo,
    description = page.description;
  const graph = [
    {
      "@type": "Organization",
      ...(origin ? { "@id": origin + "/#organization", url: origin } : {}),
      name: "MenoCorp",
      brand: { "@type": "Brand", name: "Meno" },
    },
    ...(origin
      ? [
          {
            "@type": "WebSite",
            "@id": origin + "/#website",
            url: absolute("/"),
            name: "Meno by MenoCorp",
            publisher: { "@id": origin + "/#organization" },
          },
        ]
      : []),
    ...(origin
      ? [
          {
            "@type": "WebPage",
            "@id": absolute(path) + "#webpage",
            url: absolute(path),
            name: title,
            description,
            inLanguage: "en",
            isPartOf: { "@id": origin + "/#website" },
            publisher: { "@id": origin + "/#organization" },
          },
        ]
      : []),
    ...schemas,
  ];
  const imagePreload =
    path === "/" || path === "/landing/start/"
      ? '<link rel="preload" as="image" href="/effects-sheet.webp" type="image/webp" fetchpriority="high">'
      : "";
  return `<!-- MENO_META --><title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta name="robots" content="${origin ? "index,follow,max-image-preview:large,max-video-preview:-1" : "noindex,follow"}"><meta property="og:type" content="${page.article ? "article" : "website"}"><meta property="og:site_name" content="Meno by MenoCorp"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}">${origin ? `<link rel="canonical" href="${esc(absolute(path))}"><meta property="og:url" content="${esc(absolute(path))}"><meta property="og:image" content="${esc(absolute("/media/character-swap-poster.jpg"))}"><meta property="og:image:width" content="1280"><meta property="og:image:height" content="720"><meta property="og:image:alt" content="Meno by MenoCorp — A new look. Still you."><meta name="twitter:image" content="${esc(absolute("/media/character-swap-poster.jpg"))}">` : ""}${imagePreload}<link rel="icon" type="image/svg+xml" href="/meno-icon.svg"><script type="application/ld+json">${json({ "@context": "https://schema.org", "@graph": graph })}</script><!-- /MENO_META -->`;
}
function faqBlock(rows) {
  return `<section class="page-faq article-section"><span class="label">THE USEFUL DETAILS</span><h2>Before you begin.</h2><div class="faq-list">${rows.map(([q, a]) => `<details><summary>${q}<span aria-hidden="true">+</span></summary><p>${a}</p></details>`).join("")}</div></section>`;
}
function schemaFaq(rows) {
  return {
    "@type": "FAQPage",
    mainEntity: rows.map(([q, a]) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };
}
function related(slugs) {
  return `<section class="related"><span class="label">KEEP EXPLORING</span><div>${slugs
    .map((slug) => {
      const article = slug.startsWith("blog/")
        ? posts.find((p) => p.slug === slug.slice(5))
        : null;
      const page = pages.find((p) => p.slug === slug);
      return `<a href="/landing/${slug}/">${article?.title ?? clean(page?.title ?? "The Meno journal")} <span aria-hidden="true">↗</span></a>`;
    })
    .join("")}</div></section>`;
}
const all = [
  ...pages,
  {
    slug: "blog",
    title: "Notes for a<br><em>different point of view.</em>",
    seo: "Meno Journal — reference, performance and creative guides",
    description:
      "Practical Meno guides to reference portraits, Character Swap, live camera latency and virtual-camera setup. Clear notes for your next creative session.",
    eyebrow: "THE MENO JOURNAL",
    lead: "A few useful things to know before your next idea. Practical guides, clear limitations and considered creative direction.",
    body: postCards(posts),
  },
];
for (const post of posts) {
  all.push({
    ...post,
    slug: "blog/" + post.slug,
    title: post.title,
    eyebrow: post.category,
    lead: post.intro,
    article: true,
    body: `<div class="article-meta"><span>By MenoCorp</span><time datetime="${articleDate}">17 November 2026</time><span>${post.read} read</span></div><div class="article-layout"><nav class="article-toc" aria-label="In this article"><span class="label">IN THIS NOTE</span>${post.sections.map(([h], i) => `<a href="#section-${i + 1}">${h}</a>`).join("")}</nav><article class="prose">${post.sections.map(([h, p], i) => `<section id="section-${i + 1}"><h2>${h}</h2><p>${p}</p></section>`).join("")}<aside class="editorial-note">Product status checked 17 November 2026. See the <a href="/landing/faq/">FAQ</a> for evaluation limits. These guides make no perfect-likeness or fixed-latency promise.</aside></article></div>`,
  });
}
for (const page of all) {
  const path = "/landing/" + page.slug + "/",
    schemas = [];
  if (page.faqs) schemas.push(schemaFaq(page.faqs));
  if (origin)
    schemas.push({
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Meno",
          item: absolute("/landing/"),
        },
        ...(page.article
          ? [
              {
                "@type": "ListItem",
                position: 2,
                name: "Journal",
                item: absolute("/landing/blog/"),
              },
            ]
          : []),
        {
          "@type": "ListItem",
          position: page.article ? 3 : 2,
          name: clean(page.title),
          item: absolute(path),
        },
      ],
    });
  if (page.article)
    schemas.push({
      "@type": "BlogPosting",
      headline: clean(page.title),
      description: page.description,
      author: { "@type": "Organization", name: "MenoCorp" },
      publisher: { "@type": "Organization", name: "MenoCorp" },
      datePublished: articleDate,
      dateModified: articleDate,
      inLanguage: "en",
      ...(origin
        ? {
            mainEntityOfPage: absolute(path),
            url: absolute(path),
            image: absolute("/media/character-swap-poster.jpg"),
          }
        : {}),
      isAccessibleForFree: true,
    });
  const content =
    page.body.replace("<div data-demo-slot></div>", demo) +
    (page.slug === "features" ? lookDeck : "");
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#00091f">${meta(page, path, schemas)}<link rel="stylesheet" href="/landing/style.css"><link rel="stylesheet" href="/landing/editorial.css"></head><body class="editorial-page ${page.article ? "article-page" : ""}" id="top"><a class="skip-link" href="#content">Skip to content</a>${nav}<main id="content" class="wrap editorial-main"><nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Meno</a><span aria-hidden="true">/</span>${page.article ? '<a href="/landing/blog/">Journal</a><span aria-hidden="true">/</span>' : ""}<span aria-current="page">${page.article ? "Field note" : page.eyebrow.split("/")[0]}</span></nav><header class="editorial-hero"><span class="label">${page.eyebrow}</span><h1>${page.title}</h1><p>${page.lead}</p></header>${content}${page.faqs ? faqBlock(page.faqs) : ""}${page.related ? related(page.related) : ""}${page.slug === "start" ? "" : `<section class="page-invite"><span class="label">YOUR NEXT POINT OF VIEW</span><h2>A little more<br><em>possibility.</em></h2><a href="/studio/" data-studio-entry>Prepare your studio <span aria-hidden="true">↗</span></a></section>`}</main>${footer}<script type="module" src="/landing/enhancements.js"></script></body></html>`;
  mkdirSync("web/landing/" + page.slug, { recursive: true });
  writeFileSync("web/landing/" + page.slug + "/index.html", html.replace(footer, publicFooter));
}
// Keep the hand-crafted home page; replace only bounded generated sections and metadata.
let home = readFileSync("web/landing/index.html", "utf8");
home = home
  .replace(/<!-- MENO_META -->[\s\S]*?<!-- \/MENO_META -->/g, "")
  .replace(/<title>[\s\S]*?<\/title>/, "")
  .replace(/<meta name="description"[^>]*>/, "");
const schemas = [
  {
    "@type": "SoftwareApplication",
    name: "Meno",
    applicationCategory: "MultimediaApplication",
    operatingSystem: "Web browser",
    description:
      "Creative camera studio with reference-led cloud editing through MenoSwap 1.0.",
    ...(origin ? { url: absolute("/") } : {}),
    isAccessibleForFree: true,
  },
];
home = home.replaceAll(
  '<link rel="stylesheet" href="/landing/editorial.css">',
  "",
);
home = home
  .replace(
    "</head>",
    meta(
      {
        seo: "Meno — MenoSwap live creative camera studio",
        description:
          "A new look. Still you. Explore MenoSwap 1.0, MenoCorp’s reference-led live camera studio, and learn how cloud processing works.",
      },
      "/",
      schemas,
    ) + '<link rel="stylesheet" href="/landing/editorial.css"></head>',
  )
  .replace(
    /(<link rel="stylesheet" href="\/landing\/editorial.css">){2,}/g,
    "$1",
  );
home = home.replace(
  /<!-- MENO_EXPANSION -->[\s\S]*?<!-- \/MENO_EXPANSION -->/g,
  "",
);
home = home.replace(
  '<section class="closing">',
  `<!-- MENO_EXPANSION -->${lookDeck}${sourceReel}${demo}<section class="journal-home wrap"><div class="film-heading"><div><span class="label">THE MENO JOURNAL</span><h2>A little know-how.<br><em>A better starting point.</em></h2></div><a class="text-link" href="/landing/blog/">All field notes ↗</a></div>${postCards(posts.slice(0, 3))}</section><!-- /MENO_EXPANSION --><section class="closing">`,
);
home = home.replace(
  /<!-- MENO_DIRECTORY -->[\s\S]*?<!-- \/MENO_DIRECTORY -->/g,
  "",
);
const directory = publicFooter.slice(
  publicFooter.indexOf('<div class="footer-directory">'),
  publicFooter.indexOf('<div class="footer-bottom">'),
);
home = home.replace(
  '<div class="footer-top">',
  `<!-- MENO_DIRECTORY -->${directory}<!-- /MENO_DIRECTORY --><div class="footer-top">`,
);
home = home.replaceAll('href="/landing/start/"', 'href="/studio/"');
home = home.replaceAll('href="/?credits=1"', 'href="/studio/?credits=1"');
home = home.replaceAll('href="/studio/"', 'href="/studio/" data-studio-entry');
if (!home.includes('href="/landing/blog/"'))
  throw new Error("Journal links were not generated");
writeFileSync("web/landing/index.html", home);
const rootHome = home
  .replaceAll('href="./style.css"', 'href="/landing/style.css"')
  .replaceAll('src="./site.js"', 'src="/landing/site.js"');
writeFileSync("web/index.html", rootHome);
const noticeMarkdown = readFileSync("THIRD_PARTY_NOTICES.md", "utf8");
const noticeLicenseFiles = [...readdirSync("docs/licenses").filter((name) => name.endsWith(".txt")), "stageshow-MIT.txt"];
mkdirSync("web/landing/third-party-notices", { recursive: true });
writeFileSync(
  "web/landing/third-party-notices/index.html",
  renderThirdPartyNoticesPage(noticeMarkdown, noticeLicenseFiles),
);
const paths = [
  "/",
  ...all.map((page) => "/landing/" + page.slug + "/"),
  "/landing/third-party-notices/",
];
writeFileSync(
  "web/public/robots.txt",
  origin
    ? `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /studio/\nSitemap: ${origin}/sitemap.xml\n`
    : "User-agent: *\nDisallow: /\n# Preview build: set MENO_SITE_ORIGIN to generate indexable marketing pages.\n",
);
writeFileSync(
  "web/public/sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${origin ? paths.map((path) => `<url><loc>${esc(absolute(path))}</loc></url>`).join("") : ""}</urlset>\n`,
);
const llmsPages = all.map((page) => ({
  path: "/landing/" + page.slug + "/",
  title: clean(page.title),
  description: page.description,
  summary: page.lead,
}));
const llmsLinks = llmsPages
  .map(
    (page) => `- [${page.title}](${absolute(page.path)}): ${page.description}`,
  )
  .join("\n");
writeFileSync(
  "web/public/llms.txt",
  `# Meno by MenoCorp\n\n> Meno is a creative camera studio by MenoCorp. MenoSwap 1.0 is its reference-led cloud editing feature. This is an evaluation release; commercial checkout and production virtual-camera support are not enabled.\n\n## Current product facts\n- Meno is the application; MenoCorp is the company brand; MenoSwap 1.0 is the feature name.\n- MenoSwap is the default camera model in the web and desktop studio. The main canvas shows its output; the input camera view can be hidden.\n- Starting a session sends live video and any selected reference image to the configured processing provider. Exact likeness and universal latency are not guaranteed.\n- Proposed usage rates are 120 Meno credits per minute in Standard mode and 240 in Fast mode. Purchases and wallet-to-video reconciliation are not enabled.\n- Linux virtual output is experimental. Windows and macOS native camera components and signed installers remain in development.\n- Evaluation and provider limitations are described on the linked pages. Do not treat proposed prices or rates as an active commercial offer.\n\n## Public pages\n${llmsLinks}\n\n## Further reading\n- [Full discovery index](${absolute("/llms-full.txt")})\n- [Questions and answers](${absolute("/landing/faq/")})\n- [Privacy notice](${absolute("/landing/privacy/")})\n- [Evaluation terms](${absolute("/landing/terms/")})\n- [Platform readiness](${absolute("/landing/download/")})\n`,
);
writeFileSync(
  "web/public/llms-full.txt",
  `# Meno by MenoCorp — full discovery index\n\nThis file summarizes the publicly available evaluation pages. The linked pages are authoritative and may contain fuller context.\n\n${llmsPages.map((page) => `## ${page.title}\n\nURL: ${absolute(page.path)}\n\n${page.summary}\n\n${page.description}`).join("\n\n")}\n`,
);
writeFileSync(
  "web/public/meno-icon.svg",
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="12" fill="#00091f"/><path d="m6 25 10-11 8 8 9-9 10 12-12 12-9-9-7 8Z" fill="#0d8cfd"/></svg>`,
);
// Keep the client application out of search results; the public editorial site is
// the canonical discovery surface and has its own server-rendered pages.
const appIndex = readFileSync("web/studio/index.html", "utf8")
  .replace(/<meta name="robots"[^>]*>/g, "")
  .replace(/<meta name="description"[^>]*>/g, "")
  .replace(
    /<title>[\s\S]*?<\/title>/,
    "<title>Meno Studio — Creative camera workspace</title>",
  )
  .replace(
    "</head>",
    '<meta name="robots" content="noindex,follow"><meta name="description" content="Meno is a creative camera studio by MenoCorp. Visit the public site for product details and evaluation status."><script type="module">if(!("__TAURI_INTERNALS__" in window)){fetch("/api/v1/public/launch-status",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(s=>{if(s?.prelaunch)location.replace("/?prelaunch=1")}).catch(()=>{})}</script></head>',
  );
writeFileSync("web/studio/index.html", appIndex);
console.log(
  `Generated ${all.length} subpages and home metadata. Indexing: ${origin ? "configured HTTPS origin" : "disabled for preview (MENO_SITE_ORIGIN unset)"}.`,
);

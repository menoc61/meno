# Website expansion

20 November 2026. The marketing site contains static, server-readable pages for Character Swap, features, method, pricing, platform readiness, company, FAQ, pre-studio, privacy, terms, the journal and four practical articles. Content is generated from `web/landing/content.mjs` by `scripts/site-pages.mjs`; Vite builds each HTML entry so its content is readable without JavaScript.

Set `MENO_SITE_ORIGIN` to the real HTTPS origin in the production build environment before publishing. Example: `MENO_SITE_ORIGIN=https://meno.example npm run build`. This generates absolute canonicals, social metadata, a sitemap without guessed modification dates, linked `llms.txt` and `llms-full.txt` indexes, and Schema.org organization, website, webpage, breadcrumb, FAQ and article data that matches visible content. The web studio at `/studio/` is marked `noindex`; the public marketing home at `/` is the discovery surface, with editorial pages under `/landing/`. Without a configured real domain, preview builds deliberately disallow indexing and omit canonicals/sitemap URLs. Do not use the example domain in production.

Search and answer-engine content should stay direct and verifiable: lead with a short answer, explain current release limits beside product claims, and keep FAQs consistent with the visible page. The machine-readable indexes include every public editorial page and article. No geographic office, service area, customer quote, usage statistic or provider authorization is asserted without evidence. Meno has no verified local service footprint to target with location keywords. Structured data, `llms.txt` and SEO metadata can improve crawlability and extraction, but do not guarantee rankings, rich results or AI citations.

After the real domain is live, verify the sitemap and canonical URLs in Google Search Console and Bing Webmaster Tools, validate structured data, and inspect social previews. Domain ownership and webmaster verification still need to be completed by the site owner; no search-engine account has been configured here.

The pre-studio offers guided onboarding or direct reference preparation, with an optional checklist. Neither opens the camera. Editorial motion respects reduced-motion preferences; video does not autoplay or preload and pauses offscreen.

The shared portrait sheet is the home page's largest early visual. The generator adds a high-priority image preload only on the home and pre-studio pages that use it near the start of the page; other pages avoid the extra request. The source reel stays user-started with `preload="none"`.

The bundled eight-second concept film uses original generated fictional-adult illustrations. It is explicitly labelled and is not a recording of Character Swap or proof of live likeness. Replace it with an authorized, evaluated real session capture before presenting real model results. No provider promotional footage has been copied.

A final deployment requires a real domain, crawler verification and the product/legal release conditions in PRODUCTION-READINESS.md. Social previews use the bundled concept poster at `/media/character-swap-poster.jpg`. No new deployment was made for this handoff.

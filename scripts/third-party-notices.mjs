const escapeHtml = (value) => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;");

function inlineMarkdown(value) {
  const escaped = escapeHtml(value);
  return escaped
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noreferrer">$1</a>')
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

export function renderNoticeMarkdown(markdown) {
  const blocks = [];
  let paragraph = [];
  let list = [];
  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(`<p>${paragraph.map(inlineMarkdown).join(" ")}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (!list.length) return;
    blocks.push(`<ul>${list.map((item) => `<li>${inlineMarkdown(item)}</li>`).join("")}</ul>`);
    list = [];
  };

  for (const line of markdown.replaceAll("\r", "").split("\n")) {
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      blocks.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
    if (bullet) {
      flushParagraph();
      list.push(bullet[1]);
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks.join("\n");
}

export function renderThirdPartyNoticesPage(markdown, licenseFiles = [], {
  brandImage = "/brand/meno-product-mark-colour.svg",
  brandAlt = "",
  brandName = "Meno",
} = {}) {
  const downloads = [
    `<a class="download" href="/notices/licenses/npm/index.json" download>npm dependency license index <span aria-hidden="true">↓</span></a>`,
    ...licenseFiles.map((name) =>
    `<a class="download" href="/notices/licenses/${encodeURIComponent(name)}" download>${escapeHtml(name)} <span aria-hidden="true">↓</span></a>`,
    ),
  ].join("");
  const brand = `<img src="${escapeHtml(brandImage)}" alt="${escapeHtml(brandAlt)}">${brandName ? `<span>${escapeHtml(brandName)}</span>` : ""}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="description" content="Third-party software, media and font notices for Meno.">
<title>Third-party notices · Meno</title><style>
:root{font-family:Inter,"DM Sans",system-ui,sans-serif;color:#e8eefb;background:#080e1a;font-synthesis:none;font-weight:400}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 50% -15%,#172a4c 0,transparent 48%),#080e1a}main{width:min(920px,calc(100% - 36px));margin:0 auto;padding:44px 0 80px}.brand{display:flex;align-items:center;gap:10px;color:#f4f7ff;font-size:18px;font-weight:700;text-decoration:none}.brand img{width:auto;height:32px;max-width:210px;object-fit:contain}.eyebrow{margin-top:62px;color:#82b3ff;font-size:11px;font-weight:700;letter-spacing:.18em}h1{margin:12px 0;font-size:clamp(34px,7vw,62px);letter-spacing:-.055em;line-height:1.02}.intro{max-width:660px;color:#a9b7cf;font-size:15px;line-height:1.75}.downloads{display:flex;flex-wrap:wrap;gap:8px;margin:26px 0 42px}.download{display:inline-flex;gap:14px;align-items:center;border:1px solid #263856;border-radius:9px;padding:10px 13px;background:#111b2c;color:#c7d8f4;font-size:12px;text-decoration:none}.download:hover{border-color:#538dd8}.notices{padding:24px clamp(18px,4vw,42px);border:1px solid #26334b;border-radius:18px;background:#0e1624d9;box-shadow:0 25px 90px #0004}.notices h1{font-size:28px;margin:0 0 20px}.notices h2{margin:32px 0 10px;color:#dce8ff;font-size:18px;letter-spacing:-.02em}.notices h3{margin:25px 0 8px;color:#cad9f2;font-size:14px}.notices p,.notices li{color:#aebbd1;font-size:13px;line-height:1.8;overflow-wrap:anywhere}.notices p{white-space:pre-wrap}.notices ul{padding-left:20px}.notices a{color:#8ebcff;text-underline-offset:3px}.notices code{padding:2px 5px;border-radius:4px;background:#19243a;color:#d4e2f8;font-size:.9em}.back{display:inline-block;margin-top:26px;color:#8ebcff;font-size:12px;text-decoration:none}@media(max-width:600px){main{padding-top:28px}.eyebrow{margin-top:42px}.notices{padding:21px 16px}}
</style></head><body><main><a class="brand" href="/" aria-label="${escapeHtml(brandAlt || brandName || "Meno")} home">${brand}</a>
<div class="eyebrow">TRUST / SOFTWARE ATTRIBUTION</div><h1>Third-party notices</h1><p class="intro">Licences and source acknowledgements for software, fonts and media used by Meno. This inventory is provided with the application and its installers.</p>
<div class="downloads" aria-label="Additional license texts">${downloads}</div><article class="notices">${renderNoticeMarkdown(markdown)}</article><a class="back" href="/">← Back to Meno</a></main></body></html>`;
}

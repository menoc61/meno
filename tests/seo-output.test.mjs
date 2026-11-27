import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const tempRoots = [];
function generate(origin) {
  const cwd = mkdtempSync(join(tmpdir(), 'meno-seo-'));
  tempRoots.push(cwd);
  cpSync(join(root, 'landing'), join(cwd, 'landing'), { recursive: true });
  cpSync(join(root, 'public'), join(cwd, 'public'), { recursive: true });
  cpSync(join(root, 'index.html'), join(cwd, 'index.html'));
  const env = { ...process.env };
  delete env.MENO_SITE_ORIGIN;
  if (origin) env.MENO_SITE_ORIGIN = origin;
  const result = spawnSync(process.execPath, [join(root, 'scripts/site-pages.mjs')], { cwd, env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return cwd;
}
after(() => tempRoots.forEach(path => rmSync(path, { recursive: true, force: true })));

test('preview output stays no-index and its discovery index includes every article', () => {
  const cwd = generate();
  const robots = readFileSync(join(cwd, 'public/robots.txt'), 'utf8');
  const page = readFileSync(join(cwd, 'landing/faq/index.html'), 'utf8');
  const sitemap = readFileSync(join(cwd, 'public/sitemap.xml'), 'utf8');
  const llms = readFileSync(join(cwd, 'public/llms.txt'), 'utf8');
  assert.match(robots, /Disallow: \/\n/);
  assert.match(page, /<meta name="robots" content="noindex,follow">/);
  assert.doesNotMatch(page, /rel="canonical"/);
  assert.match(sitemap, /<urlset[\s\S]*><\/urlset>/);
  for (const slug of ['a-better-reference-photo', 'lower-live-camera-latency', 'character-swap-vs-style-change', 'virtual-camera-guide']) {
    assert.ok(llms.includes(`/landing/blog/${slug}/`), `llms.txt should list ${slug}`);
  }
  assert.match(readFileSync(join(cwd, 'index.html'), 'utf8'), /name="robots" content="noindex,follow"/);
});

test('production output has canonical public pages, valid discovery URLs and factual page schema', () => {
  const origin = 'https://meno.example';
  const cwd = generate(origin);
  const faq = readFileSync(join(cwd, 'landing/faq/index.html'), 'utf8');
  const home = readFileSync(join(cwd, 'landing/index.html'), 'utf8');
  const start = readFileSync(join(cwd, 'landing/start/index.html'), 'utf8');
  const article = readFileSync(join(cwd, 'landing/blog/a-better-reference-photo/index.html'), 'utf8');
  const sitemap = readFileSync(join(cwd, 'public/sitemap.xml'), 'utf8');
  const llms = readFileSync(join(cwd, 'public/llms.txt'), 'utf8');
  const llmsFull = readFileSync(join(cwd, 'public/llms-full.txt'), 'utf8');
  assert.match(faq, /<link rel="canonical" href="https:\/\/meno\.example\/landing\/faq\/">/);
  assert.match(faq, /"@type":"WebPage"/);
  assert.match(faq, /"@type":"FAQPage"/);
  assert.match(home, /rel="preload" as="image" href="\/effects-sheet\.webp"[^>]*fetchpriority="high"/);
  assert.match(start, /rel="preload" as="image" href="\/effects-sheet\.webp"[^>]*fetchpriority="high"/);
  assert.doesNotMatch(faq, /rel="preload" as="image" href="\/effects-sheet\.webp"/);
  assert.match(article, /"@type":"BlogPosting"/);
  assert.match(article, /og:image" content="https:\/\/meno\.example\/media\/character-swap-poster\.jpg/);
  assert.match(sitemap, /<loc>https:\/\/meno\.example\/landing\/faq\/<\/loc>/);
  assert.doesNotMatch(sitemap, /<lastmod>/);
  assert.match(llms, /https:\/\/meno\.example\/landing\/blog\/virtual-camera-guide\//);
  assert.match(llmsFull, /## A better reference makes a better starting point\./);
  assert.match(readFileSync(join(cwd, 'public/robots.txt'), 'utf8'), /Sitemap: https:\/\/meno\.example\/sitemap\.xml/);
});

#!/usr/bin/env node
// og:image и twitter:image для страниц, где картинки для соцсетей нет.
//
//   node scripts/og-meta.js [--dry-run]
//
// На каждой странице сайта (*.html, кроме 404.html, файла верификации Яндекса и служебных папок), где нет
// <meta property="og:image">, добавляет после последнего og:*-тега:
//   og:image (общая картинка assets/og/probarium-og-1200x630.jpg), og:image:width, og:image:height, og:image:alt,
//   twitter:card = summary_large_image и twitter:image — если их ещё нет.
// Страницы, где og:image уже есть (статьи блога и главная — assets/og-cover.jpg), не трогает. Идемпотентно.
// Вызывается и из scripts/blog-seo.js, поэтому новые страницы получают теги при обычном прогоне после публикации.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const IMG = 'https://probarium.ru/assets/og/probarium-og-1200x630.jpg';
const ALT = 'Probarium: клинические испытания медицинских изделий';
const SKIP_TOP = new Set(['scripts', 'seo-audit', 'seo-nov', 'dist', 'node_modules', 'factcheck']);

function listPages() {
  const out = [];
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (!rel && SKIP_TOP.has(e.name)) continue; walk(path.join(dir, e.name), r); }
      else if (e.name.endsWith('.html') && r !== '404.html' && !/^yandex_[0-9a-f]+\.html$/.test(r)) out.push(r);
    }
  })(ROOT, '');
  return out.sort();
}

function addTags(h) {
  if (/<meta property="og:image"/.test(h)) return h;
  const nl = h.includes('\r\n') ? '\r\n' : '\n';
  const tags = [
    `<meta property="og:image" content="${IMG}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${ALT}">`,
  ];
  if (!/<meta name="twitter:card"/.test(h)) tags.push('<meta name="twitter:card" content="summary_large_image">');
  if (!/<meta name="twitter:image"/.test(h)) tags.push(`<meta name="twitter:image" content="${IMG}">`);
  const og = [...h.matchAll(/<meta property="og:[^"]+"[^>]*>[ \t]*\r?\n?/g)];
  if (og.length) {
    const last = og[og.length - 1];
    const end = last.index + last[0].length;
    const lineEnds = /\n$/.test(last[0]);
    return h.slice(0, end) + (lineEnds ? '' : nl) + tags.join(nl) + nl + h.slice(end);
  }
  if (!/<\/head>/i.test(h)) throw new Error('нет </head>');
  return h.replace(/<\/head>/i, tags.join(nl) + nl + '</head>');
}

function run({ dry = false, quiet = false } = {}) {
  const changed = [];
  for (const rel of listPages()) {
    const p = path.join(ROOT, rel);
    const h = fs.readFileSync(p, 'utf8');
    const out = addTags(h);
    if (out !== h) { changed.push(rel); if (!dry) fs.writeFileSync(p, out); }
  }
  if (!quiet || changed.length) console.log(`og-meta: ${dry ? '[dry-run] ' : ''}добавлено на страниц: ${changed.length}`);
  return changed;
}

module.exports = { run, addTags, IMG };

if (require.main === module) {
  const changed = run({ dry: process.argv.includes('--dry-run') });
  changed.forEach(r => console.log('  ' + r));
}

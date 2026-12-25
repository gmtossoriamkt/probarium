// The homepage must display the same three newest published articles as /blog/.
// Read only the assembled site, never the unpublished editorial queue.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

module.exports = function syncHomeLatest(root) {
  const file = path.join(root, 'index.html');
  const blog = fs.readFileSync(path.join(root, 'blog/index.html'), 'utf8');
  const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  const cards = [...blog.matchAll(/<article class="case-card">[^]*?<\/article>/g)].slice(0, 3);
  assert.equal(cards.length, 3, 'Expected three published blog cards');
  const seen = new Set();
  let prev = '9999-99-99';
  const rows = cards.map(([card]) => {
    const date = card.match(/<time class="publication-date" datetime="(\d{4}-\d{2}-\d{2})">([^<]+)<\/time>/);
    const link = card.match(/<h3><a href="(\/blog\/[a-z0-9-]+\/)">([^<]+)<\/a><\/h3>/);
    const desc = card.match(/<p>([^<]+)<\/p>/);
    assert(date && link && desc, 'Unexpected blog card format');
    const [, iso, label] = date;
    const [, href, title] = link;
    assert(iso <= prev && !seen.has(href), 'Duplicate or out-of-order blog cards');
    prev = iso;
    seen.add(href);
    assert(sitemap.includes('<loc>https://probarium.ru' + href + '</loc>'), 'Article absent from sitemap: ' + href);
    assert(fs.existsSync(path.join(root, href.slice(1), 'index.html')), 'Article absent from release: ' + href);
    return '        <article class="case-card">\n' +
      '          <span class="tag"><time datetime="' + iso + '">' + label + '</time></span>\n' +
      '          <h3><a href="' + href + '">' + title + '</a></h3>\n' +
      '          <p>' + desc[1] + '</p>\n' +
      '        </article>';
  });
  const html = fs.readFileSync(file, 'utf8');
  const section = /<!--enh:latest-->([^]*?)<!--\/enh:latest-->/g;
  const matches = [...html.matchAll(section)];
  assert.equal(matches.length, 1, 'Expected one homepage Latest Articles section');
  const original = matches[0][1];
  const grid = /(<div class="cases">\s*)[^]*?(\s*<\/div>\s*<p style="text-align:center;margin-top:28px;">)/;
  assert(grid.test(original), 'Expected one homepage article card grid');
  const next = original.replace(grid, (_, a, b) => a.trimEnd() + '\n' + rows.join('\n') + b);
  fs.writeFileSync(file, html.replace(matches[0][0], () => '<!--enh:latest-->' + next + '<!--/enh:latest-->'));
  console.log('sync-home-latest: ' + [...seen].join(', '));
};

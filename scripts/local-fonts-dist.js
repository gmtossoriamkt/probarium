// Use byte-identical fonts from Google Fonts, served by this origin.
// Apply only to the publication copy, including articles generated from old templates.
// Unknown Google Fonts URLs fail explicitly rather than silently changing the design.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sheets = new Map([
  ['https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap', 'site.css'],
  ['https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@500&display=swap', '404.css'],
  ['https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700;800&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;600&display=swap', 'classifier.css']
]);
const hintHosts = new Set(['https://fonts.googleapis.com', 'https://fonts.gstatic.com']);
module.exports = function localFonts(OUT) {
  const FONT = path.join(OUT, 'assets/fonts');
  const hashes = new Set();
  for (const line of fs.readFileSync(path.join(FONT, 'SHA256SUMS.txt'), 'utf8').trim().split('\n')) {
    const m = /^([0-9a-f]{64})  ([a-zA-Z0-9_./-]+)$/.exec(line);
    if (!m || m[2].split('/').includes('..')) throw new Error('local-fonts: invalid manifest line');
    const raw = fs.readFileSync(path.join(FONT, m[2]));
    if (crypto.createHash('sha256').update(raw).digest('hex') !== m[1]) throw new Error('local-fonts: checksum mismatch: ' + m[2]);
    if (m[2].endsWith('.woff2') && (raw.toString('ascii', 0, 4) !== 'wOF2' || raw.readUInt32BE(8) !== raw.length))
      throw new Error('local-fonts: invalid WOFF2: ' + m[2]);
    hashes.add(m[2]);
  }
  for (const family of ['ibmplexmono','inter','spacegrotesk']) {
    if (!hashes.has(family+'/OFL.txt')) throw new Error('local-fonts: missing license: '+family);
  }
  const usedFiles = new Set();
  for (const sheet of sheets.values()) {
    const css = fs.readFileSync(path.join(FONT, sheet), 'utf8');
    const files = [...css.matchAll(/url\(\/assets\/fonts\/([^)]+\.woff2)\)/g)].map(x=>x[1]);
    if (!files.length || (css.match(/url\(/g) || []).length !== files.length)
      throw new Error('local-fonts: unexpected CSS source: '+sheet);
    for (const file of files) {
      if (!hashes.has(file)) throw new Error('local-fonts: missing manifest entry: '+file);
      usedFiles.add(file);
    }
  }
  let pages = 0;
  const counts = new Map([...sheets.values()].map(x=>[x,0]));
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, {withFileTypes:true})) {
      const p = path.join(dir,e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.html')) continue;
      const html = fs.readFileSync(p,'utf8');
      const changed = html.replace(/<link\b[^>]*>/gi,tag=>{
        const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1].replace(/&amp;/g,'&');
        if (!href) return tag;
        if (hintHosts.has(href) && /\brel\s*=\s*["'](?:preconnect|dns-prefetch)["']/i.test(tag)) return '';
        if (!/^https:\/\/fonts\.googleapis\.com\/css2\?/.test(href)) return tag;
        const sheet = sheets.get(href);
        if (!sheet || !/\brel\s*=\s*["']stylesheet["']/i.test(tag))
          throw new Error('local-fonts: unknown stylesheet in '+p);
        counts.set(sheet,counts.get(sheet)+1);
        return '<link rel="stylesheet" href="/assets/fonts/'+sheet+'">';
      });
      if (/fonts\.(googleapis|gstatic)\.com/.test(changed))
        throw new Error('local-fonts: external font reference remains in '+p);
      if (changed!==html) { fs.writeFileSync(p,changed); pages++; }
    }
  })(OUT);
  console.log('local-fonts-dist: '+pages+' HTML, '+usedFiles.size+' original WOFF2, '+[...counts].map(([k,v])=>k+'='+v).join(', '));
};

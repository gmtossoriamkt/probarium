#!/usr/bin/env node
// IndexNow (Яндекс): сообщает о новых и изменённых страницах probarium.ru после деплоя.
// Без зависимостей, Node 18+ (глобальный fetch).
//
//   node scripts/indexnow.js <before> <after> [--dry-run]   — изменённые *.html между двумя коммитами
//   node scripts/indexnow.js --files a/index.html b/index.html [--dry-run]
//                                                           — список файлов или адресов (https://probarium.ru/...)
//   node scripts/indexnow.js --all-blog [--dry-run]         — все статьи блога из sitemap.xml (разовый прогон)
//
// Что отправляется: новые и изменённые страницы сайта (blog/<slug>/, /blog/, главная и любые другие публичные
// страницы), адрес — https://probarium.ru/путь/ со слэшем.
// Что не отправляется: удалённые файлы; 404.html и файл верификации Яндекса; служебное (scripts/, seo-audit/,
// seo-nov/, точечные папки, всё из .deployignore); страницы с <meta name="robots" content="noindex…"> и закрытые
// в robots.txt (Disallow); страницы, у которых изменились только общая шапка (<!--pb:header-->…<!--/pb:header-->),
// форма заявки (<form action="https://functions.yandexcloud.net/…">…</form>) или метки версий ассетов ?v=… —
// содержимое для поисковика не поменялось. Изменения в assets/ сами по себе
// ничего не отправляют.
//
// Ответ 200/202 — успех. Любая ошибка отправки печатается в лог (::warning:: для GitHub Actions), но код выхода 0:
// IndexNow не должен ломать сборку и деплой. Код 1 — только при ошибке аргументов.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const HOST = 'probarium.ru';
const ORIGIN = `https://${HOST}`;
const ENDPOINT = process.env.INDEXNOW_ENDPOINT || 'https://yandex.com/indexnow'; // переопределение — только для локальной проверки
const MAX_URLS = 10000;

const argv = process.argv.slice(2);
const dry = argv.includes('--dry-run');
const allBlog = argv.includes('--all-blog');
const filesIdx = argv.indexOf('--files');
const positional = argv.filter((a, i) => !a.startsWith('--') && (filesIdx < 0 || i < filesIdx));
const filesArg = filesIdx >= 0 ? argv.slice(filesIdx + 1).filter(a => !a.startsWith('--')) : null;

const log = (...a) => console.log('indexnow:', ...a);
const warn = msg => console.log(`::warning title=IndexNow::${msg.replace(/\n/g, ' ')}`);
const usage = msg => { console.error('indexnow: ' + msg + '\nиспользование: node scripts/indexnow.js <before> <after> | --files … | --all-blog  [--dry-run]'); process.exit(1); };

// ---- ключ: единственный файл <32 hex>.txt в корне, содержимое = имя ----
function findKey() {
  const keys = fs.readdirSync(ROOT).filter(f => /^[0-9a-f]{32}\.txt$/.test(f))
    .filter(f => fs.readFileSync(path.join(ROOT, f), 'utf8').trim() === f.slice(0, 32));
  if (keys.length !== 1) return null;
  return keys[0].slice(0, 32);
}

// ---- что считается служебным ----
const deployIgnore = new Set();
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.deployignore'), 'utf8').split('\n')) {
    const s = line.trim();
    if (s && !s.startsWith('#')) deployIgnore.add(s.replace(/\/$/, ''));
  }
} catch (e) { /* нет файла — нечего исключать */ }
const ALWAYS_SKIP_TOP = new Set(['scripts', 'seo-audit', 'seo-nov', 'dist', 'node_modules']);

function robotsDisallow() {
  try {
    const out = []; let star = false;
    for (const raw of fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8').split('\n')) {
      const line = raw.replace(/#.*/, '').trim();
      const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) continue;
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === 'user-agent') star = v === '*';
      else if (k === 'disallow' && star && v) out.push(v);
    }
    return out;
  } catch (e) { return []; }
}
const DISALLOW = robotsDisallow();

// файл репозитория → публичный адрес (или null, если не публикуется / не индексируется)
function fileToUrl(rel, content) {
  rel = rel.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!rel.endsWith('.html')) return null;
  const top = rel.split('/')[0];
  if (top.startsWith('.') || ALWAYS_SKIP_TOP.has(top) || deployIgnore.has(top) || deployIgnore.has(rel)) return null;
  if (rel === '404.html' || /^yandex_[0-9a-f]+\.html$/.test(rel)) return null;
  let p;
  if (rel === 'index.html') p = '/';
  else if (rel.endsWith('/index.html')) p = '/' + rel.slice(0, -'index.html'.length);
  else p = '/' + rel; // отдельные .html-страницы (на сайте сейчас таких нет)
  if (DISALLOW.some(d => p.startsWith(d))) return null;
  if (content !== undefined && /<meta[^>]+name="robots"[^>]+content="[^"]*noindex/i.test(content)) return null;
  return ORIGIN + p;
}

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const gitShow = (rev, file) => { try { return git('show', `${rev}:${file}`); } catch (e) { return null; } };

// содержимое для поисковика: без общей шапки, встроенных стилей и скриптов шаблона (JSON-LD сохраняется), формы заявки и меток ?v= ассетов
const normalize = h => h
  .replace(/<!--pb:header-->[\s\S]*?<!--\/pb:header-->/g, '')
  .replace(/<header\b[\s\S]*?<\/header>/g, '')
  .replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/g, '')   // JS шаблона; JSON-LD остаётся
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, '')
  // форма заявки (поля, подсказки, списки, согласия, шаги под кнопкой) — служебный блок, не содержимое страницы;
  // блок «Что происходит после заявки» (<!--lf:after-->) стоит вне формы и изменением содержимого считается
  .replace(/<form\b[^>]*action="https:\/\/functions\.yandexcloud\.net\/[^"]*"[^>]*>[\s\S]*?<\/form>/g, '<form-lead>')
  .replace(/(\.(?:css|js))\?v=[0-9a-zA-Z]+/g, '$1')
  .replace(/\s+/g, ' ').trim();

function fromCommits(before, after) {
  for (const r of [before, after]) {
    try { git('cat-file', '-e', r + '^{commit}'); } catch (e) { usage('коммит не найден: ' + r); }
  }
  const lines = git('diff', '--name-status', '--no-renames', before, after).trim().split('\n').filter(Boolean);
  const urls = [], skipped = [];
  for (const line of lines) {
    const [st, file] = line.split('\t');
    if (!file.endsWith('.html')) continue;
    if (st === 'D') { skipped.push(`${file} — удалён`); continue; }
    const now = gitShow(after, file);
    const url = fileToUrl(file, now);
    if (!url) { skipped.push(`${file} — служебный, noindex или закрыт в robots.txt`); continue; }
    if (st === 'M') {
      const old = gitShow(before, file);
      if (old !== null && normalize(old) === normalize(now)) { skipped.push(`${file} — изменились только шапка, форма заявки или ?v= ассетов`); continue; }
    }
    urls.push(url);
  }
  const assets = lines.filter(l => /\tassets\//.test(l)).length;
  if (assets) log(`изменено файлов в assets/: ${assets} — сами по себе не отправляются`);
  return { urls, skipped };
}

function fromFiles(list) {
  const urls = [], skipped = [];
  for (let item of list) {
    if (/^https?:\/\//.test(item)) {
      const u = new URL(item);
      if (u.host !== HOST) { skipped.push(`${item} — чужой хост`); continue; }
      let p = u.pathname; if (!p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) p += '/';
      item = p === '/' ? 'index.html' : (p.endsWith('/') ? p.slice(1) + 'index.html' : p.slice(1));
    }
    const abs = path.join(ROOT, item);
    if (!fs.existsSync(abs)) { skipped.push(`${item} — нет такой страницы в репозитории`); continue; }
    const url = fileToUrl(item, fs.readFileSync(abs, 'utf8'));
    if (!url) { skipped.push(`${item} — служебный, noindex или закрыт в robots.txt`); continue; }
    urls.push(url);
  }
  return { urls, skipped };
}

function fromSitemapBlog() {
  const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  const urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).filter(u => /^https:\/\/probarium\.ru\/blog\/[^/]+\/$/.test(u));
  return { urls, skipped: [] };
}

const EXPLAIN = {
  400: 'неверный формат запроса (Bad Request)',
  403: 'ключ не подтверждён: файл ключа не найден по keyLocation или его содержимое не совпадает с key (Forbidden)',
  422: 'адреса не относятся к host или ключ не соответствует схеме (Unprocessable Entity)',
  429: 'слишком много запросов — повторите позже (Too Many Requests)',
};

async function send(key, urls) {
  const body = { host: HOST, key, keyLocation: `${ORIGIN}/${key}.txt`, urlList: urls };
  let res, text = '';
  try {
    res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
    text = await res.text();
  } catch (e) {
    warn(`сеть: ${e.message} — адреса не отправлены`);
    return false;
  }
  if (res.status === 200 || res.status === 202) {
    log(`ответ ${res.status} ${res.status === 202 ? '(Accepted — ключ ещё проверяется)' : '(OK)'}; отправлено адресов: ${urls.length}`);
    if (text.trim()) log('тело ответа:', text.trim().slice(0, 1000));
    return true;
  }
  warn(`ответ ${res.status}${EXPLAIN[res.status] ? ' — ' + EXPLAIN[res.status] : ''}; тело: ${text.trim().slice(0, 1000) || '(пусто)'}`);
  return false;
}

(async () => {
  let set;
  if (allBlog) set = fromSitemapBlog();
  else if (filesArg) { if (!filesArg.length) usage('после --files нужен хотя бы один файл или адрес'); set = fromFiles(filesArg); }
  else if (positional.length === 2) set = fromCommits(positional[0], positional[1]);
  else usage('нужны два коммита, --files или --all-blog');

  const urls = [...new Set(set.urls)];
  for (const s of set.skipped) log('пропущено:', s);
  if (!urls.length) { log('отправлять нечего'); return; }
  log(`адресов: ${urls.length}`);
  urls.forEach(u => console.log('  ' + u));
  if (dry) { log('--dry-run: ничего не отправлено'); return; }

  const key = findKey();
  if (!key) { warn('в корне нет файла ключа <32 hex>.txt (или их несколько) — отправка пропущена'); return; }
  for (let i = 0; i < urls.length; i += MAX_URLS) await send(key, urls.slice(i, i + MAX_URLS));
})().catch(e => { warn('непредвиденная ошибка: ' + e.message); });

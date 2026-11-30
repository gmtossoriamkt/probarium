#!/usr/bin/env node
// Форма заявки «Обсудить проект», версия 2: телефон или email (достаточно одного), три необязательных списка
// (product_type, risk_class, stage), подсказка и шаги под кнопкой. Тексты — formy-teksty-i-plan.md, разделы 1–2,
// срок ответа — «в течение 2 рабочих дней» (CLAUDE.md).
//
// Модуль: fieldsHtml({indent, need, placeholder}) и stepsHtml(indent) — используются scripts/blog-enhance.js (статьи блога).
// CLI:    node scripts/lead-form.js [--dry-run] — обновляет формы на остальных страницах сайта (не blog/*): участок полей
//         от «Имя» до согласий заменяется блоком <!--lf:fields-->…<!--/lf:fields-->, после кнопки — <!--lf:steps-->…
//         Скрытые поля (_subject, source_*), honeypot _gotcha, чекбоксы согласий и кнопка не меняются. На главной и
//         /kontakty/ перед блоком с формой — <!--lf:after-->«Что происходит после заявки»<!--/lf:after-->. Идемпотентно.
// Не трогает: blog/* (их форму собирает blog-enhance.js), /biblioteka/ (своя форма вопроса), /klassifikator-mi/
// (своя форма внутри мастера), /lk/ и /data-room/ (формы входа).

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const PRODUCT_TYPES = ['Медицинское изделие (оборудование, расходные материалы)', 'Программное обеспечение, в том числе с ИИ',
  'Диагностика in vitro (ИВД)', 'Имплантируемое изделие', 'Другое', 'Не знаю'];
const RISK_CLASSES = ['1', '2а', '2б', '3', 'Не знаю'];
const STAGES = ['Идея или концепт', 'Есть образец или прототип', 'Идут технические испытания', 'Готовим досье на регистрацию',
  'Получили замечания экспертизы', 'Другое'];
const MESSAGE_HINT = 'Например: нужна ли клиническая оценка, нужны ли испытания с участием человека, что отвечать на замечания экспертизы.';
const CONTACT_HINT = 'Достаточно одного из двух: телефон или email';
const SUBTITLE = 'Чем точнее данные, тем конкретнее будет первый разговор. Не знаете ответа: выберите «Не знаю», разберёмся вместе.';
const STEPS = ['Менеджер свяжется с вами в течение 2 рабочих дней.', 'Разберём изделие и предложим подходящую форму испытаний.',
  'После уточнения исходных данных пришлём расчёт сроков и стоимости.'];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const select = (I, id, P, label, first, items) =>
  `${I}<label class="visually-hidden" for="${P}${id}">${label}</label>\n${I}<select id="${P}${id}" name="${id}">\n${I}  <option value="">${first}</option>\n` +
  items.map(v => `${I}  <option>${esc(v)}</option>`).join('\n') + `\n${I}</select>`;

function fieldsHtml({ indent = '          ', need = '', placeholder = MESSAGE_HINT, prefix = '' } = {}) {
  const I = indent, P = prefix;
  return [
    `${I}<!--lf:fields-->`,
    `${I}<label class="visually-hidden" for="${P}name">Имя</label>`,
    `${I}<input id="${P}name" name="name" type="text" placeholder="Как к вам обращаться" autocomplete="name" required>`,
    `${I}<label class="visually-hidden" for="${P}company">Компания</label>`,
    `${I}<input id="${P}company" name="company" type="text" placeholder="Компания или ИП" autocomplete="organization">`,
    `${I}<label class="visually-hidden" for="${P}phone">Телефон</label>`,
    `${I}<input id="${P}phone" name="phone" type="tel" placeholder="Телефон" autocomplete="tel" aria-describedby="${P}lf-contact-hint">`,
    `${I}<label class="visually-hidden" for="${P}email">Рабочая почта</label>`,
    `${I}<input id="${P}email" name="email" type="email" placeholder="Рабочая почта" autocomplete="email" aria-describedby="${P}lf-contact-hint">`,
    `${I}<p class="lf-hint" id="${P}lf-contact-hint">${CONTACT_HINT}</p>`,
    need ? need.split('\n').map(l => I + l.trim().replace(/^(<option>)/, '  $1')).join('\n') : null,
    `${I}<p class="lf-hint">${SUBTITLE}</p>`,
    select(I, 'product_type', P, 'Что за изделие', 'Что за изделие (необязательно)', PRODUCT_TYPES),
    select(I, 'risk_class', P, 'Класс потенциального риска', 'Класс потенциального риска (необязательно)', RISK_CLASSES),
    select(I, 'stage', P, 'На каком вы этапе', 'На каком вы этапе (необязательно)', STAGES),
    `${I}<label class="visually-hidden" for="${P}message">Что нужно сделать или с чем столкнулись</label>`,
    `${I}<textarea id="${P}message" name="message" rows="3" placeholder="${esc(placeholder)}"></textarea>`,
    `${I}<!--/lf:fields-->`,
  ].filter(x => x !== null).join('\n');
}

function stepsHtml(indent = '          ') {
  return `${indent}<!--lf:steps--><ol class="lf-steps">` + STEPS.map(s => `<li>${s}</li>`).join('') + `</ol><!--/lf:steps-->`;
}

// заменить поля и шаги внутри одной формы (строка <form …>…</form>)
function upgradeForm(form) {
  let f = form;
  const nm = f.match(/\n([ \t]*)<label class="visually-hidden" for="([a-z]+-)?name">/) || f.match(/\n([ \t]*)<!--lf:fields-->/) || [, '          ', ''];
  const I = nm[1];
  const prefix = (f.match(/<input id="([a-z]+-)?name" name="name"/) || [, ''])[1] || '';
  // поля
  const start = f.includes('<!--lf:fields-->') ? f.indexOf('<!--lf:fields-->') : f.indexOf(`<label class="visually-hidden" for="${prefix}name">`);
  const endMarker = f.indexOf('<!--/lf:fields-->');
  const end = endMarker >= 0 ? endMarker + '<!--/lf:fields-->'.length : f.indexOf('<label class="consent">');
  if (start < 0 || end < 0 || end < start) throw new Error('не найден участок полей формы');
  const old = f.slice(start, end);
  const needM = old.match(/<label class="visually-hidden" for="need">[\s\S]*?<\/select>/);
  // тематическая подсказка в комментарии сохраняется; общая «Кратко о задаче» заменяется подсказкой из файла
  const ph = (old.match(/<textarea[^>]*placeholder="([^"]*)"/) || [, ''])[1];
  const placeholder = ph && !/^Кратко о задаче$/.test(ph) ? ph.replace(/&quot;/g, '"').replace(/&amp;/g, '&') : MESSAGE_HINT;
  const lineStart = f.lastIndexOf('\n', start) + 1;
  const tail = f.slice(end).replace(/^[ \t]*\n?/, '');
  f = f.slice(0, lineStart) + fieldsHtml({ indent: I, need: needM ? needM[0] : '', placeholder, prefix }) + '\n' + I + tail.replace(/^[ \t]*/, '');
  // шаги после кнопки
  f = f.replace(/\n[ \t]*<!--lf:steps-->[\s\S]*?<!--\/lf:steps-->/, '');
  f = f.replace(/(<button type="submit"[^>]*>[\s\S]*?<\/button>)/, `$1\n${stepsHtml(I)}`);
  return f;
}

// Блок «Что происходит после заявки» (formy-teksty-i-plan.md, раздел 2) — перед блоком с формой на главной и /kontakty/
const AFTER_PAGES = ['index.html', 'kontakty/index.html'];
const AFTER_HTML = `<!--lf:after-->
  <section aria-labelledby="after-lead-h2">
    <div class="container">
      <div class="section-head"><h2 id="after-lead-h2">Что происходит после заявки</h2></div>
      <ol class="lf-after-steps">
        <li><h3>Первый разговор</h3><p>Менеджер свяжется с вами в течение 2 рабочих дней и уточнит, что за изделие, на каком оно этапе и какой результат нужен.</p></li>
        <li><h3>Разбор и предложение</h3><p>Определим подходящую форму испытаний и порядок работ. Если есть замечания экспертизы, посмотрим, что закрывается правкой документов, а что нужно подтверждать данными.</p></li>
        <li><h3>Расчёт</h3><p>После уточнения исходных данных пришлём ориентировочные сроки и стоимость.</p></li>
      </ol>
      <p class="lf-after-prep"><strong>Что подготовить</strong> (необязательно, но ускорит разговор): назначение изделия и способ применения, класс риска, если известен, документы, которые уже есть (техническая документация, отчёты, замечания экспертизы).</p>
    </div>
  </section>
  <!--/lf:after-->`;
function withAfterBlock(h) {
  h = h.replace(/[ \t]*<!--lf:after-->[\s\S]*?<!--\/lf:after-->\n*/, '');
  if (!/<section id="final-cta">/.test(h)) throw new Error('нет <section id="final-cta">');
  return h.replace(/([ \t]*)<section id="final-cta">/, (m, sp) => `${sp}${AFTER_HTML}\n\n${sp}<section id="final-cta">`);
}

module.exports = { fieldsHtml, stepsHtml, upgradeForm, withAfterBlock, STEPS, CONTACT_HINT };

if (require.main === module) {
  const dry = process.argv.includes('--dry-run');
  const SKIP = new Set(['blog', 'biblioteka', 'klassifikator-mi', 'lk', 'data-room', 'scripts', 'seo-audit', 'seo-nov', 'dist', 'node_modules']);
  const files = [];
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (!rel && SKIP.has(e.name)) continue; walk(path.join(dir, e.name), r); }
      else if (e.name === 'index.html') files.push(r);
    }
  })(ROOT, '');
  let changed = 0;
  for (const rel of files.sort()) {
    const p = path.join(ROOT, rel);
    const h = fs.readFileSync(p, 'utf8');
    const re = /<form\b[^>]*action="https:\/\/functions\.yandexcloud\.net\/[^"]*"[^>]*>[\s\S]*?<\/form>/g;
    if (!re.test(h)) continue;
    let out = h.replace(re, m => upgradeForm(m));
    if (AFTER_PAGES.includes(rel)) out = withAfterBlock(out);
    if (out !== h) { changed++; console.log((dry ? '[dry-run] ' : '') + 'обновлено: ' + rel); if (!dry) fs.writeFileSync(p, out); }
    else console.log('без изменений: ' + rel);
  }
  console.log(`lead-form: изменено страниц: ${changed}`);
}

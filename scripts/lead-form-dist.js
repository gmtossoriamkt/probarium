// Keep the form's labels visible after input and make the article's initial
// service choice neutral. Work only inside the existing generated field block;
// special-purpose forms, hidden fields, consent and CAPTCHA are untouched.
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const LABELS = {
  name: 'Имя', company: 'Компания (необязательно)', phone: 'Телефон',
  email: 'Рабочая почта', need: 'Направление', product_type: 'Тип изделия',
  risk_class: 'Класс потенциального риска', stage: 'Этап проекта',
  message: 'Ваша задача (необязательно)'
};
function improve(block) {
  let count = 0;
  const out = block.replace(/<label class="visually-hidden" for="([^"]+)">[^<]*<\/label>(\s*<(?:input|select|textarea)\b[^>]*\bname="([^"]+)"[^>]*>)/g,
    (tag, id, control, name) => {
      if (!Object.hasOwn(LABELS, name)) return tag;
      assert.ok(control.includes('id="' + id + '"'), 'Unassociated lead field: ' + id);
      count++;
      return '<label class="lf-label" for="' + id + '">' + LABELS[name] + '</label>' + control;
    });
  assert.ok(count >= 8, 'Incomplete standard lead form');
  return out.replace(/(<select\b[^>]*\bname="need"[^>]*>)([\s\S]*?)(<\/select>)/g,
    (whole, open, options, close) => {
      if (/<option\b[^>]*\bselected\b/.test(options)) return whole;
      const neutral = '<option>Не знаю, нужна консультация</option>';
      assert.ok(options.includes(neutral), 'Missing neutral article service option');
      return open + options.replace(neutral, '<option selected>Не знаю, нужна консультация</option>') + close;
    });
}
module.exports = function(root) {
  let forms = 0;
  (function walk(dir) {
    for (const ent of fs.readdirSync(dir, {withFileTypes:true})) {
      const file = path.join(dir, ent.name);
      if (ent.isDirectory()) { walk(file); continue; }
      if (!ent.name.endsWith('.html')) continue;
      const before = fs.readFileSync(file, 'utf8');
      const after = before.replace(/<!--lf:fields-->[\s\S]*?<!--\/lf:fields-->/g, block => {
        forms++;
        return improve(block);
      });
      if (after !== before) fs.writeFileSync(file, after);
    }
  })(root);
  assert.ok(forms > 0, 'No standard lead forms');
  console.log('lead-form-dist: ' + forms + ' standard forms');
};

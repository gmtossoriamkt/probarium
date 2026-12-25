/* Единая отправка заявок со всех форм сайта на функцию Яндекс Облака (JSON).
 *
 *  • Форма отправляется без перезагрузки; успех показывается только если сервер ответил {"ok":true}.
 *  • На коды ошибок (no_consent_pd, no_consent_offer, no_contact, bad_email, bad_phone, rate_limited…)
 *    пользователь видит понятное сообщение; кнопка на время отправки блокируется.
 *  • Неотправленная из-за сети или ответа сервера 5xx заявка сохраняется в браузере и досылается при следующем заходе.
 *    Ошибки проверки (4xx) в очередь не попадают.
 *
 *  • Перед отправкой — проверка в браузере: имя, телефон или email (достаточно одного), формат email и телефона,
 *    оба согласия; новые поля формы v2 (product_type, risk_class, stage, need) уходят в функцию как есть.
 *  • После успеха — цель Метрики lead_submit, если счётчик загружен (после согласия на cookie); без счётчика ошибок нет.
 *
 *  window.ProbariumLeads.submit(fields) — программная отправка (используется классификатором МИ).
 */
(function(){
  // Configure with the public site key only, after the server-side verifier is deployed.
  var CAPTCHA_SITEKEY = 'ysc1_rAzqR4cTnaGJ8DQRrbMtXnDZbRwWkQJbGZAVrBh0ba59ad9b';
  var captchaLoad, captchaBusy = false;
  function loadCaptcha(){
    if(window.smartCaptcha) return Promise.resolve(window.smartCaptcha);
    if(captchaLoad) return captchaLoad;
    captchaLoad = new Promise(function(resolve, reject){
      var script = document.createElement('script');
      var callback = '__probariumSmartCaptchaLoaded', timer;
      function cleanup(){ clearTimeout(timer); delete window[callback]; }
      function fail(){ cleanup(); script.remove(); reject(new Error('captcha_load')); }
      window[callback] = function(){
        if(!window.smartCaptcha){ fail(); return; }
        cleanup(); resolve(window.smartCaptcha);
      };
      timer = setTimeout(fail, 15000);
      script.onerror = fail;
      script.src = 'https://smartcaptcha.cloud.yandex.ru/captcha.js?render=onload&onload=' + callback;
      script.async = true;
      document.head.appendChild(script);
    }).catch(function(err){ captchaLoad = null; throw err; });
    return captchaLoad;
  }
  function captchaPayload(fields){
    if(!CAPTCHA_SITEKEY) return Promise.resolve(fields);
    if(captchaBusy) return Promise.reject(new Error('captcha_busy'));
    captchaBusy = true;
    return loadCaptcha().then(function(api){
      return new Promise(function(resolve, reject){
        var node = document.createElement('div'), id, finished = false, grace;
        var timer = setTimeout(fail, 120000);
        function finish(token){
          if(finished) return;
          finished = true;
          clearTimeout(timer); clearTimeout(grace);
          if(id !== undefined){ try{ api.destroy(id); }catch(e){} }
          node.remove();
          if(typeof token === 'string' && token){
            var payload = Object.assign({}, fields); payload['smart-token'] = token; resolve(payload);
          } else reject(new Error('captcha_verification'));
        }
        function fail(){ finish(); }
        document.body.appendChild(node);
        try {
          id = api.render(node, {sitekey: CAPTCHA_SITEKEY, invisible: true, callback: finish, hl: 'ru'});
          api.subscribe(id, 'network-error', fail);
          api.subscribe(id, 'javascript-error', fail);
          api.subscribe(id, 'token-expired', fail);
          api.subscribe(id, 'challenge-hidden', function(){
            if(!finished) grace = setTimeout(fail, 750);
          });
          api.execute(id);
        } catch(e) { fail(); }
      });
    }).then(function(payload){ captchaBusy = false; return payload; }, function(err){
      captchaBusy = false; throw err;
    });
  }
  var CAPTCHA_ERROR = 'Не удалось завершить проверку. Введённые данные остались в форме. Проверьте соединение и попробуйте отправить ещё раз.';
  var CAPTCHA_SEND_ERROR = 'Подтверждение отправки не получено. Введённые данные остались в форме. Попробуйте отправить ещё раз и пройдите проверку заново.';
  window.ProbariumCaptcha = {prepare: captchaPayload, configured: !!CAPTCHA_SITEKEY, error: CAPTCHA_ERROR};
  var ENDPOINT = 'https://functions.yandexcloud.net/d4e389n57q1ils09t0f3';
  var COUNTER = 113257593;
  var QKEY = 'probarium_lead_queue_v1';
  var MAIL = 'info@probarium.ru';
  var PHONE_HREF = 'tel:+79853169104', PHONE_TEXT = '+7 985 316-91-04';
  var GENERIC = 'Не удалось отправить заявку. Проверьте соединение и попробуйте ещё раз или напишите на ' + MAIL + '.';
  var RETRY_SAVED = 'Не получили подтверждение отправки. Копия сохранена в этом браузере. Можно повторить отправку сейчас. Если не повторите, сайт попытается отправить её при следующем посещении.';
  var RETRY_NOT_SAVED = 'Не получили подтверждение отправки. Копию для автоматического повтора сохранить не удалось. Проверьте соединение и попробуйте ещё раз или напишите на ' + MAIL + '.';
  var NO_CONTACT = 'Укажите телефон или email, чтобы мы могли с вами связаться.';
  var NO_CONSENT = 'Отметьте согласия, без них мы не можем принять заявку.';
  var MESSAGES = {
    no_consent_pd: NO_CONSENT,
    no_consent_offer: NO_CONSENT,
    no_contact: NO_CONTACT,
    bad_email: 'Проверьте адрес email',
    bad_phone: 'Проверьте номер телефона',
    captcha_required: CAPTCHA_ERROR,
    captcha_failed: CAPTCHA_ERROR,
    captcha_invalid: CAPTCHA_ERROR,
    captcha_unavailable: CAPTCHA_ERROR,
    rate_limited: 'Слишком много попыток, попробуйте позже или напишите на ' + MAIL
  };

  /* Аналитика разрешена только после согласия на cookie, включая повторную отправку. */
  function goal(name, params){
    try {
      if(localStorage.getItem('cookieConsent') !== 'accepted' ||
        window['disableYaCounter' + COUNTER] || typeof window.ym !== 'function') return;
      window.ym(COUNTER, 'reachGoal', name, params || {});
    } catch(e){}
  }
  function leadGoal(){ goal('lead_submit'); }
  window.ProbariumLeadGoals = {confirmed: leadGoal};
  if(document.currentScript && document.currentScript.hasAttribute('data-captcha-only')) return;
  var article = (location.pathname.match(/\/blog\/([^\/]+)\//) || [])[1] || '';

  function on(v){ return v === true || v === 'on' || v === 'yes' || v === 'true' || v === '1'; }

  // Источник — только адрес страницы: параметры запроса и якоря не нужны для разбора заявки.
  function pageAddress(value){
    var plain = typeof value === 'string' ? value.split(/[?#]/, 1)[0] : '';
    return plain || location.origin + location.pathname;
  }

  /* Приводим поля к контракту функции: согласия — 'on' только если отмечены, адрес страницы — page */
  function normalize(fields){
    var o = {};
    Object.keys(fields).forEach(function(k){ if(fields[k] !== undefined && fields[k] !== null) o[k] = fields[k]; });
    ['consent_pd', 'consent_offer'].forEach(function(k){ if(on(o[k])) o[k] = 'on'; else delete o[k]; });
    o.page = pageAddress(o.page);
    delete o.source_url; delete o.source_page;
    return o;
  }

  /* Один запрос. Ответ функции всегда JSON; network=true — запрос не дошёл (сеть, блокировщик) */
  function post(fields){
    return captchaPayload(fields).then(send, function(){
      return {ok: false, status: 0, error: 'captcha_unavailable', message: CAPTCHA_ERROR};
    });
  }
  function send(fields){
    return fetch(ENDPOINT, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
      body: JSON.stringify(fields)
    }).then(function(r){
      return r.json().catch(function(){ return {}; }).then(function(j){
        var ok = r.ok && j.ok === true;
        var code = ok ? '' : (j.error || 'http_' + r.status);
        return {ok: ok, status: r.status, error: code, message: ok ? '' : (MESSAGES[code] || GENERIC)};
      });
    }, function(){
      return {ok: false, network: true, status: 0, error: 'network', message: GENERIC};
    });
  }
  function retriable(r){ return r.network === true || r.status >= 500; }

  /* Очередь неотправленных заявок */
  function queueGet(){
    try{
      var q = JSON.parse(localStorage.getItem(QKEY) || '[]');
      q.forEach(function(item){
        if(item && item.f && typeof item.f.page === 'string') item.f.page = pageAddress(item.f.page);
      });
      return q;
    }catch(e){ return []; }
  }
  function queueSet(q){ try{ localStorage.setItem(QKEY, JSON.stringify(q)); return true; }catch(e){ return false; } }
  // Повтор той же формы не должен оставлять ранее сохранённую копию.
  function queueWithout(fields){
    var q = queueGet(), keys = Object.keys(fields).sort();
    var remaining = q.filter(function(item){
      return !item.f || Object.keys(item.f).length !== keys.length || keys.some(function(k){
        return !Object.prototype.hasOwnProperty.call(item.f, k) ||
          JSON.stringify(item.f[k]) !== JSON.stringify(fields[k]);
      });
    });
    return {remaining: remaining, changed: remaining.length !== q.length};
  }
  function queuePush(fields){
    var q = queueWithout(fields).remaining;
    q.push({t: Date.now(), f: fields}); return queueSet(q.slice(-5));
  }
  function clearQueuedCopy(fields){
    var q = queueWithout(fields);
    if(q.changed) queueSet(q.remaining);
  }
  function queueFlush(){
    // Invisible CAPTCHA may only be initiated by the visitor, never on page load.
    if(CAPTCHA_SITEKEY) return;
    var q = queueGet().filter(function(x){ return Date.now() - x.t < 7 * 864e5; });
    if(!q.length){ queueSet([]); return; }
    var next = q.shift();
    var f = Object.assign({}, next.f); f._subject = '[ПОВТОРНАЯ ОТПРАВКА] ' + (f._subject || 'Заявка с сайта Probarium');
    post(f).then(function(r){
      queueSet(r.ok || !retriable(r) ? q : [next].concat(q));   // 4xx не повторяем
      if(r.ok){ goal('lead_resent'); leadGoal(); if(q.length) queueFlush(); }
    });
  }

  function formFields(form){
    var o = {};
    new FormData(form).forEach(function(v, k){ if(typeof v === 'string') o[k] = v; });
    return normalize(o);
  }

  /* Проверка в браузере. Возвращает {text, field} или null */
  var PHONE_RE = /^[+()\d\s\-.]{6,25}$/;
  function digits(v){ return (v.match(/\d/g) || []).length; }
  function validate(form){
    var f = function(n){ return form.querySelector('[name="' + n + '"]'); };
    var val = function(el){ return el ? String(el.value || '').trim() : ''; };
    var name = f('name'), phone = f('phone'), email = f('email');
    if(name && name.required && !val(name)) return {text: 'Укажите, как к вам обращаться.', field: name};
    if((phone || email) && !val(phone) && !val(email)) return {text: NO_CONTACT, field: phone || email};
    if(val(phone) && (!PHONE_RE.test(val(phone)) || digits(val(phone)) < 10)) return {text: MESSAGES.bad_phone, field: phone};
    if(val(email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val(email))) return {text: MESSAGES.bad_email, field: email};
    var pd = f('consent_pd'), off = f('consent_offer');
    if((pd && !pd.checked) || (off && !off.checked)) return {text: NO_CONSENT, field: (pd && !pd.checked) ? pd : off};
    return null;
  }
  function markInvalid(form, el){
    [].forEach.call(form.querySelectorAll('[aria-invalid="true"]'), function(x){ x.removeAttribute('aria-invalid'); });
    if(!el) return;
    el.setAttribute('aria-invalid', 'true');
    if(el.name === 'phone' || el.name === 'email'){ ['phone', 'email'].forEach(function(n){ var x = form.querySelector('[name="' + n + '"]'); if(x && !String(x.value).trim()) x.setAttribute('aria-invalid', 'true'); }); }
    try{ el.focus(); }catch(e){}
  }

  function showError(form, text){
    var el = form.querySelector('.form-error');
    if(!el){
      el = document.createElement('p'); el.className = 'form-error'; el.setAttribute('role', 'alert');
      el.style.cssText = 'color:#B3261E;font-size:14px;margin:0;line-height:1.4;';
      var btn = form.querySelector('button[type="submit"]');
      (btn && btn.parentNode ? btn.parentNode : form).insertBefore(el, btn || null);
    }
    el.textContent = text;
  }

  // Необязательные сведения доступны по запросу. Без JavaScript поля остаются видимыми.
  function simplifyFields(form){
    var pairs = ['product_type', 'risk_class', 'stage'].map(function(name){
      var select = form.querySelector('select[name="' + name + '"]');
      var label = select && select.id ? form.querySelector('label[for="' + select.id + '"]') : null;
      return {select: select, label: label};
    });
    if(pairs.some(function(p){ return !p.select || !p.label || p.select.required ||
      p.select.parentNode !== form || p.label.parentNode !== form; })) return;
    var details = document.createElement('details');
    details.className = 'lead-details';
    details.style.cssText = 'margin:8px 0 14px;line-height:1.5;';
    var summary = document.createElement('summary');
    summary.textContent = 'Добавить сведения об изделии (необязательно)';
    summary.style.cssText = 'cursor:pointer;font-weight:600;color:inherit;';
    details.appendChild(summary);
    details.open = pairs.some(function(p){ return !!p.select.value; });
    form.insertBefore(details, pairs[0].label);
    pairs.forEach(function(p){ details.appendChild(p.label); details.appendChild(p.select); });
  }

  function bind(form){
    if(form.dataset.leadsBound) return;
    form.dataset.leadsBound = '1';
    simplifyFields(form);
    var started = false;
    form.addEventListener('focusin', function(e){
      if(!started && e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)){
        started = true; goal('lead_form_start', {page: location.pathname});
      }
    });
    if(window.fetch && window.FormData && window.Promise) form.setAttribute('novalidate', '');   // свои сообщения вместо подсказок браузера
    form.addEventListener('input', function(e){ if(e.target && e.target.getAttribute('aria-invalid')) markInvalid(form, null); });
    form.addEventListener('submit', function(e){
      if(!window.fetch || !window.FormData || !window.Promise) return;   // совсем старый браузер — обычная отправка
      e.preventDefault();
      if(form.dataset.sending === '1') return;
      var bad = validate(form);
      if(bad){ goal('lead_validation_error', {page: location.pathname, field: bad.field ? bad.field.name : 'unknown'}); showError(form, bad.text); markInvalid(form, bad.field); return; }
      markInvalid(form, null);
      form.dataset.sending = '1';
      var btn = form.querySelector('button[type="submit"]');
      var label = btn ? btn.textContent : '';
      if(btn){ btn.disabled = true; btn.textContent = 'Отправляем…'; }
      var err = form.querySelector('.form-error'); if(err) err.textContent = '';
      var fields = formFields(form);
      post(fields).then(function(r){
        if(r.ok){
          clearQueuedCopy(fields);
          goal(article ? 'article_form_submit' : 'form_submit', {page: location.pathname});
          leadGoal();
          var ok = document.createElement('div');
          ok.className = 'form-thanks'; ok.setAttribute('role', 'status'); ok.tabIndex = -1;
          ok.style.cssText = 'background:#fff;border-radius:16px;padding:28px;font-weight:600;color:#0F2A4D;font-size:18px;line-height:1.4;';
          ok.appendChild(document.createTextNode('Спасибо, заявка отправлена. Ответим в течение 2 рабочих дней. Если вопрос срочный, позвоните: '));
          var tel = document.createElement('a'); tel.href = PHONE_HREF; tel.textContent = PHONE_TEXT; tel.setAttribute('data-ym-goal', 'phone_click');
          tel.style.cssText = 'color:inherit;text-decoration:underline;white-space:nowrap;';
          ok.appendChild(tel); ok.appendChild(document.createTextNode('.'));
          form.replaceWith(ok);
          try{ ok.focus(); }catch(e){}
          return;
        }
        var message = r.message;
        if(retriable(r)) message = CAPTCHA_SITEKEY ? CAPTCHA_SEND_ERROR : (queuePush(fields) ? RETRY_SAVED : RETRY_NOT_SAVED);
        goal('form_error', {page: location.pathname, code: r.error});
        showError(form, message);
        form.dataset.sending = '0';
        if(btn){ btn.disabled = false; btn.textContent = label; }
      });
    });
  }

  window.ProbariumLeads = {
    /* Программная отправка: возвращает Promise<{ok:boolean, message:string}> */
    submit: function(fields){
      fields = normalize(fields || {});
      return post(fields).then(function(r){
        if(!r.ok && retriable(r) && !CAPTCHA_SITEKEY) queuePush(fields);
        goal(r.ok ? 'form_submit' : 'form_error', {page: location.pathname});
        if(r.ok){ clearQueuedCopy(fields); leadGoal(); }
        return {ok: r.ok, message: CAPTCHA_SITEKEY && retriable(r) ? CAPTCHA_SEND_ERROR : r.message, known: !!MESSAGES[r.error] || !!CAPTCHA_SITEKEY && retriable(r), contacts: 'Напишите на ' + MAIL + ' или позвоните ' + PHONE_TEXT + '.'};
      });
    }
  };

  // Передаём только выбранную услугу из каталога. Сообщение остаётся редактируемым.
  function prefillService(){
    if(location.pathname !== '/kontakty/') return;
    var services = {
  "clinical-data": "Анализ клинических данных",
  "human-studies": "Испытания с участием человека",
  "ivd": "Клинико-лабораторные испытания ИВД",
  "toxicology": "Токсикология медизделий",
  "emc": "Испытания ЭМС",
  "software": "Валидация ПО медизделий",
  "registration": "Аудит регистрационного досье",
  "documentation": "Разработка протокола и досье",
  "ethics": "Сопровождение этического комитета",
  "selection": "Подбор услуги"
};
    var key = new URLSearchParams(location.search).get('service');
    if(!Object.prototype.hasOwnProperty.call(services, key)) return;
    var message = document.querySelector('form[action*="functions.yandexcloud.net"] [name="message"]');
    if(message && !message.value.trim()) message.value = 'Интересует услуга: ' + services[key] + '\n';
  }

  function init(){
    prefillService();
    [].forEach.call(document.querySelectorAll('form[action*="functions.yandexcloud.net"]'), bind);
    queueFlush();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

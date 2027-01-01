/*
  Раздел "Библиотека" — med-local.ru
  Логика: загрузка данных, фильтр по категориям, поиск, модальное окно документа.

  ВАЖНО ДЛЯ РАЗРАБОТЧИКА:
  - DATA_URL ниже указывает на статический JSON. На проде замените на реальный
    эндпоинт вашей CMS/API, который отдаёт тот же формат (categories + documents).
  - Документ открывается в модальном окне, адрес страницы при этом не меняется:
    отдельных страниц документов (/biblioteka/{cat}/{doc}/) на сайте нет.
    Поле pageUrl в данных используется только как идентификатор документа
    (на него ссылается поле noteLink), ссылкой оно не является.
*/

const DATA_URL = "biblioteka-data.json?v=1";

let state = {
  documents: [],
  categories: [],
  activeCategory: "all",
  query: "",
  ready: false
};

async function init() {
  // Consultation handling must not depend on a successful library data fetch.
  bindGlobalEvents();
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error("Library data unavailable");
    const data = await res.json();
    if (!Array.isArray(data.documents) || !Array.isArray(data.categories)) throw new Error("Invalid library data");
    state.documents = data.documents;
    state.categories = data.categories;
    state.ready = true;
    renderChips();
    renderList();
  } catch (_) {
    document.getElementById("libCount").textContent = "";
    document.getElementById("libLoadError").hidden = false;
  }
}

// Match common ways of writing document numbers and familiar standards names.
// Search locally: no additional requests, tracking or query parameters.
function searchTerms(value) {
  const normalized = String(value || "").replace(/№/g, " ").normalize("NFKC").toLowerCase().replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/(^|\s)n(?=\s*\d)/g, "$1")
    .replace(/(\d)\s+(н|n)(?=\s|$)/gu, "$1н")
    .replace(/(\d)n(?=\s|$)/g, "$1н")
    .replace(/(^|\s)iso(?=\s|$)/g, "$1исо")
    .replace(/(^|\s)iec(?=\s|$)/g, "$1мэк")
    .trim();
  return normalized ? normalized.split(/\s+/) : [];
}
function matchesSearch(doc, terms) {
  const words = searchTerms([doc.title, doc.docType, doc.year].filter(Boolean).join(" "));
  // Numeric identifiers must match whole tokens, not substrings of years or other document numbers.
  return terms.every(term => /^\d+[\p{L}\d]*$/u.test(term)
    ? words.includes(term) : words.some(word => word.includes(term)));
}

function renderChips() {
  const chips = document.getElementById("libChips");
  const all = { name: "Все документы", slug: "all", count: state.documents.length };
  const items = [all, ...state.categories];
  chips.innerHTML = items.map(c => `
    <button class="lib-chip${state.activeCategory === c.slug ? " active" : ""}"
            data-slug="${c.slug}" role="tab" aria-selected="${state.activeCategory === c.slug}">
      ${escapeHtml(c.name)} (${c.count})
    </button>
  `).join("");
  chips.querySelectorAll(".lib-chip").forEach(btn => {
    btn.addEventListener("click", () => {
      state.activeCategory = btn.dataset.slug;
      renderChips();
      renderList();
    });
  });
}

function renderList() {
  const list = document.getElementById("libList");
  const empty = document.getElementById("libEmpty");
  const countEl = document.getElementById("libCount");

  if (!state.ready) return;
  const q = searchTerms(state.query);
  const filtered = state.documents.filter(d => {
    const matchesCategory = state.activeCategory === "all" || d.categorySlug === state.activeCategory;
    const matchesQuery = matchesSearch(d, q);
    return matchesCategory && matchesQuery;
  });

  countEl.textContent = `Найдено документов: ${filtered.length}`;

  if (filtered.length === 0) {
    list.innerHTML = "";
    empty.hidden = false;
    return;
  }
  empty.hidden = true;

  list.innerHTML = filtered.map((d, i) => `
    <div class="lib-item">
      <span class="lib-item-icon" aria-hidden="true">&#128196;</span>
      <div class="lib-item-body">
        <p class="lib-item-title">${escapeHtml(d.title)}</p>
        <p class="lib-item-meta">${escapeHtml(d.category)}${d.year ? " · " + d.year : ""}</p>
        ${d.note ? `<p class="lib-item-note">${escapeHtml(d.note)}${d.noteLink ? ` <a href="#" class="lib-note-link" data-doc="${escapeHtml(d.noteLink)}">${escapeHtml(d.noteLinkText || "Открыть документ")}</a>` : ""}</p>` : ""}
      </div>
      <button class="lib-item-btn" data-index="${state.documents.indexOf(d)}">
        &#8595; Скачать
      </button>
    </div>
  `).join("");

  list.querySelectorAll(".lib-item-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const doc = state.documents[parseInt(btn.dataset.index, 10)];
      openModal(doc);
    });
  });

  list.querySelectorAll(".lib-note-link").forEach(a => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const doc = state.documents.find(x => x.pageUrl === a.dataset.doc);
      if (doc) openModal(doc);
    });
  });
}

function openModal(doc) {
  document.getElementById("libModalBadge").textContent = `${doc.docType} · ${doc.year || ""}`;
  document.getElementById("libModalTitle").textContent = doc.title;
  document.getElementById("libModalMeta").textContent = doc.category;
  const noteEl = document.getElementById("libModalNote");
  noteEl.textContent = doc.note || "";
  if (doc.noteLink) {
    const a = document.createElement("a");
    a.href = "#";
    a.textContent = " " + (doc.noteLinkText || "Открыть документ");
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const target = state.documents.find(x => x.pageUrl === doc.noteLink);
      if (target) openModal(target);
    });
    noteEl.appendChild(a);
  }
  noteEl.hidden = !doc.note;
  document.getElementById("libModalDownload").href = doc.fileUrl;
  document.getElementById("libModalOverlay").hidden = false;
  document.body.style.overflow = "hidden";
}

function closeModal() {
  document.getElementById("libModalOverlay").hidden = true;
  document.body.style.overflow = "";
}

function bindGlobalEvents() {
  const search = document.getElementById("libSearch");
  const clear = document.getElementById("libSearchClear");
  function updateSearch() {
    state.query = search.value;
    clear.disabled = !search.value;
    renderList();
  }
  search.addEventListener("input", updateSearch);
  clear.addEventListener("click", () => {
    search.value = "";
    updateSearch();
    search.focus();
  });

  document.getElementById("libModalClose").addEventListener("click", () => closeModal());
  document.getElementById("libModalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "libModalOverlay") closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.getElementById("libModalOverlay").hidden) closeModal();
  });
  const askLink = document.getElementById("libModalAsk");
  if (askLink) {
    askLink.addEventListener("click", (e) => {
      e.preventDefault();
      closeModal();
      setTimeout(() => {
        const target = document.getElementById("libAsk");
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    });
  }

  const LIB_ERRORS = {
    no_consent_pd: "Нужно согласие на обработку персональных данных",
    no_consent_offer: "Нужно принять условия оферты",
    no_contact: "Укажите email или телефон",
    bad_email: "Проверьте адрес email",
    bad_phone: "Проверьте номер телефона",
    captcha_required: "Не удалось завершить проверку. Введённые данные остались в форме. Попробуйте отправить ещё раз.",
    captcha_failed: "Не удалось завершить проверку. Введённые данные остались в форме. Попробуйте отправить ещё раз.",
    captcha_invalid: "Не удалось завершить проверку. Введённые данные остались в форме. Попробуйте отправить ещё раз.",
    captcha_unavailable: "Не удалось завершить проверку. Введённые данные остались в форме. Попробуйте отправить ещё раз.",
    rate_limited: "Слишком много попыток, попробуйте позже или напишите на info@probarium.ru",
    default: "Не удалось отправить заявку. Напишите нам на info@probarium.ru"
  };
  const askForm = document.getElementById("libAskForm");
  if (askForm) {
    askForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = askForm.querySelector(".lib-ask-submit");
      if (submitBtn.disabled) return;
      const successEl = document.getElementById("libAskSuccess");
      const errorEl = document.getElementById("libAskError");
      successEl.hidden = true;
      errorEl.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = "Отправляем...";

      try {
        const data = new FormData(askForm);
        const contact = String(data.get("contact") || "").trim();
        const payload = {
          _subject: "Вопрос из Библиотеки НПА и ГОСТов",
          name: String(data.get("name") || "").trim(),
          message: String(data.get("question") || "").trim(),
          page: location.origin + location.pathname,
          source: String(data.get("source") || ""),
          _gotcha: String(data.get("_gotcha") || "")
        };
        if (contact.indexOf("@") !== -1) payload.email = contact; else payload.phone = contact;
        if (data.get("consent_pd")) payload.consent_pd = "on";
        if (data.get("consent_offer")) payload.consent_offer = "on";
        const prepared = window.ProbariumCaptcha ? await window.ProbariumCaptcha.prepare(payload) : payload;
        const res = await fetch("https://functions.yandexcloud.net/d4e389n57q1ils09t0f3", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify(prepared)
        });
        let body = {};
        try { body = await res.json(); } catch (e) {}
        if (res.ok && body.ok === true) {
          if (window.ProbariumLeadGoals) window.ProbariumLeadGoals.confirmed();
          successEl.hidden = false;
          askForm.reset();
        } else {
          errorEl.textContent = LIB_ERRORS[body.error] || LIB_ERRORS.default;
          errorEl.hidden = false;
        }
      } catch (err) {
        errorEl.textContent = window.ProbariumCaptcha && window.ProbariumCaptcha.configured
          ? LIB_ERRORS.captcha_unavailable : LIB_ERRORS.default;
        errorEl.hidden = false;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Задать вопрос";
      }
    });
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

document.addEventListener("DOMContentLoaded", init);

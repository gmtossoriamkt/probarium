(function () {
  'use strict';
  var list = document.querySelector('[aria-labelledby="latest-h2"] .cases');
  var controls = document.querySelector('.blog-list-controls');
  var search = document.querySelector('.blog-search');
  if (!list || !controls || !search) return;
  var cards = Array.prototype.filter.call(list.children, function (item) {
    return item.classList.contains('case-card');
  });
  if (!cards.length) return;
  var button = controls.querySelector('button');
  var count = controls.querySelector('.blog-list-count');
  var input = search.querySelector('#blog-search-input');
  var clear = search.querySelector('#blog-search-clear');
  var status = search.querySelector('#blog-search-status');
  if (!button || !count || !input || !clear || !status) return;
  list.id = 'blog-article-list';
  var expanded = false;
  function normalize(text) {
    return String(text || '').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  }
  // Search only in the already rendered public cards. No request, URL, storage or tracking.
  var indexed = cards.map(function (card) {
    return normalize(Array.prototype.map.call(card.querySelectorAll('h3,p,.tag'), function (el) {
      return el.textContent;
    }).join(' '));
  });
  function render() {
    var query = normalize(input.value);
    var terms = query ? query.split(' ') : [];
    var matches = 0;
    cards.forEach(function (card, index) {
      if (terms.length) {
        var found = terms.every(function (term) { return indexed[index].indexOf(term) !== -1; });
        card.hidden = !found;
        if (found) {
          matches++;
          card.classList.add('in'); // Show newly matched cards immediately, not after scroll animation.
        }
      } else {
        card.hidden = !expanded && index >= 5;
      }
    });
    clear.disabled = !input.value;
    status.textContent = terms.length ? 'Найдено ' + matches + ' из ' + cards.length +
      (matches ? '' : '. Попробуйте другое слово или очистите поиск.') : '';
    controls.hidden = !!terms.length || cards.length <= 5;
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = expanded ? 'Свернуть список' : 'Показать все статьи';
    count.textContent = 'Показано ' + (expanded ? cards.length : Math.min(5,cards.length)) + ' из ' + cards.length;
  }
  input.addEventListener('input', render);
  input.addEventListener('search', render);
  clear.addEventListener('click', function () {
    input.value = '';
    render();
    input.focus();
  });
  button.addEventListener('click', function () {
    if (normalize(input.value)) return;
    expanded = !expanded;
    render();
    if (expanded) {
      var link = cards[5] && cards[5].querySelector('h3 a');
      if (link) link.focus();
    } else {
      button.focus();
      controls.scrollIntoView({block: 'nearest'});
    }
  });
  render();
  search.hidden = false;
}());

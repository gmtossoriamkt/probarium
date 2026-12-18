(function () {
  'use strict';
  var list = document.querySelector('[aria-labelledby="latest-h2"] .cases');
  var controls = document.querySelector('.blog-list-controls');
  if (!list || !controls) return;
  var cards = Array.prototype.filter.call(list.children, function (item) {
    return item.classList.contains('case-card');
  });
  if (cards.length <= 5) return;
  var button = controls.querySelector('button');
  var count = controls.querySelector('.blog-list-count');
  if (!button || !count) return;
  list.id = 'blog-article-list';
  var expanded = false;
  function render() {
    cards.forEach(function (card, index) { card.hidden = !expanded && index >= 5; });
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = expanded ? 'Свернуть список' : 'Показать все статьи';
    count.textContent = 'Показано ' + (expanded ? cards.length : 5) + ' из ' + cards.length;
  }
  button.addEventListener('click', function () {
    expanded = !expanded;
    render();
    if (expanded) {
      var link = cards[5].querySelector('h3 a');
      if (link) link.focus();
    } else {
      button.focus();
      controls.scrollIntoView({block: 'nearest'});
    }
  });
  render();
  controls.hidden = false;
}());

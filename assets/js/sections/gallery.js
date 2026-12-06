(function () {
  'use strict';
  var PD = window.PD;
  if (!PD || !PD.section) return;

  PD.section('gallery', function (section) {
    var grid = PD.qs('.work-gallery__grid', section);
    var filters = PD.qs('.work-gallery__filters', section);
    var status = PD.qs('[data-work-status]', section);
    var cards = PD.qsa('[data-work-category]', grid);
    var buttons = filters ? PD.qsa('[data-work-filter]', filters) : [];

    if (filters) {
      filters.hidden = false;
      filters.addEventListener('click', function (event) {
        var selected = event.target.closest('[data-work-filter]');
        if (!selected || selected.getAttribute('aria-pressed') === 'true') return;
        var category = selected.dataset.workFilter;
        var count = 0;
        cards.forEach(function (card) {
          card.hidden = category !== '' && card.dataset.workCategory !== category;
          if (!card.hidden) count += 1;
        });
        buttons.forEach(function (button) {
          button.setAttribute('aria-pressed', String(button === selected));
        });
        status.textContent = 'Работ в галерее: ' + count;
      });
    }

    grid.addEventListener('click', function (event) {
      var selected = event.target.closest('[data-work-media]');
      if (!selected || !PD.lightbox || event.defaultPrevented || event.button !== 0 ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      var links = PD.qsa('.work-gallery__item:not([hidden]) [data-work-media]', grid);
      var index = links.indexOf(selected);
      if (index < 0) return;
      var items = links.map(function (link) {
        return {
          src: link.href,
          type: link.dataset.workMedia,
          poster: link.dataset.poster,
          alt: link.dataset.alt,
          caption: link.dataset.caption,
          w: Number(link.dataset.w),
          h: Number(link.dataset.h)
        };
      });
      selected.focus({ preventScroll: true });
      if (PD.lightbox.open(items, index)) event.preventDefault();
    });
  });
})();

(function () {
  'use strict';

  function showLinkedQuestion() {
    if (!location.hash.startsWith('#faq-')) return;
    var linked = document.getElementById(location.hash.slice(1));
    if (!(linked instanceof HTMLDetailsElement) || !linked.closest('.faq')) return;
    linked.open = true;
  }

  showLinkedQuestion();
  window.addEventListener('hashchange', showLinkedQuestion);
}());

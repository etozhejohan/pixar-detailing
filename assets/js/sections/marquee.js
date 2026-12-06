(function () {
  'use strict';

  var marquee = document.querySelector('[data-pd-marquee]');
  if (!marquee) return;
  var viewport = marquee.querySelector('[data-marquee-viewport]');
  var track = marquee.querySelector('[data-marquee-track]');
  var items = marquee.querySelector('[data-marquee-items]');
  var control = marquee.querySelector('[data-marquee-control]');
  var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var paused = false;

  var copy = items.cloneNode(true);
  copy.removeAttribute('data-marquee-items');
  copy.classList.add('pd-marquee__clone');
  copy.setAttribute('aria-hidden', 'true');
  track.appendChild(copy);

  function update() {
    var overflowing = items.scrollWidth > marquee.clientWidth + 1;
    var available = overflowing && !motion.matches;
    var running = available && !paused;
    marquee.classList.toggle('is-marquee-running', running);
    viewport.tabIndex = overflowing && !running ? 0 : -1;
    control.hidden = !available;
    control.setAttribute('aria-label', running ? 'Остановить бегущую строку' : 'Запустить бегущую строку');
    if (!running) return;
    viewport.scrollLeft = 0;
    var distance = items.getBoundingClientRect().width;
    track.style.setProperty('--marquee-distance', '-' + distance + 'px');
    track.style.setProperty('--marquee-duration', Math.min(95, Math.max(19, distance / 54)) + 's');
  }

  control.addEventListener('click', function () {
    paused = !paused;
    update();
  });
  if ('ResizeObserver' in window) {
    new ResizeObserver(update).observe(marquee);
  } else {
    window.addEventListener('resize', update, { passive: true });
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      marquee.classList.toggle('is-marquee-visible', entries[0].isIntersecting);
    }).observe(marquee);
  } else {
    marquee.classList.add('is-marquee-visible');
  }
  if (document.fonts) document.fonts.ready.then(update);
  motion.addEventListener('change', update);
  update();
})();

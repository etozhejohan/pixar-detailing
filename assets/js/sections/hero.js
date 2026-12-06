(function () {
  'use strict';

  var hero = document.querySelector('[data-pd-hero]');
  if (!hero) return;

  var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  var shiftFrame = 0;

  function resetShift() {
    if (shiftFrame) window.cancelAnimationFrame(shiftFrame);
    shiftFrame = 0;
    hero.style.removeProperty('--hero-shift-x');
    hero.style.removeProperty('--hero-shift-y');
  }

  hero.addEventListener('pointermove', function (event) {
    if (shiftFrame || motion.matches || !finePointer.matches || event.pointerType !== 'mouse') return;
    shiftFrame = window.requestAnimationFrame(function () {
      shiftFrame = 0;
      var bounds = hero.getBoundingClientRect();
      hero.style.setProperty('--hero-shift-x', (4 - (event.clientX - bounds.left) / bounds.width * 8).toFixed(2) + 'px');
      hero.style.setProperty('--hero-shift-y', (3 - (event.clientY - bounds.top) / bounds.height * 6).toFixed(2) + 'px');
    });
  }, { passive: true });
  hero.addEventListener('pointerleave', resetShift);
  motion.addEventListener('change', resetShift);

  var video = hero.querySelector('[data-hero-video]');
  var control = hero.querySelector('[data-hero-video-control]');
  if (!video || !control) return;

  var visible = !('IntersectionObserver' in window);
  var dataSaver = !!(navigator.connection && navigator.connection.saveData);
  var playbackChoice = null;
  var requested = false;

  function setPlaying(playing) {
    hero.classList.toggle('is-video-playing', playing);
    control.setAttribute('aria-label', playing ? 'Остановить фоновое видео' : 'Включить фоновое видео');
  }

  function syncPlayback() {
    var allowed = playbackChoice === null ? !motion.matches && !dataSaver : playbackChoice;
    if (!allowed || document.hidden || !visible) {
      if (!video.paused) video.pause();
      return;
    }
    if (requested || !video.paused || video.error) return;
    if (!video.getAttribute('src')) video.src = video.dataset.src;
    video.muted = true;
    requested = true;
    video.play().catch(function () {
      setPlaying(false);
    }).then(function () {
      requested = false;
    });
  }

  video.addEventListener('playing', function () { setPlaying(true); });
  video.addEventListener('pause', function () { setPlaying(false); });
  video.addEventListener('error', function () {
    setPlaying(false);
    control.hidden = true;
  });
  control.addEventListener('click', function () {
    playbackChoice = video.paused;
    syncPlayback();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].intersectionRatio >= .12;
      syncPlayback();
    }, { threshold: .12 }).observe(hero);
  }
  document.addEventListener('visibilitychange', syncPlayback);
  motion.addEventListener('change', syncPlayback);
  control.hidden = false;
  syncPlayback();
})();

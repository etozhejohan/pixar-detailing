(function () {
  'use strict';

  const PD = window.PD;
  if (!PD || !PD.data.newyear) return;

  PD.ready(function () {
    const root = document.documentElement;
    const settings = PD.data.newyear;
    const button = document.getElementById('ny-toggle');
    let active = false;
    let chrome;
    let snow;

    function syncMotion() {
      if (snow) snow.setMoving(active && !PD.reducedMotion && !document.hidden);
    }

    function applyMode(next) {
      active = next;
      root.classList.toggle('is-newyear', active);
      if (button) {
        button.setAttribute('aria-pressed', String(active));
        button.title = active ? 'Выключить новогодний режим' : 'Включить новогодний режим';
      }

      if (active && !chrome) {
        chrome = createWinterChrome();
        snow = createSnow(chrome.querySelector('canvas'));
      }
      if (chrome) chrome.hidden = !active;
      syncMotion();
      PD.emit('newyear', { on: active });
    }

    const saved = settings.showToggle ? PD.store.get('newyear', null) : null;
    applyMode(typeof saved === 'boolean' ? saved : !!settings.default);

    if (button && settings.showToggle) {
      button.hidden = false;
      button.addEventListener('click', function () {
        applyMode(!active);
        PD.store.set('newyear', active);
      });
    }

    document.addEventListener('visibilitychange', syncMotion);
    PD.listen('motion', syncMotion);
    window.addEventListener('pageshow', syncMotion);
  });

  function createWinterChrome() {
    const chrome = PD.el('div', { class: 'ny-chrome', 'aria-hidden': 'true' });
    const garland = PD.el('div', { class: 'ny-garland' });
    for (let i = 0; i < 16; i += 1) garland.append(PD.el('span'));
    chrome.append(garland, PD.el('canvas', { class: 'ny-snow', hidden: true }));
    document.body.append(chrome);
    return chrome;
  }

  function createSnow(canvas) {
    let context;
    try { context = canvas.getContext('2d'); } catch (_) { return null; }
    if (!context) return null;

    let frame = 0;
    let previous = 0;
    let width = 0;
    let height = 0;
    let moving = false;
    let flakes = [];
    const turn = Math.PI * 2;

    function resize() {
      const bounds = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, PD.lowPower ? 1 : 1.5);
      width = bounds.width;
      height = bounds.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      const density = PD.lowPower ? 36000 : 20500;
      const count = Math.min(PD.lowPower ? 30 : 60, Math.max(12, Math.round(width * height / density)));
      flakes = Array.from({ length: count }, function (_, index) {
        const depth = Math.random();
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          speed: 15 + depth * 46,
          size: 0.65 + depth * 1.9,
          phase: Math.random() * turn,
          opacity: 0.3 + depth * 0.57,
          crystal: index % 8 === 0
        };
      });
    }

    function draw(time) {
      const step = previous ? Math.min((time - previous) / 1000, 0.05) : 0;
      previous = time;
      context.clearRect(0, 0, width, height);
      const breeze = Math.sin(time / 3300) * 7 - 3;
      for (const flake of flakes) {
        flake.x += (breeze + Math.sin(time / 930 + flake.phase) * 13) * step;
        flake.y += flake.speed * step;
        if (flake.y > height + 12) {
          flake.y = -10;
          flake.x = Math.random() * width;
        }
        if (flake.x < -12) flake.x = width + 12;
        if (flake.x > width + 12) flake.x = -12;

        context.globalAlpha = flake.opacity;
        context.beginPath();
        if (flake.crystal) {
          const angle = time / 4200 + flake.phase;
          for (let arm = 0; arm < 6; arm += 1) {
            const heading = angle + arm * turn / 6;
            context.moveTo(flake.x, flake.y);
            context.lineTo(flake.x + Math.cos(heading) * flake.size * 3, flake.y + Math.sin(heading) * flake.size * 3);
          }
          context.strokeStyle = '#d4efff';
          context.lineWidth = 0.85;
          context.stroke();
        } else {
          context.arc(flake.x, flake.y, flake.size, 0, turn);
          context.fillStyle = '#f2faff';
          context.fill();
        }
      }
      context.globalAlpha = 1;
      frame = window.requestAnimationFrame(draw);
    }

    return {
      setMoving: function (next) {
        if (moving === next) return;
        moving = next;
        canvas.hidden = !moving;
        if (moving) {
          resize();
          previous = 0;
          window.addEventListener('resize', resize, { passive: true });
          frame = window.requestAnimationFrame(draw);
        } else {
          window.cancelAnimationFrame(frame);
          window.removeEventListener('resize', resize);
          context.clearRect(0, 0, width, height);
        }
      }
    };
  }
})();

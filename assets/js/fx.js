(function () {
  'use strict';
  var PD = window.PD;
  if (!PD) return;

  function countUp(el) {
    var target = Number(el.dataset.to);
    if (!el.dataset.to || !Number.isFinite(target)) return;
    var decimalPlaces = PD.clamp(Number(el.dataset.decimals) || 0, 0, 4);
    var suffix = el.dataset.suffix || '';
    var formatter = new Intl.NumberFormat('ru-RU', {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces
    });
    var started = performance.now();

    function tick(now) {
      var progress = PD.reducedMotion ? 1 : Math.min(1, (now - started) / 760);
      var eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = formatter.format(target * eased) + suffix;
      if (progress < 1 && el.isConnected) requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  function sweep(el) {
    el.addEventListener('animationend', function finish(event) {
      if (event.target !== el || event.animationName !== 'studio-light-pass') return;
      el.classList.remove('fx-sweep');
      el.removeEventListener('animationend', finish);
    });
    el.classList.add('fx-sweep');
  }

  function magnetize(el) {
    var lastFrame = 0;
    var amount = PD.clamp(Number(el.dataset.magneticStrength) || .22, 0, .35);
    function clear() {
      cancelAnimationFrame(lastFrame);
      el.style.removeProperty('--magnetic-x');
      el.style.removeProperty('--magnetic-y');
    }
    el.addEventListener('pointermove', function (event) {
      if (event.pointerType !== 'mouse' || PD.reducedMotion) return;
      cancelAnimationFrame(lastFrame);
      lastFrame = requestAnimationFrame(function () {
        var rect = el.getBoundingClientRect();
        var currentX = parseFloat(el.style.getPropertyValue('--magnetic-x')) || 0;
        var currentY = parseFloat(el.style.getPropertyValue('--magnetic-y')) || 0;
        var x = (event.clientX - rect.left - rect.width / 2 + currentX) * amount;
        var y = (event.clientY - rect.top - rect.height / 2 + currentY) * amount;
        el.style.setProperty('--magnetic-x', PD.clamp(x, -6, 6).toFixed(2) + 'px');
        el.style.setProperty('--magnetic-y', PD.clamp(y, -4, 4).toFixed(2) + 'px');
      });
    });
    el.addEventListener('pointerleave', clear);
    el.addEventListener('blur', clear);
  }

  PD.ready(function () {
    var modes = { sweep: sweep, count: countUp };
    if (!PD.reducedMotion) {
      PD.qsa('[data-fx="sweep"], [data-fx="count"]').forEach(function (el) {
        PD.inView(el, function (visible) {
          if (visible && !PD.reducedMotion) modes[el.dataset.fx](el);
        }, { threshold: .35, once: true });
      });
    }
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      PD.qsa('[data-magnetic]').forEach(magnetize);
    }
  });
}());

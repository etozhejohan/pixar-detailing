/* =====================================================================
   Pixar Detailing: ядро публичной части (window.PD).
   Подключается первым, все остальные скрипты пользуются его API.
   Никаких внешних библиотек. Никакого inline-JS в разметке (CSP: script-src 'self').
   ===================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  root.classList.remove('no-js');
  root.classList.add('js');

  var PD = window.PD = window.PD || {};
  PD.version = '1.0.0';

  /* ---------- DOM-помощники ---------- */
  PD.qs = function (sel, ctx) { return (ctx || doc).querySelector(sel); };
  PD.qsa = function (sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); };
  PD.on = function (el, type, fn, opts) {
    el.addEventListener(type, fn, opts || false);
    return function () { el.removeEventListener(type, fn, opts || false); };
  };
  PD.ready = function (fn) {
    if (doc.readyState !== 'loading') { setTimeout(fn, 0); } else { doc.addEventListener('DOMContentLoaded', fn); }
  };
  PD.el = function (tag, attrs, children) {
    var el = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v; // только для своих строк, не для данных пользователя!
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? doc.createTextNode(c) : c); });
    return el;
  };

  /* ---------- Математика ---------- */
  PD.clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  PD.lerp = function (a, b, t) { return a + (b - a) * t; };
  PD.map = function (v, a1, b1, a2, b2) { return a2 + (b2 - a2) * ((v - a1) / (b1 - a1)); };
  PD.rand = function (a, b) { return a + Math.random() * (b - a); };
  PD.fmtMoney = function (n) {
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  };
  PD.plural = function (n, one, few, many) {
    n = Math.abs(n) % 100; var n1 = n % 10;
    if (n > 10 && n < 20) return many;
    if (n1 > 1 && n1 < 5) return few;
    if (n1 === 1) return one;
    return many;
  };

  /* ---------- Среда ---------- */
  var mqReduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  var mqCoarse = window.matchMedia ? matchMedia('(pointer: coarse)') : null;
  PD.reducedMotion = !!(mqReduce && mqReduce.matches);
  PD.isTouch = !!(mqCoarse && mqCoarse.matches) || ('ontouchstart' in window && !matchMedia('(pointer: fine)').matches);
  PD.lowPower = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 || !!(navigator.connection && navigator.connection.saveData);
  PD.dpr = Math.min(window.devicePixelRatio || 1, PD.lowPower ? 1.25 : 2);
  if (mqReduce && mqReduce.addEventListener) {
    mqReduce.addEventListener('change', function (e) { PD.reducedMotion = e.matches; PD.emit('motion', { reduced: e.matches }); });
  }
  if (PD.reducedMotion) root.classList.add('is-reduced-motion');
  if (PD.isTouch) root.classList.add('is-touch');
  if (PD.lowPower) root.classList.add('is-low-power');

  /* ---------- События между модулями ----------
     PD.emit('booking:prefill', {...});  PD.listen('booking:prefill', fn) */
  PD.emit = function (name, detail) {
    doc.dispatchEvent(new CustomEvent('pd:' + name, { detail: detail || {} }));
  };
  PD.listen = function (name, fn) {
    var h = function (e) { fn(e.detail || {}, e); };
    doc.addEventListener('pd:' + name, h);
    return function () { doc.removeEventListener('pd:' + name, h); };
  };

  /* ---------- Данные с сервера: <script type="application/json" id="pd-data"> ---------- */
  PD.data = {};
  try {
    var dataEl = doc.getElementById('pd-data');
    if (dataEl) PD.data = JSON.parse(dataEl.textContent || '{}');
  } catch (e) { console.error('[PD] pd-data', e); }

  /* ---------- localStorage без падений (приватный режим, запрет cookie) ---------- */
  PD.store = {
    get: function (key, fallback) {
      try { var v = localStorage.getItem('pd:' + key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem('pd:' + key, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
    remove: function (key) { try { localStorage.removeItem('pd:' + key); } catch (e) { /* ничего */ } }
  };

  /* ---------- Согласие на cookie и внешние сервисы ----------
     Категории: necessary (всегда), analytics (Яндекс Метрика), external (Яндекс Карты, виджет отзывов).
     PD.consent.has('external') -> bool; PD.consent.onChange(fn); PD.consent.set({analytics, external}) */
  (function () {
    var KEY = 'consent';
    var version = String((PD.data.consent && PD.data.consent.version) || '1');
    var state = PD.store.get(KEY, null);
    if (!state || state.v !== version) state = null;
    var listeners = [];
    PD.consent = {
      decided: function () { return !!state; },
      has: function (cat) { return cat === 'necessary' ? true : !!(state && state[cat]); },
      get: function () { return state ? { analytics: !!state.analytics, external: !!state.external, at: state.at } : null; },
      set: function (obj) {
        state = { v: version, analytics: !!obj.analytics, external: !!obj.external, at: new Date().toISOString() };
        PD.store.set(KEY, state);
        listeners.forEach(function (fn) { try { fn(PD.consent.get()); } catch (e) { console.error(e); } });
        PD.emit('consent', PD.consent.get());
      },
      reset: function () { state = null; PD.store.remove(KEY); PD.emit('consent:reset'); },
      onChange: function (fn) { listeners.push(fn); }
    };
  })();

  /* ---------- Видимость и анимационный цикл ---------- */
  /** PD.inView(el, function (visible, entry) {}, {rootMargin, threshold, once}) */
  PD.inView = function (el, cb, opts) {
    opts = opts || {};
    if (!('IntersectionObserver' in window)) { cb(true, null); return function () {}; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        cb(en.isIntersecting, en);
        if (opts.once && en.isIntersecting) io.disconnect();
      });
    }, { rootMargin: opts.rootMargin || '0px', threshold: opts.threshold || 0 });
    io.observe(el);
    return function () { io.disconnect(); };
  };

  /** Цикл requestAnimationFrame, который сам замирает на скрытой вкладке.
      var l = PD.loop(function (t, dt) {...}); l.start(); l.stop(); */
  PD.loop = function (fn) {
    var raf = 0, running = false, last = 0;
    function tick(t) {
      if (!running) return;
      var dt = last ? Math.min(64, t - last) : 16;
      last = t;
      try { fn(t, dt); } catch (e) { running = false; console.error('[PD.loop]', e); return; }
      raf = requestAnimationFrame(tick);
    }
    var api = {
      _paused: false,
      start: function () {
        if (running) return api;
        if (doc.hidden) { api._paused = true; return api; }
        running = true; last = 0; raf = requestAnimationFrame(tick);
        return api;
      },
      stop: function () { running = false; api._paused = false; cancelAnimationFrame(raf); return api; },
      get running() { return running; }
    };
    doc.addEventListener('visibilitychange', function () {
      if (doc.hidden && running) { cancelAnimationFrame(raf); api._paused = true; running = false; }
      else if (!doc.hidden && api._paused) { api._paused = false; api.start(); }
    });
    return api;
  };

  /* ---------- Регистрация блоков ----------
     PD.section('services', function (el) { ... return { destroy() {} } });
     Инициализация ленивая: когда блок [data-section="services"] подходит к экрану. */
  var registry = {};
  PD.section = function (name, init) {
    registry[name] = init;
    if (booted) bootSection(name);
  };
  var booted = false;
  function initOne(name, el) {
    if (el.__pdInit) return;
    el.__pdInit = true;
    try { registry[name](el, PD); el.classList.add('is-ready'); }
    catch (e) { console.error('[PD] Ошибка в блоке «' + name + '»', e); }
  }
  function bootSection(name) {
    PD.qsa('[data-section="' + name + '"]').forEach(function (el) {
      if (!('IntersectionObserver' in window) || el.hasAttribute('data-eager')) { initOne(name, el); return; }
      var stop = PD.inView(el, function (vis) {
        if (vis) { stop(); initOne(name, el); }
      }, { rootMargin: '120% 0px 120% 0px' });
    });
  }
  PD.ready(function () {
    booted = true;
    Object.keys(registry).forEach(bootSection);
  });

  /* ---------- Уведомления ---------- */
  var toastBox = null;
  PD.toast = function (message, type, timeout) {
    if (!toastBox) {
      toastBox = PD.el('div', { class: 'pd-toasts', role: 'status', 'aria-live': 'polite' });
      doc.body.appendChild(toastBox);
    }
    var t = PD.el('div', { class: 'pd-toast' + (type ? ' pd-toast--' + type : '') }, [String(message)]);
    toastBox.appendChild(t);
    var close = function () {
      t.classList.add('is-leaving');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 320);
    };
    setTimeout(close, timeout || 5000);
    return close;
  };

  /* ---------- Модальное окно с ловушкой фокуса ----------
     var m = PD.modal.open({ content: node, label: 'Заголовок', className: 'x', onClose: fn }); m.close(); */
  PD.modal = (function () {
    var stack = [];
    var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), video[controls]';
    function open(opts) {
      opts = opts || {};
      var prevFocus = doc.activeElement;
      var overlay = PD.el('div', { class: 'pd-modal ' + (opts.className || '') });
      var dialog = PD.el('div', { class: 'pd-modal__dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.label || 'Окно', tabindex: '-1' });
      var closeBtn = PD.el('button', { class: 'pd-modal__close', type: 'button', 'aria-label': 'Закрыть' });
      closeBtn.innerHTML = '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      if (typeof opts.content === 'string') { dialog.innerHTML = opts.content; } else if (opts.content) { dialog.appendChild(opts.content); }
      dialog.appendChild(closeBtn);
      overlay.appendChild(dialog);
      doc.body.appendChild(overlay);
      root.classList.add('is-locked');
      requestAnimationFrame(function () { overlay.classList.add('is-open'); });
      var first = dialog.querySelector('[autofocus]') || dialog.querySelector(FOCUSABLE) || dialog;
      setTimeout(function () { (first || dialog).focus({ preventScroll: true }); }, 30);

      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); api.close(); return; }
        if (e.key !== 'Tab') return;
        var items = PD.qsa(FOCUSABLE, dialog).filter(function (x) { return x.offsetParent !== null; });
        if (!items.length) { e.preventDefault(); return; }
        var a = items[0], z = items[items.length - 1];
        if (e.shiftKey && doc.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && doc.activeElement === z) { e.preventDefault(); a.focus(); }
      }
      var api = {
        el: overlay,
        dialog: dialog,
        close: function () {
          if (api.closed) return;
          api.closed = true;
          doc.removeEventListener('keydown', onKey, true);
          overlay.classList.remove('is-open');
          stack.splice(stack.indexOf(api), 1);
          if (!stack.length) root.classList.remove('is-locked');
          setTimeout(function () { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 380);
          if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
          if (opts.onClose) opts.onClose();
        }
      };
      closeBtn.addEventListener('click', api.close);
      overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) api.close(); });
      doc.addEventListener('keydown', onKey, true);
      stack.push(api);
      return api;
    }
    return { open: open, closeAll: function () { stack.slice().forEach(function (m) { m.close(); }); } };
  })();

  /* ---------- Запись: любой блок может предзаполнить форму ----------
     PD.book({ service: 'Оклейка в цветную плёнку', comment: 'Цвет: Синий металлик, сатин', source: 'configurator' }) */
  PD.book = function (detail) {
    PD.modal.closeAll();
    PD.emit('booking:prefill', detail || {});
    var target = doc.getElementById('booking');
    if (target) target.scrollIntoView({ behavior: PD.reducedMotion ? 'auto' : 'smooth', block: 'start' });
  };
  /* Кнопки с data-book="Название услуги" ведут в форму без отдельного JS */
  doc.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-book]');
    if (!b) return;
    e.preventDefault();
    PD.book({ service: b.getAttribute('data-book') || '', source: b.getAttribute('data-book-source') || 'button' });
  });

  /* ---------- Загрузка внешнего скрипта (например, Метрики после согласия) ---------- */
  PD.loadScript = function (src, attrs) {
    return new Promise(function (resolve, reject) {
      var s = doc.createElement('script');
      s.src = src; s.async = true;
      Object.keys(attrs || {}).forEach(function (k) { s.setAttribute(k, attrs[k]); });
      s.onload = resolve; s.onerror = reject;
      doc.head.appendChild(s);
    });
  };

  /* ---------- Видео с data-autoplay: играют, только когда видны ---------- */
  PD.ready(function () {
    PD.qsa('video[data-autoplay]').forEach(function (v) { PD.autoplay(v); });
  });
  PD.autoplay = function (video) {
    if (video.__pdAuto) return;
    video.__pdAuto = true;
    video.muted = true;
    PD.inView(video, function (vis) {
      if (vis && !PD.reducedMotion) {
        if (video.preload === 'none') video.preload = 'metadata';
        var p = video.play(); if (p && p.catch) p.catch(function () {});
      } else { video.pause(); }
    }, { threshold: 0.25 });
  };
})();

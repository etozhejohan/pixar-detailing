/* =====================================================================
   Блок «До и после» (A09): слайдер сравнения и выбор пары.
   Положение разделителя: одна CSS-переменная --ba-p (0–100) на .ba-stage,
   по ней CSS режет слой «до» (clip-path) и двигает полосу (transform).
   Мышь: нажали и тянем (клик переносит полосу). Палец: горизонтальный жест
   тянет полосу, вертикальный листает страницу (touch-action: pan-y), тап переносит.
   Клавиатура на ручке: стрелки по 5 %, PageUp/PageDown по 10 %, Home/End.
   ===================================================================== */
(function () {
  'use strict';
  var PD = window.PD;
  if (!PD || !PD.section) return;

  function easeInOut(t) { return -(Math.cos(Math.PI * t) - 1) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  PD.section('beforeafter', function (el) {
    var stage = PD.qs('.ba-stage', el);
    var grip = stage && PD.qs('.ba-grip', stage);
    if (!stage || !grip) return;

    var labB = PD.qs('.ba-label--before', stage);
    var labA = PD.qs('.ba-label--after', stage);
    var pairs = PD.qsa('.ba-pair', stage);
    var tablist = PD.qs('.ba-tabs', el);
    var tabs = tablist ? PD.qsa('[role="tab"]', tablist) : [];

    var pos = 50;          // текущее положение, %
    var goal = 50;         // куда едем (для повторных нажатий клавиш во время анимации)
    var lastAria = -1;
    var touched = false;   // посетитель уже двигал полосу: подсказку не показываем
    var geo = { w: stage.clientWidth || 1, inset: 14, lb: 0, la: 0 };

    /* ---------- геометрия ---------- */
    function measure() {
      geo.w = stage.clientWidth || 1;
      geo.inset = labB ? labB.offsetLeft : 14;
      geo.lb = labB ? labB.offsetWidth : 0;
      geo.la = labA ? labA.offsetWidth : 0;
      paintLabels();
    }

    /* ---------- отрисовка положения ---------- */
    function paintLabels() {
      var x = pos / 100 * geo.w;
      var fade = 56;
      if (labB) {
        var edgeB = geo.inset + geo.lb + 10;
        labB.style.opacity = PD.clamp((x - edgeB) / fade, 0, 1).toFixed(3);
      }
      if (labA) {
        var edgeA = geo.w - geo.inset - geo.la - 10;
        labA.style.opacity = PD.clamp((edgeA - x) / fade, 0, 1).toFixed(3);
      }
    }
    function set(p) {
      pos = PD.clamp(p, 0, 100);
      stage.style.setProperty('--ba-p', pos.toFixed(2));
      var v = Math.round(pos);
      if (v !== lastAria) {
        lastAria = v;
        grip.setAttribute('aria-valuenow', String(v));
        grip.setAttribute('aria-valuetext', 'До ' + v + ' процентов, после ' + (100 - v) + ' процентов');
      }
      paintLabels();
    }

    /* ---------- плавные переходы (короткие, на requestAnimationFrame) ---------- */
    var raf = 0;
    function cancelTween() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
    function tween(to, dur, ease, done) {
      cancelTween();
      goal = to;
      if (PD.reducedMotion || dur <= 0) { set(to); if (done) done(); return; }
      var from = pos;
      var t0 = 0;
      function step(t) {
        if (!t0) t0 = t;
        var k = Math.min(1, (t - t0) / dur);
        set(from + (to - from) * (ease || easeOut)(k));
        if (k < 1) { raf = requestAnimationFrame(step); } else { raf = 0; if (done) done(); }
      }
      raf = requestAnimationFrame(step);
    }

    /* ---------- подсказка: одно мягкое движение 50 → 30 → 70 → 50 ---------- */
    var hintTimer = 0;
    function hint() {
      if (touched || PD.reducedMotion) return;
      hintTimer = setTimeout(function () {
        if (touched) return;
        stage.classList.add('is-hinting');
        tween(30, 650, easeInOut, function () {
          if (touched) return;
          tween(70, 1000, easeInOut, function () {
            if (touched) return;
            tween(50, 650, easeInOut, function () { stage.classList.remove('is-hinting'); });
          });
        });
      }, 280);
    }
    function stopHint() {
      touched = true;
      clearTimeout(hintTimer);
      stage.classList.remove('is-hinting');
    }
    PD.inView(stage, function (vis) { if (vis) hint(); }, { threshold: 0.6, once: true });

    /* ---------- указатель: мышь, палец, перо ---------- */
    var g = null;
    function pctAt(clientX) { return (clientX - g.left - g.off) / g.w * 100; }

    stage.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (g) return;
      var r = stage.getBoundingClientRect();
      geo.w = r.width || geo.w;
      var onGrip = !!(e.target.closest && e.target.closest('.ba-grip'));
      var barX = r.left + pos / 100 * r.width;
      g = {
        id: e.pointerId,
        left: r.left,
        w: r.width || 1,
        off: onGrip ? e.clientX - barX : 0,
        x0: e.clientX,
        y0: e.clientY,
        mode: (e.pointerType === 'mouse' || onGrip) ? 'drag' : 'pending'
      };
      if (onGrip) grip.focus({ preventScroll: true });
      if (g.mode === 'drag') {
        stopHint();
        cancelTween();
        try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ничего */ }
        stage.classList.add('is-dragging');
        if (!onGrip) tween(pctAt(e.clientX), 160, easeOut); // клик мышью: полоса подъезжает к курсору
        e.preventDefault(); // без выделения текста и перетаскивания картинки
      }
    });

    stage.addEventListener('pointermove', function (e) {
      if (!g || e.pointerId !== g.id) return;
      if (g.mode === 'pending') {
        var dx = e.clientX - g.x0;
        var dy = e.clientY - g.y0;
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
        g.mode = 'drag';
        stopHint();
        cancelTween();
        try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ничего */ }
        stage.classList.add('is-dragging');
      }
      if (g.mode !== 'drag') return;
      cancelTween();
      goal = pctAt(e.clientX);
      set(goal);
    });

    function end(e) {
      if (!g || (e && e.pointerId !== g.id)) return;
      var gg = g;
      g = null;
      stage.classList.remove('is-dragging');
      if (e && e.type === 'pointerup' && gg.mode === 'pending') {
        stopHint();
        tween(PD.clamp((e.clientX - gg.left) / gg.w * 100, 0, 100), 320, easeOut); // тап: перенос полосы
      }
    }
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('lostpointercapture', function (e) { if (g && g.mode === 'drag') end(e); });
    stage.addEventListener('dragstart', function (e) { e.preventDefault(); });

    /* ---------- клавиатура ---------- */
    grip.addEventListener('keydown', function (e) {
      var to = null;
      var base = Math.round(raf ? goal : pos);
      switch (e.key) {
        case 'ArrowLeft': case 'ArrowDown': to = base - 5; break;
        case 'ArrowRight': case 'ArrowUp': to = base + 5; break;
        case 'PageDown': to = base - 10; break;
        case 'PageUp': to = base + 10; break;
        case 'Home': to = 0; break;
        case 'End': to = 100; break;
        default: return;
      }
      e.preventDefault();
      stopHint();
      tween(PD.clamp(to, 0, 100), 180, easeOut);
    });

    /* ---------- выбор пары ---------- */
    var active = 0;
    var switchId = 0;
    var leaving = null;
    var wipeTimer = 0;

    function eagerLoad(pair) {
      PD.qsa('img[loading="lazy"]', pair).forEach(function (img) { img.loading = 'eager'; });
    }
    function whenReady(pair) {
      var imgs = PD.qsa('img', pair);
      if (!imgs.length) return Promise.resolve();
      var all = Promise.all(imgs.map(function (img) {
        if (img.decode) return img.decode().catch(function () {});
        if (img.complete) return null;
        return new Promise(function (res) {
          img.addEventListener('load', res, { once: true });
          img.addEventListener('error', res, { once: true });
        });
      }));
      return Promise.race([all, new Promise(function (res) { setTimeout(res, 1400); })]);
    }
    function finishSwitch() {
      clearTimeout(wipeTimer);
      if (leaving) { leaving.classList.remove('is-leaving'); leaving = null; }
      pairs.forEach(function (p) { p.classList.remove('is-entering', 'is-pending'); });
      stage.classList.remove('is-wiping');
    }

    function select(i, focusTab) {
      if (i === active || !pairs[i]) {
        if (focusTab && tabs[i]) tabs[i].focus();
        return;
      }
      finishSwitch();
      var prev = pairs[active];
      var next = pairs[i];
      tabs.forEach(function (t, k) {
        t.setAttribute('aria-selected', k === i ? 'true' : 'false');
        t.tabIndex = k === i ? 0 : -1;
      });
      if (focusTab && tabs[i]) tabs[i].focus();
      scrollTabIntoView(tabs[i]);
      active = i;
      var id = ++switchId;

      eagerLoad(next);
      prev.classList.remove('is-active');
      prev.classList.add('is-leaving');
      leaving = prev;
      next.classList.add('is-active', 'is-pending');

      whenReady(next).then(function () {
        if (id !== switchId) return;
        next.classList.remove('is-pending');
        if (PD.reducedMotion) { finishSwitch(); return; }
        // перезапуск анимации проявления
        next.classList.remove('is-entering');
        void next.offsetWidth;
        next.classList.add('is-entering');
        stage.classList.add('is-wiping');
        wipeTimer = setTimeout(function () { if (id === switchId) finishSwitch(); }, 860);
      });
    }

    function scrollTabIntoView(tab) {
      if (!tab || !tablist || tablist.scrollWidth <= tablist.clientWidth + 1) return;
      var left = tab.offsetLeft - (tablist.clientWidth - tab.offsetWidth) / 2;
      tablist.scrollTo({ left: Math.max(0, left), behavior: PD.reducedMotion ? 'auto' : 'smooth' });
    }

    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () { stopHint(); select(i, false); });
      tab.addEventListener('keydown', function (e) {
        var n = tabs.length;
        var to = null;
        switch (e.key) {
          case 'ArrowRight': case 'ArrowDown': to = (i + 1) % n; break;
          case 'ArrowLeft': case 'ArrowUp': to = (i - 1 + n) % n; break;
          case 'Home': to = 0; break;
          case 'End': to = n - 1; break;
          default: return;
        }
        e.preventDefault();
        stopHint();
        select(to, true);
      });
      // Подгружаем фото пары заранее, пока курсор над вкладкой
      var warm = function () { if (pairs[i]) eagerLoad(pairs[i]); };
      tab.addEventListener('pointerenter', warm);
      tab.addEventListener('focus', warm);
    });

    /* ---------- размеры ---------- */
    if ('ResizeObserver' in window) {
      new ResizeObserver(function () { measure(); }).observe(stage);
    } else {
      window.addEventListener('resize', measure);
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    PD.listen('motion', function (d) { if (d.reduced) { stopHint(); cancelTween(); set(goal); finishSwitch(); } });

    measure();
    set(50);
  });
})();

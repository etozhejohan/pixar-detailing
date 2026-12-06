/* =====================================================================
   Блок «Ролики из студии» (A09).
   - Превью без звука: играет, только пока блок на экране и карточка примерно
     в центре ленты (своё IntersectionObserver с узкой центральной полосой).
     На телефоне и слабых устройствах одновременно одно превью, на компьютере два.
     При уменьшении движения и в режиме экономии трафика превью не запускаются.
   - Нажатие или Enter открывает общий лайтбокс (PD.lightbox, A10) со звуком;
     если его нет, видео открывается в простом PD.modal.
   - Компьютер: стрелки, перетаскивание мышью с инерцией и доводкой до карточки.
     Телефон: родная прокрутка со scroll-snap.
   ===================================================================== */
(function () {
  'use strict';
  var PD = window.PD;
  if (!PD || !PD.section) return;

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function fmtDur(s) {
    s = Math.max(0, Math.round(s));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }
  function noop() {}

  PD.section('reels', function (el) {
    var track = PD.qs('.reels__track', el);
    if (!track) return;
    var root = document.documentElement;
    var nav = PD.qs('.reels__nav', el);
    var btnPrev = PD.qs('[data-reels-prev]', el);
    var btnNext = PD.qs('[data-reels-next]', el);
    var cards = PD.qsa('.reel', track);
    var links = PD.qsa('.reel__link[data-type]', track);
    var videos = links.filter(function (a) { return a.getAttribute('data-type') === 'video'; });
    var saveData = !!(navigator.connection && navigator.connection.saveData);
    var maxPlaying = (PD.isTouch || PD.lowPower) ? 1 : 2;
    var EPS = 4;

    /* ---------- геометрия ленты ---------- */
    var geo = { w: 0, max: 0, pad: 0, gap: 16, snaps: [], items: [] };
    var last = { start: null, end: null };
    function measure() {
      var cs = getComputedStyle(track);
      geo.pad = parseFloat(cs.scrollPaddingLeft) || parseFloat(cs.paddingLeft) || 0;
      geo.w = track.clientWidth;
      geo.max = Math.max(0, track.scrollWidth - geo.w);
      geo.items = cards.map(function (c) {
        return { el: c, left: c.offsetLeft, width: c.offsetWidth, media: PD.qs('.reel__media', c) };
      });
      geo.gap = geo.items[1] ? geo.items[1].left - geo.items[0].left - geo.items[0].width : 16;
      geo.snaps = geo.items.map(function (it) { return PD.clamp(it.left - geo.pad, 0, geo.max); });
      var overflow = geo.max > 2;
      if (nav) nav.hidden = !overflow;
      var draggable = overflow && !PD.isTouch;
      track.classList.toggle('is-draggable', draggable);
      if (draggable) track.setAttribute('data-cursor', 'drag'); else track.removeAttribute('data-cursor');
      last.start = last.end = null;
      frame();
    }

    /* ---------- состояние при прокрутке: края, стрелки, отражения ---------- */
    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; frame(); });
    }
    function frame() {
      var x = track.scrollLeft;
      var atStart = x <= EPS;
      var atEnd = x >= geo.max - EPS;
      if (atStart !== last.start) {
        last.start = atStart;
        track.classList.toggle('has-left', !atStart);
        if (btnPrev) btnPrev.setAttribute('aria-disabled', atStart ? 'true' : 'false');
      }
      if (atEnd !== last.end) {
        last.end = atEnd;
        track.classList.toggle('has-right', !atEnd);
        if (btnNext) btnNext.setAttribute('aria-disabled', atEnd ? 'true' : 'false');
      }
      if (!PD.reducedMotion) parallax(x);
    }
    function parallax(x) {
      var half = geo.w / 2;
      for (var i = 0; i < geo.items.length; i++) {
        var it = geo.items[i];
        if (!it.media) continue;
        var c = it.left - x + it.width / 2;
        if (c < -it.width || c > geo.w + it.width) continue;
        var k = PD.clamp((c - half) / (geo.w || 1), -1, 1);
        it.media.style.transform = 'translate3d(' + (-k * 22).toFixed(1) + 'px,0,0) scale(1.12)';
      }
    }

    /* ---------- стрелки ---------- */
    function indexAt(x) {
      var best = 0;
      var bd = Infinity;
      for (var i = 0; i < geo.snaps.length; i++) {
        var d = Math.abs(geo.snaps[i] - x);
        if (d < bd - 0.5) { bd = d; best = i; }
      }
      return best;
    }
    function stepBy(dir) {
      if (!geo.items.length) return;
      var x = track.scrollLeft;
      if ((dir > 0 && x >= geo.max - EPS) || (dir < 0 && x <= EPS)) return;
      var cardW = geo.items[0].width + geo.gap;
      var perView = Math.max(1, Math.floor((geo.w - geo.pad + geo.gap) / cardW));
      var n = Math.max(1, perView - 1);
      var i = indexAt(x);
      var target = geo.snaps[PD.clamp(i + dir * n, 0, geo.snaps.length - 1)];
      if (dir > 0 && target <= x + 1) target = geo.max;
      if (dir < 0 && target >= x - 1) target = 0;
      stopAnim();
      track.scrollTo({ left: target, behavior: PD.reducedMotion ? 'auto' : 'smooth' });
    }
    if (btnPrev) btnPrev.addEventListener('click', function () { if (btnPrev.getAttribute('aria-disabled') !== 'true') stepBy(-1); });
    if (btnNext) btnNext.addEventListener('click', function () { if (btnNext.getAttribute('aria-disabled') !== 'true') stepBy(1); });

    /* ---------- перетаскивание мышью с инерцией ---------- */
    var drag = null;
    var anim = 0;
    var suppressClick = false;
    function stopAnim() {
      if (anim) { cancelAnimationFrame(anim); anim = 0; }
      track.classList.remove('is-dragging');
    }
    function settle(target) {
      if (anim) { cancelAnimationFrame(anim); anim = 0; }
      var from = track.scrollLeft;
      var dist = target - from;
      if (Math.abs(dist) < 1 || PD.reducedMotion) {
        track.scrollLeft = target;
        track.classList.remove('is-dragging');
        return;
      }
      var dur = PD.clamp(Math.abs(dist) * 0.9, 260, 760);
      var t0 = 0;
      function tick(t) {
        if (!t0) t0 = t;
        var k = Math.min(1, (t - t0) / dur);
        track.scrollLeft = from + dist * easeOutCubic(k);
        if (k < 1) { anim = requestAnimationFrame(tick); } else { anim = 0; track.classList.remove('is-dragging'); }
      }
      anim = requestAnimationFrame(tick);
    }
    track.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0 || geo.max <= 2) return;
      stopAnim();
      drag = { id: e.pointerId, x0: e.clientX, s0: track.scrollLeft, moved: false, pts: [{ x: e.clientX, t: e.timeStamp }] };
    });
    track.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x0;
      if (!drag.moved) {
        if (Math.abs(dx) < 6) return;
        drag.moved = true;
        try { track.setPointerCapture(e.pointerId); } catch (err) { /* ничего */ }
        track.classList.add('is-dragging');
      }
      track.scrollLeft = drag.s0 - dx;
      drag.pts.push({ x: e.clientX, t: e.timeStamp });
      if (drag.pts.length > 8) drag.pts.shift();
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      if (!d.moved) return;
      suppressClick = true;
      setTimeout(function () { suppressClick = false; }, 120);
      var lastPt = d.pts[d.pts.length - 1];
      var firstPt = lastPt;
      for (var i = d.pts.length - 1; i >= 0 && lastPt.t - d.pts[i].t <= 110; i--) firstPt = d.pts[i];
      var v = (lastPt.x - firstPt.x) / Math.max(1, lastPt.t - firstPt.t); // px/мс
      if (e.timeStamp - lastPt.t > 90) v = 0; // курсор остановился до отпускания
      var projected = PD.clamp(track.scrollLeft - v * 300, 0, geo.max);
      settle(geo.snaps.length ? geo.snaps[indexAt(projected)] : projected);
    }
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    track.addEventListener('wheel', function () { if (anim) stopAnim(); }, { passive: true });
    track.addEventListener('dragstart', function (e) { e.preventDefault(); });
    // После перетаскивания клик не должен открывать ролик
    track.addEventListener('click', function (e) {
      if (!suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);

    /* ---------- превью без звука ---------- */
    var canAuto = !PD.reducedMotion && !saveData && videos.length > 0 && 'IntersectionObserver' in window;
    var sectionVisible = false;
    var locked = root.classList.contains('is-locked');

    function cardOf(a) { return a.closest('.reel'); }
    function ensureVideo(a) {
      if (a.__pdVideo) return a.__pdVideo;
      var card = cardOf(a);
      var media = PD.qs('.reel__media', a);
      var v = document.createElement('video');
      v.className = 'reel__video';
      v.muted = true;
      v.defaultMuted = true;
      v.loop = true;
      v.playsInline = true;
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.setAttribute('aria-hidden', 'true');
      v.setAttribute('disablepictureinpicture', '');
      v.setAttribute('disableremoteplayback', '');
      v.tabIndex = -1;
      v.preload = 'auto';
      v.addEventListener('playing', function () { card.classList.add('is-playing'); startLoop(); });
      v.addEventListener('pause', function () { card.classList.remove('is-playing'); });
      v.addEventListener('loadedmetadata', function () {
        var badge = PD.qs('.reel__dur', a);
        if (badge && badge.hidden && isFinite(v.duration) && v.duration > 0) {
          badge.textContent = fmtDur(v.duration);
          badge.hidden = false;
        }
      });
      v.addEventListener('error', function () {
        a.__pdBroken = true;
        card.classList.remove('is-playing', 'has-still');
      });
      v.src = a.getAttribute('href');
      if (media) media.appendChild(v);
      a.__pdVideo = v;
      return v;
    }

    // Видео без обложки: показываем первый кадр
    videos.forEach(function (a) {
      if (!a.hasAttribute('data-noposter')) return;
      var v = ensureVideo(a);
      v.preload = 'metadata';
      v.src = a.getAttribute('href') + '#t=0.1';
      cardOf(a).classList.add('has-still');
    });

    function pauseAll() {
      videos.forEach(function (a) { if (a.__pdVideo && !a.__pdVideo.paused) a.__pdVideo.pause(); });
    }
    function evaluate() {
      if (!canAuto) return;
      var want = [];
      if (sectionVisible && !locked && !document.hidden && !PD.reducedMotion) {
        var mid = geo.w / 2;
        var x = track.scrollLeft;
        want = videos
          .filter(function (a) { return (a.__pdRatio || 0) >= 0.55 && !a.__pdBroken; })
          .map(function (a) {
            var c = cardOf(a);
            return { a: a, d: Math.abs(c.offsetLeft - x + c.offsetWidth / 2 - mid) };
          })
          .sort(function (p, q) { return p.d - q.d; })
          .slice(0, maxPlaying)
          .map(function (p) { return p.a; });
      }
      videos.forEach(function (a) {
        if (want.indexOf(a) !== -1) {
          var v = ensureVideo(a);
          if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(noop); }
        } else if (a.__pdVideo && !a.__pdVideo.paused) {
          a.__pdVideo.pause();
        }
      });
    }

    // Полоска прогресса: обновляется только пока что-то играет
    var progress = PD.loop(function () {
      var any = false;
      for (var i = 0; i < videos.length; i++) {
        var a = videos[i];
        var v = a.__pdVideo;
        if (!v || v.paused) continue;
        any = true;
        if (!a.__pdBar) a.__pdBar = PD.qs('.reel__bar', a);
        if (a.__pdBar && v.duration && isFinite(v.duration)) {
          a.__pdBar.style.transform = 'scaleX(' + (v.currentTime / v.duration).toFixed(4) + ')';
        }
      }
      if (!any) progress.stop();
    });
    function startLoop() { if (!progress.running) progress.start(); }

    if (canAuto) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { en.target.__pdRatio = en.isIntersecting ? en.intersectionRatio : 0; });
        evaluate();
      }, { root: track, rootMargin: '0px -22% 0px -22%', threshold: [0, 0.3, 0.55, 0.8, 1] });
      videos.forEach(function (a) { io.observe(a); });
      PD.inView(track, function (vis) { sectionVisible = vis; evaluate(); }, { threshold: 0.45 });
      // Лайтбокс и модальные окна блокируют прокрутку классом is-locked: превью на паузу
      if ('MutationObserver' in window) {
        new MutationObserver(function () {
          var l = root.classList.contains('is-locked');
          if (l !== locked) { locked = l; evaluate(); }
        }).observe(root, { attributes: true, attributeFilter: ['class'] });
      }
      document.addEventListener('visibilitychange', evaluate);
      track.addEventListener('focusin', evaluate);
    }
    PD.listen('motion', function (d) {
      if (d.reduced) { canAuto = false; pauseAll(); }
    });

    /* ---------- просмотр со звуком ---------- */
    function lightboxItems() {
      return links.map(function (a) {
        return {
          type: a.getAttribute('data-type') === 'video' ? 'video' : 'image',
          src: a.getAttribute('href'),
          poster: a.getAttribute('data-poster') || '',
          alt: a.getAttribute('data-alt') || a.getAttribute('data-caption') || '',
          caption: a.getAttribute('data-caption') || '',
          w: parseInt(a.getAttribute('data-w') || '0', 10) || 0,
          h: parseInt(a.getAttribute('data-h') || '0', 10) || 0
        };
      });
    }
    function fallbackModal(it) {
      var media;
      if (it.type === 'video') {
        media = PD.el('video', { class: 'reels-modal__media', src: it.src, poster: it.poster || null, controls: true, playsinline: true, preload: 'auto' });
      } else {
        media = PD.el('img', { class: 'reels-modal__media', src: it.src, alt: it.alt || '' });
      }
      var fig = PD.el('figure', { class: 'reels-modal__fig' }, [
        media,
        it.caption ? PD.el('figcaption', { class: 'reels-modal__cap', text: it.caption }) : null
      ]);
      PD.modal.open({
        content: fig,
        label: it.caption || (it.type === 'video' ? 'Ролик из студии' : 'Фото из студии'),
        className: 'reels-modal',
        onClose: function () { if (media.pause) media.pause(); }
      });
      if (it.type === 'video') { var p = media.play(); if (p && p.catch) p.catch(noop); }
    }
    function openAt(i) {
      var list = lightboxItems();
      if (!list[i]) return;
      pauseAll();
      if (PD.lightbox && typeof PD.lightbox.open === 'function') {
        try { PD.lightbox.open(list, i); return; } catch (err) { console.error('[PD] reels: лайтбокс', err); }
      }
      fallbackModal(list[i]);
    }
    track.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('.reel__link[data-type]') : null;
      if (!a || !track.contains(a)) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // открыть файл в новой вкладке
      e.preventDefault();
      a.focus({ preventScroll: true });
      openAt(links.indexOf(a));
    });

    /* ---------- запуск ---------- */
    track.addEventListener('scroll', onScroll, { passive: true });
    if ('ResizeObserver' in window) {
      new ResizeObserver(function () { measure(); evaluate(); }).observe(track);
    } else {
      window.addEventListener('resize', function () { measure(); evaluate(); });
    }
    measure();
  });
})();

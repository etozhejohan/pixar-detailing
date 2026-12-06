/* =====================================================================
   Блок «Отзывы клиентов» (A14).
   - Большая оценка: блик бежит по цифрам вслед за прокруткой и курсором (касание: один проход блика).
   - Звёзды загораются по очереди, когда видны.
   - Карусель отзывов: прокрутка с привязкой, кнопки, клавиши, перетаскивание мышью,
     «Читать полностью», фото открываются в общем лайтбоксе (PD.lightbox) или в окне.
   - Виджет Яндекс Карт грузит cookies.js (A16); здесь только анимация заглушки, пока она видна.
   ===================================================================== */
(function () {
  'use strict';
  var PD = window.PD;
  if (!PD || !PD.section) return;

  PD.section('reviews', function (el) {
    el.classList.add('rv-js');
    initRating(el);
    initCarousel(el);
    initWidget(el);
  });

  /* ---------- Рейтинг ---------- */
  function initRating(el) {
    var rating = PD.qs('[data-rv-rating]', el);
    if (!rating) return;

    var stars = PD.qs('.rv-stars--hero', rating);
    if (stars) {
      if (PD.reducedMotion) {
        stars.classList.add('is-lit');
      } else {
        PD.inView(stars, function (vis) { if (vis) stars.classList.add('is-lit'); }, { threshold: 0.6, once: true });
      }
    }

    var num = PD.qs('.rv-score__num', rating);
    if (!num || PD.reducedMotion) return; // статичный блик из CSS

    var layout = PD.qs('.rv-layout', el) || el;
    var cur = 0.3, target = 0.3;
    var mode = 'scroll'; // scroll | pointer | sweep
    var watching = false;

    var loop = PD.loop(function () {
      var d = target - cur;
      cur += d * (mode === 'sweep' ? 0.075 : 0.12);
      if (Math.abs(d) < 0.002) {
        cur = target;
        if (mode === 'sweep') { mode = 'scroll'; target = fromScroll(); }
        else loop.stop();
      }
      num.style.setProperty('--g', cur.toFixed(4));
    });

    // Блик проходит цифры, пока блок прокручивается через экран
    function fromScroll() {
      var r = layout.getBoundingClientRect();
      var vh = window.innerHeight || 800;
      var p = PD.clamp((vh - r.top) / (vh + r.height), 0, 1);
      return -0.45 + p * 2.3;
    }
    function onScroll() {
      if (mode !== 'scroll') return;
      target = fromScroll();
      loop.start();
    }
    PD.inView(rating, function (vis) {
      if (vis === watching) return;
      watching = vis;
      if (vis) {
        window.addEventListener('scroll', onScroll, { passive: true });
        cur = target = fromScroll();
        num.style.setProperty('--g', cur.toFixed(4));
      } else {
        window.removeEventListener('scroll', onScroll);
        loop.stop();
      }
    });

    // Курсор как переносная лампа: блик идёт за ним
    rating.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = num.getBoundingClientRect();
      if (!r.width) return;
      mode = 'pointer';
      target = PD.clamp((e.clientX - r.left) / r.width, -0.35, 1.35);
      loop.start();
    });
    rating.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'mouse' || mode !== 'pointer') return;
      mode = 'scroll';
      target = fromScroll();
      loop.start();
    });
    // Касание: один проход блика по цифрам
    num.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      mode = 'sweep';
      cur = -0.4;
      target = 1.4;
      loop.start();
    });
  }

  /* ---------- Карусель ---------- */
  function initCarousel(el) {
    var root = PD.qs('[data-rv-carousel]', el);
    if (!root) return;
    var track = PD.qs('.rv-track', root);
    var slides = PD.qsa('.rv-slide', root);
    if (!track || !slides.length) return;
    var controls = PD.qs('.rv-controls', root);
    var prev = PD.qs('[data-rv-prev]', root);
    var next = PD.qs('[data-rv-next]', root);
    var progress = PD.qs('.rv-progress', root);
    var bar = PD.qs('.rv-progress__bar', root);
    var cards = PD.qsa('.rv-card', root);

    var pos = [], max = 0, barRoom = 0, raf = 0;

    function behavior() { return PD.reducedMotion ? 'auto' : 'smooth'; }

    function measure() {
      var base = slides[0].offsetLeft;
      max = Math.max(0, track.scrollWidth - track.clientWidth);
      pos = slides.map(function (s) { return Math.min(max, Math.max(0, s.offsetLeft - base)); });
      var scrollable = max > 4;
      root.classList.toggle('is-static', !scrollable);
      if (controls) controls.hidden = !scrollable;
      if (bar && progress && scrollable) {
        var ratio = PD.clamp(track.clientWidth / track.scrollWidth, 0.12, 1);
        bar.style.width = (ratio * 100).toFixed(2) + '%';
        barRoom = progress.clientWidth * (1 - ratio);
      }
      update();
    }

    function update() {
      raf = 0;
      var x = track.scrollLeft;
      setDisabled(prev, x <= 2);
      setDisabled(next, x >= max - 2);
      if (bar && max > 0) bar.style.transform = 'translateX(' + (PD.clamp(x / max, 0, 1) * barRoom).toFixed(1) + 'px)';
    }
    function setDisabled(btn, off) {
      if (!btn) return;
      // aria-disabled вместо disabled: фокус не теряется, когда кнопка доходит до края
      btn.setAttribute('aria-disabled', off ? 'true' : 'false');
    }

    function go(i) {
      i = PD.clamp(i, 0, pos.length - 1);
      track.scrollTo({ left: pos[i], behavior: behavior() });
    }
    function nearest(x) {
      var best = 0, d = Infinity;
      pos.forEach(function (p, i) { var dd = Math.abs(p - x); if (dd < d) { d = dd; best = i; } });
      return best;
    }
    function step(dir) {
      var x = track.scrollLeft, i;
      if (dir > 0) {
        for (i = 0; i < pos.length; i++) if (pos[i] > x + 4) return go(i);
      } else {
        for (i = pos.length - 1; i >= 0; i--) if (pos[i] < x - 4) return go(i);
      }
    }

    track.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
    if (prev) prev.addEventListener('click', function () { step(-1); });
    if (next) next.addEventListener('click', function () { step(1); });

    // Клавиши, когда фокус на самой ленте
    track.addEventListener('keydown', function (e) {
      if (e.target !== track || max <= 4) return;
      var k = e.key;
      if (k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); step(1); }
      else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); step(-1); }
      else if (k === 'Home') { e.preventDefault(); go(0); }
      else if (k === 'End') { e.preventDefault(); go(pos.length - 1); }
    });

    // Перетаскивание мышью (пальцем лента листается сама)
    var drag = null, justDragged = false;
    track.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0 || max <= 4) return;
      if (e.target.closest('button')) return;
      drag = { id: e.pointerId, x: e.clientX, left: track.scrollLeft, moved: false, lastX: e.clientX, lastT: performance.now(), v: 0 };
    });
    track.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved) {
        if (Math.abs(dx) < 6) return;
        drag.moved = true;
        try { track.setPointerCapture(e.pointerId); } catch (err) { /* нет захвата */ }
        track.classList.add('is-dragging');
      }
      var now = performance.now(), dt = now - drag.lastT;
      if (dt > 0) drag.v = 0.7 * ((e.clientX - drag.lastX) / dt) + 0.3 * drag.v;
      drag.lastX = e.clientX;
      drag.lastT = now;
      track.scrollLeft = drag.left - dx;
    });
    function endDrag(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var d = drag;
      drag = null;
      if (!d.moved) return;
      justDragged = true;
      setTimeout(function () { justDragged = false; }, 0);
      var i = nearest(track.scrollLeft - PD.clamp(d.v, -3, 3) * 220);
      go(i);
      // привязку включаем после докрутки, иначе браузер дёрнет ленту
      var done = function () {
        track.classList.remove('is-dragging');
        track.removeEventListener('scrollend', done);
        clearTimeout(timer);
      };
      var timer = setTimeout(done, PD.reducedMotion ? 0 : 650);
      if ('onscrollend' in window) track.addEventListener('scrollend', done);
    }
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    // после перетаскивания клик по ссылке или фото не срабатывает
    track.addEventListener('click', function (e) {
      if (justDragged) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    track.addEventListener('dragstart', function (e) { if (e.target.closest('a, img')) e.preventDefault(); });

    // Свет кромки карточки идёт за курсором
    if (!PD.isTouch) {
      var hoverCard = null, mx = 0, my = 0, hraf = 0;
      track.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse' || drag) return;
        hoverCard = e.target.closest('.rv-card');
        if (!hoverCard) return;
        var r = hoverCard.getBoundingClientRect();
        mx = e.clientX - r.left;
        my = e.clientY - r.top;
        if (!hraf) hraf = requestAnimationFrame(function () {
          hraf = 0;
          if (!hoverCard) return;
          hoverCard.style.setProperty('--mx', mx.toFixed(0) + 'px');
          hoverCard.style.setProperty('--my', my.toFixed(0) + 'px');
        });
      });
    }

    // «Читать полностью»: кнопка нужна только там, где текст действительно обрезан
    function checkClamp() {
      cards.forEach(function (card) {
        var text = PD.qs('.rv-card__text', card);
        var btn = PD.qs('.rv-card__more', card);
        if (!text || !btn || card.classList.contains('is-expanded')) return;
        btn.hidden = !(text.scrollHeight > text.clientHeight + 2);
      });
    }
    root.addEventListener('click', function (e) {
      var btn = e.target.closest('.rv-card__more');
      if (!btn) return;
      var card = btn.closest('.rv-card');
      var open = !card.classList.contains('is-expanded');
      card.classList.toggle('is-expanded', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? 'Свернуть' : 'Читать полностью';
      if (!open) checkClamp();
    });

    // Фото и видео к отзывам
    root.addEventListener('click', function (e) {
      var a = e.target.closest('[data-rv-photo]');
      if (!a || e.defaultPrevented) return;
      var links = PD.qsa('[data-rv-photo]', root);
      var items = links.map(function (l) {
        return {
          type: l.getAttribute('data-type') === 'video' ? 'video' : 'image',
          src: l.getAttribute('href'),
          poster: l.getAttribute('data-poster') || '',
          alt: l.getAttribute('data-alt') || '',
          caption: l.getAttribute('data-caption') || '',
          w: parseInt(l.getAttribute('data-w'), 10) || 0,
          h: parseInt(l.getAttribute('data-h'), 10) || 0
        };
      });
      var idx = Math.max(0, links.indexOf(a));
      e.preventDefault();
      if (PD.lightbox && typeof PD.lightbox.open === 'function') {
        try { PD.lightbox.open(items, idx); return; } catch (err) { console.error('[reviews] lightbox', err); }
      }
      openModal(items[idx]);
    });

    function openModal(it) {
      if (!it || !PD.modal) { window.open(it && it.src, '_blank', 'noopener'); return; }
      var media = it.type === 'video'
        ? PD.el('video', { class: 'rv-modal__media', src: it.src, poster: it.poster || null, controls: true, playsinline: true, preload: 'metadata' })
        : PD.el('img', { class: 'rv-modal__media', src: it.src, alt: it.alt, width: it.w || null, height: it.h || null, decoding: 'async' });
      var fig = PD.el('figure', { class: 'rv-modal__fig' }, [media, it.caption ? PD.el('figcaption', { class: 'rv-modal__cap', text: it.caption }) : null]);
      PD.modal.open({ content: fig, label: it.caption || it.alt || 'Фото к отзыву', className: 'rv-modal' });
    }

    // Размеры: при изменении окна, после загрузки шрифтов
    var rto = 0;
    function relayout() {
      clearTimeout(rto);
      rto = setTimeout(function () { measure(); checkClamp(); }, 120);
    }
    if ('ResizeObserver' in window) {
      new ResizeObserver(relayout).observe(track);
    } else {
      window.addEventListener('resize', relayout);
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
    measure();
    checkClamp();
  }

  /* ---------- Заглушка виджета: блик по силуэту ленты, только когда видна ---------- */
  function initWidget(el) {
    var skel = PD.qs('.rv-skel', el);
    if (!skel || PD.reducedMotion) return;
    PD.inView(skel, function (vis) { skel.classList.toggle('is-on', vis); });
  }
})();

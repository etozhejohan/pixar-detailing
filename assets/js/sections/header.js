/* =====================================================================
   Шапка (A02): прозрачная над первым экраном и панель после прокрутки,
   скрытие при прокрутке вниз, полоса прогресса, подсветка текущего
   раздела, блик на нижней кромке, включение LED-знака после загрузки,
   мобильное меню (ловушка фокуса, Esc, блокировка прокрутки).
   События для других блоков: pd:menu {open}, pd:header {hidden}.
   ===================================================================== */
(function () {
  'use strict';
  var PD = window.PD;
  if (!PD || typeof PD.section !== 'function') return;

  PD.section('header', function (header) {
    var doc = document;
    var root = doc.documentElement;
    var win = window;

    var bar = PD.qs('.site-header__bar', header);
    var fill = PD.qs('.site-header__progress-fill', header);
    var tip = PD.qs('.site-header__progress-tip', header);
    var glint = PD.qs('.site-header__glint', header);
    var nav = PD.qs('.site-nav', header);
    var marker = PD.qs('.site-nav__marker', header);
    var burger = PD.qs('.burger', header);
    var burgerLabel = burger ? PD.qs('.burger__label', burger) : null;
    var menu = PD.qs('#site-menu', header);
    var isHome = header.getAttribute('data-page') === 'home';

    function mq(q) {
      try { return win.matchMedia(q); } catch (e) { return { matches: false }; }
    }
    var mqDesk = mq('(min-width: 960px)');
    var finePointer = !PD.isTouch && mq('(hover: hover)').matches;

    var st = { lastY: 0, solid: null, hidden: false, menu: false, focus: false, hold: 0 };
    var docH = 1;
    var vw = win.innerWidth || 1;
    var ticking = false;

    function scrollY() { return Math.max(0, win.scrollY || win.pageYOffset || 0); }
    function measure() {
      vw = root.clientWidth || win.innerWidth || 1;
      docH = Math.max(1, root.scrollHeight - win.innerHeight);
    }

    /* ---------- Состояния панели ---------- */
    function setSolid(v) {
      if (v === st.solid) return;
      st.solid = v;
      header.classList.toggle('is-solid', v);
    }
    function setHidden(v) {
      if (v === st.hidden) return;
      st.hidden = v;
      header.classList.toggle('is-hidden', v);
      PD.emit('header', { hidden: v });
    }

    function update() {
      ticking = false;
      var y = scrollY();
      var now = Date.now();
      var p = Math.min(1, y / docH);
      if (fill) fill.style.transform = 'scaleX(' + p.toFixed(4) + ')';
      if (tip) {
        tip.style.transform = 'translate3d(' + (p * vw).toFixed(1) + 'px,0,0)';
        tip.classList.toggle('is-on', p > 0.004 && p < 0.996);
      }
      setSolid(y > 24);
      if (now < st.hold) st.hold = Math.max(st.hold, now + 180); // плавная прокрутка после клика по разделу
      var dy = y - st.lastY;
      if (st.menu || st.focus || y < 140 || now < st.hold) {
        setHidden(false);
        st.lastY = y;
      } else if (Math.abs(dy) > 8) {
        setHidden(dy > 0);
        st.lastY = y;
      }
    }
    function onScroll() {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }

    /* ---------- Текущий раздел ---------- */
    var links = PD.qsa('[data-nav]', header);
    var targets = [];
    var active = '';
    var hoverId = '';
    var inBand = {};
    var markerShown = false;
    var pointerIn = false;

    if (isHome) {
      var seen = {};
      links.forEach(function (l) {
        var id = l.getAttribute('data-nav');
        if (seen[id]) return;
        seen[id] = true;
        var t = doc.getElementById(id);
        if (t) targets.push(t);
      });
      // порядок блоков задаёт админка, поэтому сортируем по положению в документе
      targets.sort(function (a, b) { return (a.compareDocumentPosition(b) & 4) ? -1 : 1; });
    }

    function placeMarker() {
      if (!marker || !nav) return;
      var id = hoverId || active;
      var link = id ? PD.qs('.site-nav__link[data-nav="' + id + '"]', nav) : null;
      if (!link || !mqDesk.matches) {
        marker.classList.remove('is-on');
        markerShown = false;
        return;
      }
      var text = PD.qs('.site-nav__text', link) || link;
      var x = text.offsetLeft;
      var w = text.offsetWidth;
      var tf = 'translate3d(' + x + 'px,0,0)';
      if (!markerShown) {
        marker.classList.add('is-instant');
        marker.style.transform = tf;
        marker.style.width = w + 'px';
        void marker.offsetWidth;
        marker.classList.remove('is-instant');
      } else {
        marker.style.transform = tf;
        marker.style.width = w + 'px';
      }
      marker.classList.add('is-on');
      markerShown = true;
    }

    function setActive(id) {
      if (id === active) return;
      active = id;
      links.forEach(function (l) {
        if (id && l.getAttribute('data-nav') === id) l.setAttribute('aria-current', 'true');
        else l.removeAttribute('aria-current');
      });
      placeMarker();
      glintRest();
    }

    if (targets.length && 'IntersectionObserver' in win) {
      // узкая полоса на 40% высоты экрана: активен раздел, который её пересекает
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { inBand[en.target.id] = en.isIntersecting; });
        var id = '';
        for (var i = targets.length - 1; i >= 0; i--) {
          if (inBand[targets[i].id]) { id = targets[i].id; break; }
        }
        setActive(id);
      }, { rootMargin: '-38% 0px -58% 0px', threshold: 0 });
      targets.forEach(function (t) { spy.observe(t); });
    }

    if (nav && finePointer) {
      PD.qsa('.site-nav__link', nav).forEach(function (l) {
        l.addEventListener('mouseenter', function () { hoverId = l.getAttribute('data-nav') || ''; placeMarker(); });
      });
      nav.addEventListener('mouseleave', function () { hoverId = ''; placeMarker(); });
    }

    /* ---------- Блик на нижней кромке: за курсором или под текущим разделом ---------- */
    var glintX = -9999;
    var glintTarget = 0;
    var glintRaf = 0;
    function setGlint(x) {
      if (!glint) return;
      x = Math.round(x);
      if (Math.abs(x - glintX) < 2) return;
      glintX = x;
      glint.style.transform = 'translate3d(' + x + 'px,0,0)';
    }
    function glintRest() {
      if (!glint || pointerIn) return;
      var link = active && nav && mqDesk.matches ? PD.qs('.site-nav__link[data-nav="' + active + '"]', nav) : null;
      if (link) {
        var r = link.getBoundingClientRect();
        setGlint(r.left + r.width / 2);
      } else {
        setGlint(vw * 0.5);
      }
    }
    if (glint && bar && finePointer && !PD.reducedMotion) {
      bar.addEventListener('pointermove', function (e) {
        pointerIn = true;
        glintTarget = e.clientX;
        if (!glintRaf) {
          glintRaf = requestAnimationFrame(function () { glintRaf = 0; setGlint(glintTarget); });
        }
      }, { passive: true });
      bar.addEventListener('pointerleave', function () { pointerIn = false; glintRest(); });
    }

    /* ---------- LED-знак «включается» после прелоадера ---------- */
    var booted = false;
    function boot() {
      if (booted) return;
      booted = true;
      if (PD.reducedMotion) return;
      header.classList.add('is-booting');
      setTimeout(function () { header.classList.remove('is-booting'); }, 2400);
    }
    PD.listen('preloader:done', boot);
    (function waitPreloader() {
      var pre = doc.querySelector('[data-section="preloader"], .preloader, #preloader');
      function shown(el) {
        if (!el || !el.isConnected || el.hidden) return false;
        var cs = win.getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
      }
      if (!shown(pre)) { setTimeout(boot, 200); return; }
      var mo = null;
      var fallback = setTimeout(boot, 6000);
      function check() {
        if (shown(pre)) return;
        if (mo) mo.disconnect();
        clearTimeout(fallback);
        pre.removeEventListener('transitionend', check);
        pre.removeEventListener('animationend', check);
        setTimeout(boot, 60);
      }
      if ('MutationObserver' in win) {
        mo = new MutationObserver(check);
        mo.observe(pre, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
        if (pre.parentNode) mo.observe(pre.parentNode, { childList: true });
      }
      pre.addEventListener('transitionend', check);
      pre.addEventListener('animationend', check);
    })();

    /* ---------- Фокус с клавиатуры внутри шапки: не прятать ---------- */
    header.addEventListener('focusin', function (e) {
      var keyboard = true;
      try { keyboard = e.target.matches(':focus-visible'); } catch (x) { /* старый браузер */ }
      if (keyboard || st.menu) { st.focus = true; setHidden(false); }
    });
    header.addEventListener('focusout', function (e) {
      if (!e.relatedTarget || !header.contains(e.relatedTarget)) st.focus = false;
    });

    /* ---------- Мобильное меню ---------- */
    var closeTimer = 0;
    var inerted = [];
    var FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

    function setInert(on) {
      if (on) {
        ['#main', '#footer', '#fab'].forEach(function (sel) {
          var el = doc.querySelector(sel);
          if (el && !el.hasAttribute('inert')) { el.setAttribute('inert', ''); inerted.push(el); }
        });
      } else {
        inerted.forEach(function (el) { el.removeAttribute('inert'); });
        inerted = [];
      }
    }
    function focusables() {
      return PD.qsa(FOCUSABLE, header).filter(function (el) {
        return el.getClientRects().length > 0 && win.getComputedStyle(el).visibility !== 'hidden';
      });
    }
    function onKey(e) {
      if (!st.menu) return;
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        closeMenu(true);
        return;
      }
      if (e.key !== 'Tab') return;
      var items = focusables();
      if (!items.length) return;
      var first = items[0];
      var last = items[items.length - 1];
      var cur = doc.activeElement;
      if (!header.contains(cur)) { e.preventDefault(); first.focus(); return; }
      if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
    }

    function openMenu() {
      if (st.menu || !menu || !burger) return;
      st.menu = true;
      clearTimeout(closeTimer);
      menu.hidden = false;
      var sc = PD.qs('.m-menu__scroll', menu);
      if (sc) sc.scrollTop = 0;
      void menu.offsetWidth; // переход начинается из закрытого состояния
      header.classList.add('is-menu-open');
      burger.setAttribute('aria-expanded', 'true');
      if (burgerLabel) burgerLabel.textContent = 'Закрыть меню';
      root.classList.add('is-locked');
      setInert(true);
      setHidden(false);
      doc.addEventListener('keydown', onKey, true);
      PD.emit('menu', { open: true });
      setTimeout(function () {
        if (!st.menu) return;
        var first = PD.qs('.m-menu__link', menu) || PD.qs('a[href]', menu);
        if (first) {
          try { first.focus({ preventScroll: true }); } catch (x) { first.focus(); }
        }
      }, 90);
    }

    function closeMenu(returnFocus) {
      if (!st.menu) return;
      st.menu = false;
      header.classList.remove('is-menu-open');
      burger.setAttribute('aria-expanded', 'false');
      if (burgerLabel) burgerLabel.textContent = 'Открыть меню';
      if (!doc.querySelector('.pd-modal')) root.classList.remove('is-locked');
      setInert(false);
      doc.removeEventListener('keydown', onKey, true);
      PD.emit('menu', { open: false });
      clearTimeout(closeTimer);
      closeTimer = setTimeout(function () { if (!st.menu) menu.hidden = true; }, PD.reducedMotion ? 0 : 560);
      if (returnFocus) {
        try { burger.focus({ preventScroll: true }); } catch (x) { burger.focus(); }
      }
      st.lastY = scrollY();
    }

    if (burger && menu) {
      burger.addEventListener('click', function () {
        if (st.menu) closeMenu(false); else openMenu();
      });
    }

    // Клик по ссылке на раздел: шапка не прячется, пока страница плавно едет; меню закрывается
    header.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      var href = a.getAttribute('href') || '';
      var inPage = href.charAt(0) === '#';
      if (inPage) {
        st.hold = Date.now() + 900;
        setHidden(false);
      }
      if (st.menu && menu && menu.contains(a) && (inPage || href.indexOf('tel:') === 0)) closeMenu(false);
    });

    /* ---------- Размеры и подписки ---------- */
    function onMq() {
      if (mqDesk.matches && st.menu) closeMenu(false);
      measure();
      placeMarker();
      glintRest();
    }
    if (mqDesk.addEventListener) mqDesk.addEventListener('change', onMq);
    else if (mqDesk.addListener) mqDesk.addListener(onMq);

    var resizeT = 0;
    win.addEventListener('resize', function () {
      clearTimeout(resizeT);
      resizeT = setTimeout(function () { measure(); placeMarker(); glintRest(); onScroll(); }, 120);
    }, { passive: true });
    if ('ResizeObserver' in win) {
      try { new ResizeObserver(function () { measure(); onScroll(); }).observe(doc.body); } catch (x) { /* нет поддержки */ }
    }
    if (doc.fonts && doc.fonts.ready) {
      doc.fonts.ready.then(function () { placeMarker(); glintRest(); }).catch(function () {});
    }
    win.addEventListener('pageshow', function () { measure(); onScroll(); });

    measure();
    st.lastY = scrollY();
    update();
    glintRest();
    win.addEventListener('scroll', onScroll, { passive: true });
  });
})();

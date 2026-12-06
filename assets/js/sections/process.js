/* =====================================================================
   «Как проходит работа»: световая линия рисуется прокруткой.
   Линия подходит к шестигранной лампе, обегает её контур сразу с двух сторон,
   лампа загорается, затем проявляется текст шага. Свет только включается
   и не гаснет при прокрутке назад, чтобы текст не пропадал.
   Без JS и при уменьшении движения CSS показывает всё включённым.
   ===================================================================== */
(function () {
  'use strict';
  var PD = window.PD;
  if (!PD || !PD.section) return;

  var NS = 'http://www.w3.org/2000/svg';
  var LAYERS = [
    { name: 'wide', width: 12 },
    { name: 'glow', width: 4.5 },
    { name: 'core', width: 1.75 }
  ];
  var MAX_SPEED = 2.4;  // px/мс: свет не «телепортируется» при резкой прокрутке
  var MIN_SPEED = 0.2;  // px/мс: хвост анимации не тянется
  var TAU = 170;        // мс: сглаживание за прокруткой

  function svgEl(tag, attrs) {
    var node = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }
  function dist(a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1];
    return Math.sqrt(dx * dx + dy * dy);
  }
  function toD(pts) {
    var d = '';
    for (var i = 0; i < pts.length; i++) d += (i ? 'L' : 'M') + pts[i][0].toFixed(2) + ' ' + pts[i][1].toFixed(2);
    return d;
  }

  PD.section('process', function (el) {
    var track = PD.qs('.process__track', el);
    var steps = track ? PD.qsa('.process__step', track) : [];
    if (!steps.length || PD.reducedMotion) return; // статичное «всё горит» из CSS
    var lamps = steps.map(function (s) { return PD.qs('.process__lamp', s); });
    if (lamps.some(function (l) { return !l; })) return;

    /* ---------- световой слой ---------- */
    var light = PD.el('div', { class: 'process__light', 'aria-hidden': 'true' });
    var svg = svgEl('svg', { class: 'process__svg', focusable: 'false' });
    var defs = svgEl('defs');
    var grads = ['led', 'ice'].map(function (tone) {
      var g = svgEl('linearGradient', { id: 'process-fade-' + tone, gradientUnits: 'userSpaceOnUse' });
      var stops = [0, 1, 1, 0].map(function (op) {
        var s = svgEl('stop', { class: 'process__stop--' + tone, offset: '0', 'stop-opacity': String(op) });
        g.appendChild(s);
        return s;
      });
      defs.appendChild(g);
      return { g: g, stops: stops };
    });
    svg.appendChild(defs);
    var layers = LAYERS.filter(function (L) { return !(PD.lowPower && L.name === 'wide'); }).map(function (L) {
      var g = svgEl('g', { class: 'process__beam process__beam--' + L.name });
      var main = svgEl('path', { 'stroke-width': String(L.width) });
      g.appendChild(main);
      svg.appendChild(g);
      return { g: g, main: main, halves: [], width: L.width, pad: L.width / 2 };
    });
    var spark = PD.el('span', { class: 'process__spark' }, [PD.el('span', { class: 'process__spill' })]);
    light.appendChild(svg);
    light.appendChild(spark);
    track.appendChild(light);

    /* ---------- геометрия ---------- */
    var horizontal = true;
    var pts = [], lens = [], total = 0, nodes = [], startA = 0, endA = 0;
    var drawn = 0, target = 0, complete = false, sparkLive = false, inview = false;

    function axisOf(p) { return horizontal ? p[0] : p[1]; }

    function build() {
      var lr = light.getBoundingClientRect();
      var W = Math.max(1, lr.width), H = Math.max(1, lr.height);
      svg.setAttribute('width', W.toFixed(1));
      svg.setAttribute('height', H.toFixed(1));
      svg.setAttribute('viewBox', '0 0 ' + W.toFixed(1) + ' ' + H.toFixed(1));
      horizontal = getComputedStyle(track).getPropertyValue('--process-axis').trim() !== 'y';

      var rects = lamps.map(function (l) {
        var r = l.getBoundingClientRect();
        return { x: r.left - lr.left, y: r.top - lr.top, w: r.width, h: r.height };
      });
      var info = [];
      pts = [];
      if (horizontal) {
        // шестигранник с плоским верхом: линия входит в левую вершину, выходит из правой
        var cy = rects[0].y + rects[0].h / 2;
        pts.push([0, cy]);
        rects.forEach(function (r) {
          var c = r.y + r.h / 2, entry = [r.x, c], exit = [r.x + r.w, c];
          pts.push(entry);
          var iE = pts.length - 1;
          pts.push([r.x + r.w * 0.25, r.y + r.h], [r.x + r.w * 0.75, r.y + r.h], exit);
          info.push({ iE: iE, iX: pts.length - 1, other: [entry, [r.x + r.w * 0.25, r.y], [r.x + r.w * 0.75, r.y], exit] });
        });
        pts.push([W, cy]);
      } else {
        // вертикальная дорожка: шестигранник с острым верхом, линия идёт сверху вниз
        var cx = rects[0].x + rects[0].w / 2;
        var tr = track.getBoundingClientRect();
        pts.push([cx, Math.max(0, rects[0].y - rects[0].h * 0.75)]);
        rects.forEach(function (r) {
          var entry = [cx, r.y], exit = [cx, r.y + r.h];
          pts.push(entry);
          var iE = pts.length - 1;
          pts.push([r.x + r.w, r.y + r.h * 0.25], [r.x + r.w, r.y + r.h * 0.75], exit);
          info.push({ iE: iE, iX: pts.length - 1, other: [entry, [r.x, r.y + r.h * 0.25], [r.x, r.y + r.h * 0.75], exit] });
        });
        pts.push([cx, Math.max(pts[pts.length - 1][1] + 1, tr.bottom - lr.top)]);
      }

      lens = [0];
      for (var i = 1; i < pts.length; i++) lens.push(lens[i - 1] + dist(pts[i - 1], pts[i]));
      total = lens[lens.length - 1];
      startA = axisOf(pts[0]);
      endA = axisOf(pts[pts.length - 1]);
      nodes = info.map(function (n) {
        return { entry: lens[n.iE], exit: lens[n.iX], half: lens[n.iX] - lens[n.iE], d: toD(n.other) };
      });

      var dMain = toD(pts);
      layers.forEach(function (L) {
        L.main.setAttribute('d', dMain);
        L.main.style.strokeDasharray = total.toFixed(2) + ' ' + (total + 64).toFixed(2);
        nodes.forEach(function (n, k) {
          var p = L.halves[k];
          if (!p) {
            p = svgEl('path', { 'stroke-width': String(L.width) });
            L.g.appendChild(p);
            L.halves[k] = p;
          }
          p.setAttribute('d', n.d);
          p.style.strokeDasharray = n.half.toFixed(2) + ' ' + (n.half + 64).toFixed(2);
        });
      });

      // плавное появление линии из темноты и уход в темноту по краям
      var span = (endA - startA) || 1;
      var a1 = axisOf(pts[info[0].iE]) - startA;
      var o1 = PD.clamp(a1 / span, 0, 0.45);
      var o2 = horizontal ? 1 - o1 : PD.clamp((span - 48) / span, o1, 1);
      grads.forEach(function (G) {
        G.g.setAttribute('x1', horizontal ? startA : 0);
        G.g.setAttribute('x2', horizontal ? endA : 0);
        G.g.setAttribute('y1', horizontal ? 0 : startA);
        G.g.setAttribute('y2', horizontal ? 0 : endA);
        G.stops[1].setAttribute('offset', o1.toFixed(4));
        G.stops[2].setAttribute('offset', o2.toFixed(4));
        G.stops[3].setAttribute('offset', '1');
      });
    }

    function lengthAtAxis(a) {
      if (a <= startA) return 0;
      if (a >= endA) return total;
      for (var i = 1; i < pts.length; i++) {
        var a0 = axisOf(pts[i - 1]), a1 = axisOf(pts[i]);
        if (a <= a1) {
          var t = a1 > a0 ? (a - a0) / (a1 - a0) : 1;
          return lens[i - 1] + t * (lens[i] - lens[i - 1]);
        }
      }
      return total;
    }

    function pointAt(len) {
      if (len <= 0) return pts[0];
      for (var i = 1; i < lens.length; i++) {
        if (len <= lens[i]) {
          var seg = (lens[i] - lens[i - 1]) || 1, t = (len - lens[i - 1]) / seg;
          return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
        }
      }
      return pts[pts.length - 1];
    }

    /* Сколько линии должно гореть при текущей прокрутке */
    function measure() {
      var vh = window.innerHeight || document.documentElement.clientHeight || 800;
      if (horizontal) {
        var tr = track.getBoundingClientRect();
        var p = PD.clamp((vh * 0.86 - tr.top) / (vh * 0.5), 0, 1);
        return lengthAtAxis(startA + p * (endA - startA));
      }
      // вертикально: конец линии идёт за «линией чтения» на 70 % высоты экрана
      return lengthAtAxis(vh * 0.7 - light.getBoundingClientRect().top);
    }

    function render() {
      for (var l = 0; l < layers.length; l++) {
        var L = layers[l];
        L.main.style.strokeDashoffset = (total - drawn + L.pad).toFixed(2);
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i], d = PD.clamp(drawn - n.entry, 0, n.half);
          L.halves[i].style.strokeDashoffset = (n.half - d + L.pad).toFixed(2);
        }
      }
      var p = pointAt(drawn);
      spark.style.transform = 'translate3d(' + p[0].toFixed(1) + 'px,' + p[1].toFixed(1) + 'px,0)';
      var live = drawn > 0.5 && drawn < total - 0.5;
      if (live !== sparkLive) {
        sparkLive = live;
        spark.classList.toggle('is-live', live);
      }
      for (var j = 0; j < nodes.length; j++) {
        if (drawn >= nodes[j].exit - 0.5 && !steps[j].classList.contains('is-on')) steps[j].classList.add('is-on');
      }
    }

    var loop = PD.loop(function (t, dt) {
      var diff = target - drawn;
      if (diff <= 0.5) {
        drawn = target;
        render();
        loop.stop();
        if (drawn >= total - 0.5) finish();
        return;
      }
      var step = diff * (1 - Math.exp(-dt / TAU));
      step = Math.min(step, MAX_SPEED * dt);
      step = Math.max(step, Math.min(diff, MIN_SPEED * dt));
      drawn += step;
      render();
    });

    function update() {
      if (complete || !inview) return;
      var t = measure();
      if (t > target) target = t;
      if (target > drawn + 0.5) loop.start();
    }

    var ticking = false;
    function onScroll() {
      if (ticking || complete) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; update(); });
    }
    var offScroll = PD.on(window, 'scroll', onScroll, { passive: true });

    function finish() {
      if (complete) return;
      complete = true;
      loop.stop();
      drawn = target = total;
      render();
      el.classList.add('is-complete');
      offScroll();
    }

    /* Пересчёт при изменении размеров (шрифты, поворот экрана, смена раскладки) */
    var rafResize = 0;
    function relayout() {
      cancelAnimationFrame(rafResize);
      rafResize = requestAnimationFrame(function () {
        var frac = total ? drawn / total : 0;
        build();
        if (complete) {
          drawn = target = total;
        } else {
          var floor = 0;
          steps.forEach(function (s, i) { if (s.classList.contains('is-on')) floor = nodes[i].exit; });
          drawn = Math.min(total, Math.max(frac * total, floor));
          target = Math.max(target > total ? total : target, drawn);
        }
        render();
        update();
      });
    }
    if ('ResizeObserver' in window) {
      try { new ResizeObserver(relayout).observe(track); } catch (e) { /* старый браузер */ }
    }
    PD.on(window, 'resize', relayout, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout).catch(function () {});

    PD.listen('motion', function (d) { if (d.reduced) finish(); });

    /* ---------- старт ---------- */
    el.classList.add('is-armed');
    build();
    render();
    if (track.getBoundingClientRect().bottom < 0) {
      finish(); // блок уже выше экрана (переход по ссылке ниже): просто включаем свет
    }
    PD.inView(el, function (vis) {
      inview = vis;
      if (vis) { update(); return; }
      loop.stop();
      if (!complete && track.getBoundingClientRect().bottom < 0) finish();
    }, { rootMargin: '10% 0px 10% 0px' });
  });
})();

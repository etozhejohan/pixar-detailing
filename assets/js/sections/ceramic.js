/* =====================================================================
   Pixar Detailing: блок «Керамика: капли скатываются сами» (A07).

   Капот на <canvas>: глянцевый тёмно-синий лак с отражением ламп студии
   и сотни капель, как на свежей керамике.
   - Капля: тёмное тело, внутри перевёрнутое и уменьшенное отражение
     ламп (паттерн фона с отрицательным масштабом), блик, светлая кромка
     со стороны света, мягкая контактная тень и каустика с другой стороны.
   - Физика: капот наклонён, мелкие капли держатся и изредка
     подползают, крупные разгоняются и скатываются, оставляя мокрый след.
     Касаясь, капли сливаются с сохранением площади (пространственный хеш).
   - Курсор или палец работает как воздушный нож: сдувает капли с лака.
     Щелчок или касание брызгает новые капли. Когда капот почти сухой,
     идёт тихий дождь и за 6–8 секунд снова покрывает его каплями.
   - Цикл работает только пока блок на экране (PD.inView + PD.loop).
   - prefers-reduced-motion: один статичный кадр.
   ===================================================================== */
(function () {
  'use strict';
  var PD = window.PD;
  if (!PD || typeof PD.section !== 'function') return;

  var TAU = Math.PI * 2;
  var EXT = 1.62;                  // половина спрайта в радиусах капли: тень и каустика выходят за край
  var LIGHT = unit(-0.5, -0.866);  // направление на свет (лампы сверху слева)
  var REFR = -0.56;                // масштаб «линзы»: минус = перевёрнуто, меньше 1 = уменьшено

  function unit(x, y) { var l = Math.sqrt(x * x + y * y) || 1; return [x / l, y / l]; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function mk(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }
  function readColor(name, fb) {
    var v = '';
    try { v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); } catch (e) { v = ''; }
    var m = /^#([0-9a-f]{6})$/i.exec(v);
    if (!m) {
      var s = /^#([0-9a-f]{3})$/i.exec(v);
      if (s) m = [0, s[1][0] + s[1][0] + s[1][1] + s[1][1] + s[1][2] + s[1][2]];
    }
    if (!m) return fb;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (+a).toFixed(3) + ')'; }
  function mix(a, b, t) {
    return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
  }

  function Drop() {
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.r = 0;
    this.lx = 0; this.ly = 0;          // позиция в прошлом кадре (для следа)
    this.free = 0;                     // >0: сорвана воздухом и катится
    this.delay = 0;                    // ещё летит (брызги, дождь)
    this.land = 1; this.ld = 0.25;     // анимация приземления 0..1 и её длительность
    this.wob = 0; this.ph = 0;         // дрожание после слияния
    this.ct = 0; this.cv = 0;          // «прилип-сорвался»: таймер и скорость подползания
    this.seed = 0; this.acc = 0; this.dep = 60;
    this.ring = false;
    this.m0 = 1; this.m1 = 0; this.m2 = 0; this.m3 = 1; this.k = 0; this.lv = null; this.al = 1; this.on = false;
  }

  PD.section('ceramic', function (root) {
    var canvas = root.querySelector('.ceramic__canvas');
    var panel = root.querySelector('.ceramic__panel');
    if (!canvas || !panel || !canvas.getContext) return;
    var ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    var C = {
      ink: readColor('--c-ink', [7, 11, 18]),
      p1: readColor('--c-paint-1', [12, 18, 29]),
      p2: readColor('--c-paint-2', [17, 26, 40]),
      p3: readColor('--c-paint-3', [26, 38, 56]),
      led: readColor('--c-led', [234, 242, 255]),
      ice: readColor('--c-ice', [143, 216, 255])
    };

    var reduced = !!PD.reducedMotion;
    var touch = !!PD.isTouch;
    var low = !!PD.lowPower;

    /* ---------- Состояние ---------- */
    var W = 0, H = 0, DPR = 1, SC = 1, P = 26;   // P: запас фона для параллакса отражений
    var cutX = 0, cutY = 0;                      // скос угла панели (из CSS)
    var R_PIN = 13, R_SLIDE = 19, G = 430, AIR = 5800, R_AIR = 84;
    var cap = 300, target = 300, baseArea = 1, area = 0;
    var bg = mk(1, 1), bgx = bg.getContext('2d');
    var tr = mk(1, 1), trx = tr.getContext('2d'), TRS = 1;
    var rf = mk(1, 1), rfx = rf.getContext('2d'), RS = 1;   // источник преломления: фон с усиленными лампами, пол-разрешения
    var pat = null, canRefract = false, PM = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    var levels = [], levelsDpr = 0;
    var drops = [], pool = [];
    var head = null, nxt = null;
    var now = 0, lastUser = -100, raining = false, rainRate = 0, rainAcc = 0, fadeAcc = 0;
    var offX = 0, offY = 0, lightA = 0;
    var docTop = 0, docTopAt = -10;
    var mists = [], rings = [];
    var visible = false, visibleAt = 0, ready = false, moved = 0, played = false;
    var pointer = { on: false, down: false, type: '', x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, t: 0, R: 84, downX: 0, downY: 0, downT: 0, travel: 0 };
    var ghost = { on: false, done: false, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, t: 0, dur: 2.1, R: 84, glow: 0 };

    /* ---------- Размеры ---------- */
    function measureCut() {
      var probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;left:0;top:0;width:var(--cer-cut-x,0px);height:var(--cer-cut-y,0px);visibility:hidden;pointer-events:none';
      panel.appendChild(probe);
      cutX = probe.offsetWidth || 0;
      cutY = probe.offsetHeight || 0;
      panel.removeChild(probe);
    }
    function measureTop() {
      var rect = panel.getBoundingClientRect();
      docTop = rect.top + (window.pageYOffset || 0);
      docTopAt = now;
    }

    function setSize() {
      var w = panel.clientWidth, h = panel.clientHeight;
      if (w < 20 || h < 20) return false;
      var oldW = W, oldH = H;
      W = w; H = h;
      DPR = clamp(Math.min(PD.dpr || 1, Math.sqrt(3.6e6 / (W * H))), 0.75, 2);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      cap = Math.round((touch || W < 640 ? 140 : 350) * (low ? 0.62 : 1));
      target = Math.max(36, Math.min(cap, Math.round((W * H) / 1500)));
      // размер капель подстраивается так, чтобы плотность «бисера» была одинаковой при любом лимите
      SC = clamp(Math.sqrt((W * H) / target / 1750), 0.7, 1.3);
      R_PIN = 13 * SC;
      R_SLIDE = 19 * SC;
      R_AIR = (touch ? 70 : 92) * clamp(SC, 0.86, 1.1);
      pointer.R = R_AIR; ghost.R = R_AIR * 1.05;
      measureCut();
      measureTop();
      renderPaint();
      if (levelsDpr !== DPR) { buildSprites(); levelsDpr = DPR; }
      TRS = Math.min(DPR, 1.5);
      tr.width = Math.max(1, Math.round(W * TRS));
      tr.height = Math.max(1, Math.round(H * TRS));
      if (oldW && drops.length && (oldW !== W || oldH !== H)) {
        var kx = W / oldW, ky = H / oldH;
        for (var i = 0; i < drops.length; i++) {
          var d = drops[i];
          d.x *= kx; d.y *= ky; d.lx = d.x; d.ly = d.y;
        }
      }
      return true;
    }

    /* ---------- Лак: фон с отражениями ламп (рисуется один раз на размер) ---------- */
    var BAND = unit(0.47, -0.88);   // направление световых полос (снизу слева вверх направо)
    var bands = [];
    function renderPaint() {
      var w = W + 2 * P, h = H + 2 * P;
      bg.width = Math.max(1, Math.round(w * DPR));
      bg.height = Math.max(1, Math.round(h * DPR));
      var g = bgx;
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;

      // 1. Основа: глубокий синий графит, к дальнему краю светлее (там отражается стена студии)
      var lin = g.createLinearGradient(0, 0, 0, h);
      lin.addColorStop(0, rgba(mix(C.p3, C.ice, 0.16), 1));
      lin.addColorStop(0.14, rgba(mix(C.p3, C.ice, 0.05), 1));
      lin.addColorStop(0.45, rgba(C.p2, 1));
      lin.addColorStop(0.8, rgba(mix(C.p1, C.ink, 0.35), 1));
      lin.addColorStop(1, rgba(C.ink, 1));
      g.fillStyle = lin;
      g.fillRect(0, 0, w, h);

      // 2. Выпуклость капота: широкий мягкий рефлекс
      g.save();
      g.translate(w * 0.34, h * 0.18);
      g.scale(1.8, 1);
      var rg = g.createRadialGradient(0, 0, 0, 0, 0, h * 0.6);
      rg.addColorStop(0, rgba(C.ice, 0.07));
      rg.addColorStop(0.5, rgba(C.ice, 0.025));
      rg.addColorStop(1, rgba(C.ice, 0));
      g.fillStyle = rg;
      g.fillRect(-w, -h, w * 2, h * 2);
      g.restore();

      // 3. Отражения ламп студии: широкий софтбокс, двойная LED-трубка, второй софтбокс
      var s = Math.min(w, 1400) / 1000;
      bands = [
        { x: w * 0.27, y: h * 0.5, half: 120 * s, a: 0.17, core: 0, col: mix(C.ice, C.led, 0.35) },
        { x: w * 0.27 + 104 * s, y: h * 0.5, half: 1.6, a: 0.9, core: 1, col: C.led },
        { x: w * 0.27 + 118 * s, y: h * 0.5, half: 0.9, a: 0.5, core: 1, col: C.led },
        { x: w * 0.8, y: h * 0.5, half: 70 * s, a: 0.085, core: 0, col: C.ice },
        { x: w * 0.8 - 58 * s, y: h * 0.5, half: 0.8, a: 0.35, core: 1, col: C.led }
      ];
      var env = mk(w * DPR, h * DPR), ex = env.getContext('2d');
      ex.setTransform(DPR, 0, 0, DPR, 0, 0);
      for (var i = 0; i < bands.length; i++) drawBand(ex, bands[i], w, h);
      // полоса у дальнего края: стена студии
      var hz = ex.createLinearGradient(0, 0, 0, h * 0.3);
      hz.addColorStop(0, rgba(C.ice, 0.14));
      hz.addColorStop(1, rgba(C.ice, 0));
      ex.fillStyle = hz;
      ex.fillRect(0, 0, w, h * 0.3);
      // яркость отражения: у дальнего края сильнее (френель), у ближнего слабее
      ex.setTransform(1, 0, 0, 1, 0, 0);
      ex.globalCompositeOperation = 'destination-in';
      var fr = ex.createLinearGradient(0, 0, 0, env.height);
      fr.addColorStop(0, 'rgba(0,0,0,1)');
      fr.addColorStop(0.5, 'rgba(0,0,0,0.78)');
      fr.addColorStop(1, 'rgba(0,0,0,0.34)');
      ex.fillStyle = fr;
      ex.fillRect(0, 0, env.width, env.height);
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'lighter';
      g.drawImage(env, 0, 0);
      g.restore();

      // 4. Металлик: искры гуще там, где на лак падает свет (и дизеринг против полос градиента)
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      var n = Math.round((w * h) / 46), bw = bg.width, bh = bg.height;
      for (i = 0; i < n; i++) {
        var fx = Math.random() * bw, fy = Math.random() * bh;
        var lit = bandLight(fx / DPR, fy / DPR);
        var al = Math.random();
        al = al * al * al;
        if (Math.random() < 0.55) {
          g.fillStyle = rgba(C.led, Math.min(0.85, al * (0.05 + lit * 1.6)));
        } else {
          g.fillStyle = rgba(C.ink, al * 0.22);
        }
        g.fillRect(fx | 0, fy | 0, 1, 1);
      }
      g.restore();

      // 5. Виньетка: края панели уходят в тень
      g.save();
      g.translate(w * 0.5, h * 0.42);
      g.scale(1.3, 1);
      var vg = g.createRadialGradient(0, 0, h * 0.22, 0, 0, h * 0.95);
      vg.addColorStop(0, rgba(C.ink, 0));
      vg.addColorStop(1, rgba(C.ink, 0.62));
      g.fillStyle = vg;
      g.fillRect(-w, -h, w * 2, h * 2);
      g.restore();

      // 6. Источник преломления: тот же лак, но лампы ярче (капля собирает свет)
      RS = DPR * 0.5;
      rf.width = Math.max(1, Math.round(w * RS));
      rf.height = Math.max(1, Math.round(h * RS));
      rfx.setTransform(1, 0, 0, 1, 0, 0);
      rfx.globalCompositeOperation = 'source-over';
      rfx.drawImage(bg, 0, 0, rf.width, rf.height);
      rfx.globalCompositeOperation = 'lighter';
      rfx.globalAlpha = 0.9;
      rfx.drawImage(env, 0, 0, rf.width, rf.height);
      rfx.globalAlpha = 1;
      rfx.globalCompositeOperation = 'source-over';

      makePattern();
    }

    /* Полоса света: профиль поперёк полосы задан градиентом, края мягкие */
    function drawBand(ex, b, w, h) {
      var nx = -BAND[1], ny = BAND[0];          // нормаль к полосе
      var L = (w + h) * 1.2;
      var spread = b.core ? 14 : b.half * 0.55;  // ореол вокруг ядра
      var half = b.half + spread;
      ex.save();
      ex.translate(b.x, b.y);
      ex.transform(BAND[0], BAND[1], nx, ny, 0, 0);   // ось X вдоль полосы, ось Y поперёк
      var gr = ex.createLinearGradient(0, -half, 0, half);
      var c = b.col, k = b.half / half;
      if (b.core) {
        gr.addColorStop(0, rgba(C.ice, 0));
        gr.addColorStop(0.5 - k * 1.8, rgba(C.ice, b.a * 0.1));
        gr.addColorStop(0.5 - k, rgba(c, b.a));
        gr.addColorStop(0.5 + k, rgba(c, b.a));
        gr.addColorStop(0.5 + k * 1.8, rgba(C.ice, b.a * 0.1));
        gr.addColorStop(1, rgba(C.ice, 0));
      } else {
        gr.addColorStop(0, rgba(c, 0));
        gr.addColorStop(0.22, rgba(c, b.a * 0.55));
        gr.addColorStop(0.42, rgba(c, b.a));
        gr.addColorStop(0.6, rgba(c, b.a * 0.92));
        gr.addColorStop(0.8, rgba(c, b.a * 0.4));
        gr.addColorStop(1, rgba(c, 0));
      }
      ex.fillStyle = gr;
      ex.fillRect(-L, -half, L * 2, half * 2);
      ex.restore();
    }
    /* Сколько света падает в точку (для искр металлика) */
    function bandLight(x, y) {
      var nx = -BAND[1], ny = BAND[0], sum = 0;
      for (var i = 0; i < bands.length; i++) {
        var b = bands[i];
        var d = Math.abs((x - b.x) * nx + (y - b.y) * ny);
        var half = b.half + (b.core ? 14 : b.half * 0.55);
        if (d < half) sum += b.a * (1 - d / half);
      }
      return sum;
    }

    function makePattern() {
      canRefract = false;
      pat = null;
      try {
        pat = ctx.createPattern(rf, 'no-repeat');
        if (pat && typeof pat.setTransform === 'function') {
          pat.setTransform(PM);
          canRefract = true;
        }
      } catch (e) { canRefract = false; }
    }

    /* ---------- Спрайты капли: несколько размеров, чтобы мелкие капли не «мерцали» ---------- */
    function buildSprites() {
      levels = [];
      for (var R = 4; R <= 128; R *= 2) levels.push(makeLevel(R));
    }
    function pickLevel(rdev) {
      for (var i = 0; i < levels.length; i++) if (levels[i].R >= rdev * 0.92) return levels[i];
      return levels[levels.length - 1];
    }
    function makeLevel(R) {
      var S = Math.ceil(R * EXT * 2), c = S / 2;
      var over = mk(S, S), o = over.getContext('2d');
      var add = mk(S, S), a = add.getContext('2d');
      var lx = LIGHT[0], ly = LIGHT[1];
      var la = Math.atan2(ly, lx);
      var g, k;

      // 1) Контактная тень: тёмный ореол у основания, сдвинут от света
      var sx = c - lx * R * 0.2, sy = c - ly * R * 0.2;
      g = o.createRadialGradient(sx, sy, R * 0.82, sx, sy, R * 1.55);
      g.addColorStop(0, rgba(C.ink, 0.62));
      g.addColorStop(0.3, rgba(C.ink, 0.3));
      g.addColorStop(1, rgba(C.ink, 0));
      o.fillStyle = g;
      o.fillRect(0, 0, S, S);
      o.globalCompositeOperation = 'destination-out';
      o.beginPath(); o.arc(c, c, R, 0, TAU); o.fill();
      o.globalCompositeOperation = 'source-over';

      // 2) Тело: по краям капля преломляет тёмное окружение
      var bx = c + lx * R * 0.18, by = c + ly * R * 0.18;
      g = o.createRadialGradient(bx, by, 0, c, c, R);
      g.addColorStop(0, rgba(C.ink, 0.05));
      g.addColorStop(0.45, rgba(C.ink, 0.2));
      g.addColorStop(0.75, rgba(C.ink, 0.52));
      g.addColorStop(0.93, rgba(C.ink, 0.86));
      g.addColorStop(1, rgba(C.ink, 0.95));
      o.fillStyle = g;
      o.beginPath(); o.arc(c, c, R, 0, TAU); o.fill();

      // 3) Светлый серп внутри у дальнего от света края: свет, собранный каплей
      o.save();
      o.beginPath(); o.arc(c, c, R * 0.94, 0, TAU); o.clip();
      for (k = 0; k < 8; k++) {
        var sh = 0.14 + k * 0.035, ir = 0.93 - k * 0.022;
        o.beginPath();
        o.arc(c, c, R * 1.02, 0, TAU);
        o.arc(c + lx * sh * R, c + ly * sh * R, ir * R, 0, TAU, true);
        o.fillStyle = rgba(k < 3 ? C.led : C.ice, k < 3 ? 0.1 : 0.06);
        o.fill('evenodd');
      }
      o.restore();

      // 4) Кромка: чёткая светлая дуга со стороны света (сложена из дуг, концы тают)
      o.lineCap = 'round';
      o.lineWidth = Math.max(0.9, R * 0.055);
      for (k = 0; k < 6; k++) {
        var span = 1.2 - k * 0.17;
        o.strokeStyle = rgba(C.led, 0.16);
        o.beginPath(); o.arc(c, c, R * 0.92, la - span, la + span); o.stroke();
      }
      // и едва заметный ободок по всему краю
      o.lineWidth = Math.max(0.7, R * 0.03);
      o.strokeStyle = rgba(C.led, 0.1);
      o.beginPath(); o.arc(c, c, R * 0.985, 0, TAU); o.stroke();

      // 5) Блик: отражение лампы, вытянут вдоль кромки
      a.save();
      a.translate(c + lx * R * 0.5, c + ly * R * 0.5);
      a.rotate(la + Math.PI / 2);
      a.scale(1, 0.5);
      g = a.createRadialGradient(0, 0, 0, 0, 0, R * 0.27);
      g.addColorStop(0, rgba(C.led, 1));
      g.addColorStop(0.4, rgba(C.led, 0.9));
      g.addColorStop(1, rgba(C.led, 0));
      a.fillStyle = g;
      a.beginPath(); a.arc(0, 0, R * 0.27, 0, TAU); a.fill();
      a.restore();
      // второй, маленький блик от соседней лампы
      var qx = c + lx * R * 0.2 + ly * R * 0.32, qy = c + ly * R * 0.2 - lx * R * 0.32;
      g = a.createRadialGradient(qx, qy, 0, qx, qy, R * 0.1);
      g.addColorStop(0, rgba(C.led, 0.55));
      g.addColorStop(1, rgba(C.led, 0));
      a.fillStyle = g;
      a.beginPath(); a.arc(qx, qy, R * 0.1, 0, TAU); a.fill();
      // объём купола
      var dx = c + lx * R * 0.32, dy = c + ly * R * 0.32;
      g = a.createRadialGradient(dx, dy, 0, dx, dy, R * 0.78);
      g.addColorStop(0, rgba(C.ice, 0.09));
      g.addColorStop(1, rgba(C.ice, 0));
      a.fillStyle = g;
      a.beginPath(); a.arc(c, c, R, 0, TAU); a.fill();

      // 6) Каустика: свет, прошедший сквозь каплю, ложится на лак за ней
      a.lineCap = 'round';
      var fx = c - lx * R * 0.1, fy = c - ly * R * 0.1;
      for (k = 0; k < 5; k++) {
        a.lineWidth = R * (0.07 + k * 0.075);
        a.strokeStyle = rgba(k === 0 ? C.led : C.ice, k === 0 ? 0.22 : 0.075 - k * 0.01);
        a.beginPath(); a.arc(fx, fy, R * 1.1, la + Math.PI - 0.55, la + Math.PI + 0.55); a.stroke();
      }
      return { R: R, over: over, add: add };
    }

    /* ---------- Капли ---------- */
    function add(x, y, r) {
      var d = pool.pop() || new Drop();
      d.x = d.lx = x; d.y = d.ly = y; d.r = r;
      d.vx = 0; d.vy = 0; d.free = 0; d.delay = 0; d.land = 1; d.ld = 0.25;
      d.wob = 0; d.ph = 0; d.ct = rand(0.3, 6); d.cv = 0;
      d.seed = Math.random() * TAU; d.acc = 0; d.dep = rand(36, 110); d.ring = false; d.on = false;
      drops.push(d);
      return d;
    }
    function sampleR() {
      var u = Math.random(), r;
      if (u < 0.4) r = rand(1.3, 3.6);
      else if (u < 0.86) r = rand(3.6, 8.2);
      else r = rand(8.2, 13.2);
      return r * SC;
    }
    function insideShape(x, y) {
      return !(cutX > 0 && cutY > 0 && x / cutX + y / cutY < 1.08);
    }
    function randomSpot() {
      for (var i = 0; i < 12; i++) {
        var x = rand(4, W - 4), y = rand(4, H - 4);
        if (insideShape(x, y)) return [x, y];
      }
      return [rand(W * 0.3, W - 4), rand(H * 0.3, H - 4)];
    }
    function fill() {
      while (drops.length) pool.push(drops.pop());
      var n = Math.round(target * 1.2);
      for (var i = 0; i < n; i++) {
        var p = randomSpot();
        add(p[0], p[1], sampleR());
      }
      for (var k = 0; k < 4; k++) if (!merge()) break;
      baseArea = sumArea() || 1;
    }
    function sumArea() {
      var s = 0;
      for (var i = 0; i < drops.length; i++) s += drops[i].r * drops[i].r;
      return s;
    }

    /* Слияние: сохраняется площадь, центр и импульс взвешены по площади */
    function combine(a, b) {
      var A1 = a.r * a.r, A2 = b.r * b.r, A = A1 + A2;
      var big = A1 >= A2 ? a : b, sm = big === a ? b : a;
      big.x = (a.x * A1 + b.x * A2) / A;
      big.y = (a.y * A1 + b.y * A2) / A;
      big.vx = (a.vx * A1 + b.vx * A2) / A;
      big.vy = (a.vy * A1 + b.vy * A2) / A;
      big.free = Math.max(big.free, sm.free * 0.8);
      big.r = Math.sqrt(A);
      big.wob = Math.min(1, big.wob + 0.25 + 0.9 * Math.min(A1, A2) / A);
      big.land = 1;
      sm.r = 0;
      return big;
    }

    /* Пространственный хеш: соседи только из ближайших ячеек */
    function merge() {
      var n = drops.length;
      if (n < 2) return false;
      var CELL = Math.max(20, R_SLIDE * 1.6);
      var cols = Math.ceil(W / CELL) + 1, rows = Math.ceil(H / CELL) + 1, cells = cols * rows;
      if (!head || head.length < cells) head = new Int32Array(cells + 64);
      if (!nxt || nxt.length < n) nxt = new Int32Array(n + 256);
      for (var c = 0; c < cells; c++) head[c] = -1;
      var maxR = 0, i, d;
      for (i = 0; i < n; i++) {
        d = drops[i];
        if (d.r > maxR) maxR = d.r;
        var gx = clamp(Math.floor(d.x / CELL), 0, cols - 1), gy = clamp(Math.floor(d.y / CELL), 0, rows - 1);
        var ci = gy * cols + gx;
        nxt[i] = head[ci];
        head[ci] = i;
      }
      var any = false;
      for (i = 0; i < n; i++) {
        var a = drops[i];
        if (a.r <= 0 || a.delay > 0 || a.land < 0.55) continue;
        var range = Math.ceil((a.r + maxR) / CELL);
        var ax = clamp(Math.floor(a.x / CELL), 0, cols - 1), ay = clamp(Math.floor(a.y / CELL), 0, rows - 1);
        var y0 = Math.max(0, ay - range), y1 = Math.min(rows - 1, ay + range);
        var x0 = Math.max(0, ax - range), x1 = Math.min(cols - 1, ax + range);
        outer:
        for (var yy = y0; yy <= y1; yy++) {
          for (var xx = x0; xx <= x1; xx++) {
            for (var j = head[yy * cols + xx]; j !== -1; j = nxt[j]) {
              if (j <= i) continue;
              var b = drops[j];
              if (b.r <= 0 || b.delay > 0 || b.land < 0.55) continue;
              var dx = b.x - a.x, dy = b.y - a.y, rr = (a.r + b.r) * 0.9;
              if (dx * dx + dy * dy < rr * rr) {
                any = true;
                if (combine(a, b) !== a) break outer;
              }
            }
          }
        }
      }
      if (any) compact();
      return any;
    }
    function compact() {
      var w = 0;
      for (var i = 0; i < drops.length; i++) {
        var d = drops[i];
        if (d.r > 0) drops[w++] = d; else pool.push(d);
      }
      drops.length = w;
    }

    /* ---------- Воздушный нож: курсор, палец или «призрак» демонстрации ---------- */
    function blow(ag, dt) {
      var ax = ag.px, ay = ag.py, bx = ag.x, by = ag.y;
      var abx = bx - ax, aby = by - ay, ab2 = abx * abx + aby * aby;
      var spd = Math.sqrt(ag.vx * ag.vx + ag.vy * ag.vy);
      var R = ag.R;
      for (var i = 0; i < drops.length; i++) {
        var d = drops[i];
        if (d.delay > 0) continue;
        var t = ab2 > 0.01 ? ((d.x - ax) * abx + (d.y - ay) * aby) / ab2 : 1;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        var cx = ax + abx * t, cy = ay + aby * t;
        var dx = d.x - cx, dy = d.y - cy, reach = R + d.r;
        var dist2 = dx * dx + dy * dy;
        if (dist2 >= reach * reach) continue;
        var dist = Math.sqrt(dist2);
        if (dist < 0.5) { var an = Math.random() * TAU; dx = Math.cos(an); dy = Math.sin(an); dist = 1; }
        var q = 1 - dist / reach;
        var heavy = 1 / (0.55 + d.r / (11 * SC));
        var acc = AIR * q * q * heavy;
        d.vx += (dx / dist) * acc * dt;
        d.vy += (dy / dist) * acc * dt;
        if (spd > 40) {
          var kk = Math.min(1, 9 * q * dt) * 0.7;
          d.vx += (ag.vx - d.vx) * kk;
          d.vy += (ag.vy - d.vy) * kk;
        }
        if (q > 0.08) d.free = 1;
        d.cv = 0;
      }
    }

    /* ---------- Шаг физики ---------- */
    function integrate(dt) {
      var n = drops.length, s = 0, removed = false;
      for (var i = 0; i < n; i++) {
        var d = drops[i];
        if (d.delay > 0) { d.delay -= dt; continue; }
        if (d.land < 1) {
          d.land = Math.min(1, d.land + dt / d.ld);
          if (d.land >= 1 && d.ring) d.ring = false;
        }
        if (d.wob > 0.004) { d.wob *= Math.exp(-5.5 * dt); d.ph += dt * 34; } else d.wob = 0;
        var f = smooth((d.r - R_PIN) / (R_SLIDE - R_PIN));
        var drag;
        if (d.free > 0) {
          // сорвана воздухом: на керамике почти нет трения
          d.vy += G * Math.max(0.6, f) * dt;
          drag = 0.75;
          d.free -= dt * 0.2;
        } else if (f > 0.002) {
          // крупная: вес побеждает прилипание, разгоняется и петляет
          d.vy += G * f * dt;
          var wander = Math.sin(d.y * 0.035 + d.seed) * 0.26 * d.vy;
          d.vx += (wander - d.vx) * Math.min(1, 2.4 * dt);
          drag = 1.55;
        } else {
          // мелкая: держится, изредка подползает вниз рывком
          d.ct -= dt;
          if (d.ct <= 0) {
            if (d.cv > 0) { d.cv = 0; d.ct = rand(1.6, 7.5); }
            else { d.cv = rand(5, 15) * (0.35 + d.r / R_PIN); d.ct = rand(0.1, 0.32); }
          }
          var kq = Math.min(1, 9 * dt);
          d.vx += (0 - d.vx) * kq;
          d.vy += (d.cv - d.vy) * kq;
          drag = 0;
        }
        if (drag) { var e = Math.exp(-drag * dt); d.vx *= e; d.vy *= e; }
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.x < -d.r - 24 || d.x > W + d.r + 24 || d.y > H + d.r + 24 || d.y < -d.r - 24) {
          d.r = 0; removed = true; continue;
        }
        s += d.r * d.r;
      }
      if (removed) compact();
      area = s;
    }

    /* Мокрый след за скатившейся каплей и микрокапли, оставшиеся на пути */
    function trails(dt) {
      fadeAcc += dt;
      if (fadeAcc >= 0.05) {
        fadeAcc = 0;
        trx.setTransform(1, 0, 0, 1, 0, 0);
        trx.globalCompositeOperation = 'destination-out';
        trx.fillStyle = 'rgba(0,0,0,0.1)';
        trx.fillRect(0, 0, tr.width, tr.height);
        trx.globalCompositeOperation = 'source-over';
      }
      trx.setTransform(TRS, 0, 0, TRS, 0, 0);
      trx.lineCap = 'round';
      var n = drops.length;
      for (var i = 0; i < n; i++) {
        var d = drops[i];
        if (d.delay > 0) continue;
        var mx = d.x - d.lx, my = d.y - d.ly, m2 = mx * mx + my * my;
        if (d.land >= 1 && d.r > 2.4 * SC && m2 > 0.3) {
          var sp = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
          if (sp > 38 && m2 < 3600) {
            var wdt = Math.min(d.r * 0.55, 8);
            var a = clamp((sp - 38) / 160, 0, 1);
            trx.strokeStyle = rgba(C.ink, 0.34 * a);
            trx.lineWidth = wdt;
            trx.beginPath(); trx.moveTo(d.lx, d.ly); trx.lineTo(d.x, d.y); trx.stroke();
            trx.strokeStyle = rgba(C.led, 0.075 * a);
            trx.lineWidth = Math.max(0.7, wdt * 0.32);
            trx.stroke();
            // по пути капля теряет крошечные капельки
            d.acc += Math.sqrt(m2);
            if (d.acc > d.dep && d.r > 5.5 * SC && drops.length < cap) {
              d.acc = 0; d.dep = rand(30, 120);
              var mr = rand(0.75, 1.7) * SC;
              var inv = 1 / (sp || 1);
              var m = add(d.x - d.vx * inv * d.r * 1.05 + rand(-1.5, 1.5), d.y - d.vy * inv * d.r * 1.05, mr);
              m.ct = rand(2, 8);
              d.r = Math.sqrt(Math.max(1, d.r * d.r - mr * mr));
            }
          }
        }
        d.lx = d.x; d.ly = d.y;
      }
    }

    /* ---------- Брызги и дождь ---------- */
    function gauss() { return (Math.random() + Math.random() + Math.random()) / 1.5 - 1; }
    function spray(x, y) {
      var n = Math.round((touch ? 30 : 46) * (low ? 0.65 : 1));
      n = Math.max(14, Math.min(n, cap + 80 - drops.length));
      mists.push({ x: x, y: y, t: 0 });
      for (var k = 0; k < n; k++) {
        var an = Math.random() * TAU;
        var dist = Math.abs(gauss()) * 46 * SC + Math.random() * 8 * SC;
        var big = Math.random() < 0.14;
        var r = (big ? rand(2.6, 5.2) : 0.7 + Math.pow(Math.random(), 2.4) * 2.2) * SC;
        var d = add(x + Math.cos(an) * dist, y + Math.sin(an) * dist * 0.92, r);
        d.delay = dist / (720 * SC) + Math.random() * 0.035;
        d.land = 0; d.ld = 0.13;
        d.ct = rand(1, 6);
      }
    }
    function rainDrop() {
      var p = randomSpot();
      var d = add(p[0], p[1], sampleR());
      d.land = 0; d.ld = 0.3; d.ring = true;
      rings.push({ x: p[0], y: p[1], r: d.r, t: 0 });
      // при ударе от капли иногда отскакивают крошечные брызги
      var sat = Math.random() < 0.45 ? (1 + (Math.random() * 2) | 0) : 0;
      for (var k = 0; k < sat && drops.length < cap + 20; k++) {
        var an = Math.random() * TAU, ds = d.r * rand(1.7, 3.1);
        var s = add(p[0] + Math.cos(an) * ds, p[1] + Math.sin(an) * ds, rand(0.6, 1.2) * SC);
        s.delay = 0.05 + Math.random() * 0.05; s.land = 0; s.ld = 0.12;
      }
    }
    function weather(dt) {
      var cov = area / baseArea;
      var idle = now - lastUser;
      if (!raining && cov < 0.42 && idle > 1.1) {
        raining = true;
        rainRate = Math.max(target * 0.35, (1 - cov) * target / 6.6);
      }
      if (raining && cov >= 0.97) raining = false;
      var rate = 0;
      if (raining) rate = rainRate;
      else if (cov < 0.86 && idle > 5) rate = target / 18;
      if (!rate) { rainAcc = 0; return; }
      rainAcc += rate * dt;
      while (rainAcc >= 1) {
        rainAcc -= 1;
        if (drops.length < cap) rainDrop();
      }
    }

    /* ---------- Демонстрация: один проход «воздушного ножа», если посетитель не трогал капот ---------- */
    function ghostPoint(t, out) {
      var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      var u = 1 - e;
      var x0 = W * 0.04, y0 = H * 0.86, x1 = W * 0.32, y1 = H * 0.98, x2 = W * 0.6, y2 = H * 0.2, x3 = W * 1.02, y3 = H * 0.36;
      out.x = u * u * u * x0 + 3 * u * u * e * x1 + 3 * u * e * e * x2 + e * e * e * x3;
      out.y = u * u * u * y0 + 3 * u * u * e * y1 + 3 * u * e * e * y2 + e * e * e * y3;
    }
    var gp = { x: 0, y: 0 };
    function runGhost(dt) {
      if (ghost.on) {
        ghost.t += dt / ghost.dur;
        if (ghost.t >= 1) { ghost.on = false; ghost.done = true; return; }
        ghostPoint(ghost.t, gp);
        ghost.vx = (gp.x - ghost.x) / Math.max(dt, 0.008);
        ghost.vy = (gp.y - ghost.y) / Math.max(dt, 0.008);
        ghost.px = ghost.x; ghost.py = ghost.y;
        ghost.x = gp.x; ghost.y = gp.y;
        ghost.glow = Math.sin(Math.PI * ghost.t);
        blow(ghost, dt);
      } else if (!ghost.done && !played && visible && now - visibleAt > 2.6) {
        ghost.on = true; ghost.t = 0;
        ghostPoint(0, gp);
        ghost.x = ghost.px = gp.x; ghost.y = ghost.py = gp.y;
      }
    }

    /* ---------- Отрисовка кадра ---------- */
    function landScale(t) {
      if (t < 0.22) return 0.35 + 0.95 * (t / 0.22);
      var u = t - 0.22;
      return 1 + 0.3 * Math.exp(-6.5 * u) * Math.cos(u * 15);
    }
    function draw() {
      var c = ctx;
      c.setTransform(DPR, 0, 0, DPR, 0, 0);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
      c.drawImage(bg, offX - P, offY - P, W + 2 * P, H + 2 * P);
      c.drawImage(tr, 0, 0, W, H);

      var cl = Math.cos(lightA), sl = Math.sin(lightA);
      var n = drops.length, i, d;
      var bx = offX - P, by = offY - P;
      var useRefr = canRefract && pat;
      if (useRefr) c.fillStyle = pat;
      // Проход 1: преломление внутри капли + тело, тень, серп, кромка
      for (i = 0; i < n; i++) {
        d = drops[i];
        if (d.delay > 0 || d.r <= 0) { d.on = false; continue; }
        var s = 1, al = 1;
        if (d.land < 1) { s = landScale(d.land); al = 0.4 + 0.6 * smooth(d.land * 1.8); }
        var e = 1, ux = 0, uy = 1;
        if (d.r > R_PIN * 0.65) e += 0.14 * smooth((d.r - R_PIN * 0.65) / (R_SLIDE - R_PIN * 0.65));
        var sp2 = d.vx * d.vx + d.vy * d.vy;
        if (sp2 > 400) {
          var sp = Math.sqrt(sp2);
          e += Math.min(0.5, (sp - 20) / 650);
          ux = d.vx / sp; uy = d.vy / sp;
        }
        var A = e, B = 1 / Math.sqrt(e);
        if (d.wob > 0) { var wv = 1 + 0.22 * d.wob * Math.sin(d.ph); A *= wv; B /= wv; }
        var AB = A - B;
        var e00 = B + AB * ux * ux, e01 = AB * ux * uy, e11 = B + AB * uy * uy;
        var m0 = (e00 * cl + e01 * sl) * s, m2 = (-e00 * sl + e01 * cl) * s;
        var m1 = (e01 * cl + e11 * sl) * s, m3 = (-e01 * sl + e11 * cl) * s;
        d.m0 = m0; d.m1 = m1; d.m2 = m2; d.m3 = m3; d.al = al; d.on = true;
        var rr = d.r;
        var rdev = rr * s * DPR * (A > 1 ? A : 1);
        d.lv = pickLevel(rdev);
        d.k = rr * EXT;
        c.setTransform(DPR * m0, DPR * m1, DPR * m2, DPR * m3, DPR * d.x, DPR * d.y);
        if (al < 1) c.globalAlpha = al;
        if (useRefr && rdev > 2.2) {
          // внутри капли: отражение ламп вокруг неё, перевёрнутое и уменьшенное
          PM.a = REFR / RS; PM.d = REFR / RS;
          PM.e = REFR * (bx - d.x); PM.f = REFR * (by - d.y);
          pat.setTransform(PM);
          c.fillStyle = pat;
          c.beginPath(); c.arc(0, 0, rr * 0.99, 0, TAU); c.fill();
        }
        c.drawImage(d.lv.over, -d.k, -d.k, d.k * 2, d.k * 2);
        if (al < 1) c.globalAlpha = 1;
      }
      // Проход 2 (сложение света): блики, объём, каустика
      c.globalCompositeOperation = 'lighter';
      for (i = 0; i < n; i++) {
        d = drops[i];
        if (!d.on) continue;
        c.setTransform(DPR * d.m0, DPR * d.m1, DPR * d.m2, DPR * d.m3, DPR * d.x, DPR * d.y);
        if (d.al < 1) c.globalAlpha = d.al;
        c.drawImage(d.lv.add, -d.k, -d.k, d.k * 2, d.k * 2);
        if (d.al < 1) c.globalAlpha = 1;
      }
      c.setTransform(DPR, 0, 0, DPR, 0, 0);
      // круги от капель дождя
      for (i = 0; i < rings.length; i++) {
        var rg = rings[i], q = 1 - rg.t;
        c.strokeStyle = rgba(C.led, 0.3 * q * q);
        c.lineWidth = 1;
        c.beginPath(); c.arc(rg.x, rg.y, rg.r * (1.1 + 2.6 * rg.t), 0, TAU); c.stroke();
      }
      // облачко брызг
      for (i = 0; i < mists.length; i++) {
        var ms = mists[i], mr = (16 + 70 * ms.t) * SC;
        var mg = c.createRadialGradient(ms.x, ms.y, 0, ms.x, ms.y, mr);
        mg.addColorStop(0, rgba(C.led, 0.16 * (1 - ms.t)));
        mg.addColorStop(1, rgba(C.led, 0));
        c.fillStyle = mg;
        c.beginPath(); c.arc(ms.x, ms.y, mr, 0, TAU); c.fill();
      }
      // мягкое свечение «воздушного ножа» во время демонстрации
      if (ghost.on && ghost.glow > 0.01) {
        var gr = ghost.R * 1.1;
        var gg = c.createRadialGradient(ghost.x, ghost.y, 0, ghost.x, ghost.y, gr);
        gg.addColorStop(0, rgba(C.ice, 0.1 * ghost.glow));
        gg.addColorStop(0.55, rgba(C.ice, 0.035 * ghost.glow));
        gg.addColorStop(1, rgba(C.ice, 0));
        c.fillStyle = gg;
        c.beginPath(); c.arc(ghost.x, ghost.y, gr, 0, TAU); c.fill();
      }
      c.globalCompositeOperation = 'source-over';
    }

    /* ---------- Кадр ---------- */
    function frame(t, dtMs) {
      var dt = Math.min(dtMs, 40) / 1000;
      now += dt;

      // параллакс отражений и угол света: курсор, прокрутка, медленный дрейф
      if (now - docTopAt > 1.5) measureTop();
      var vh = window.innerHeight || 800;
      var rel = clamp(((docTop + H / 2) - ((window.pageYOffset || 0) + vh / 2)) / vh, -1.2, 1.2);
      var hov = pointer.on && pointer.type === 'mouse';
      var tx = (hov ? (pointer.x / W - 0.5) * P * 1.3 : 0) + Math.sin(now * 0.12) * P * 0.22;
      var ty = rel * P * 0.85 + (hov ? (pointer.y / H - 0.5) * P * 0.5 : 0);
      var ka = Math.min(1, dt * 2.2);
      offX += (clamp(tx, -P, P) - offX) * ka;
      offY += (clamp(ty, -P, P) - offY) * ka;
      var ta = (hov ? (pointer.x / W - 0.5) * 0.34 : 0) + Math.sin(now * 0.19) * 0.05;
      lightA += (ta - lightA) * ka;

      if (pointer.on) {
        if (performance.now() - pointer.t > 60) {
          var kd = Math.exp(-12 * dt);
          pointer.vx *= kd; pointer.vy *= kd;
        }
        blow(pointer, dt);
        pointer.px = pointer.x; pointer.py = pointer.y;
      }
      runGhost(dt);
      integrate(dt);
      merge();
      weather(dt);
      trails(dt);

      for (var i = rings.length - 1; i >= 0; i--) { rings[i].t += dt / 0.42; if (rings[i].t >= 1) rings.splice(i, 1); }
      for (i = mists.length - 1; i >= 0; i--) { mists[i].t += dt / 0.5; if (mists[i].t >= 1) mists.splice(i, 1); }

      draw();
    }
    var loop = PD.loop(frame);

    /* ---------- Статичный кадр (уменьшение движения) ---------- */
    function renderStatic() {
      if (!setSize()) return false;
      fill();
      // несколько секунд «вперёд», чтобы крупные капли успели вытянуться и оставить след
      var dt = 1 / 60;
      for (var k = 0; k < 75; k++) { now += dt; integrate(dt); merge(); trails(dt); }
      mists.length = 0; rings.length = 0;
      draw();
      return true;
    }

    /* ---------- Указатель ---------- */
    function local(e) {
      var rect = canvas.getBoundingClientRect();
      return [e.clientX - rect.left, e.clientY - rect.top];
    }
    function markUser(dist) {
      lastUser = now;
      moved += dist || 0;
      if (!played && moved > 220) setPlayed();
    }
    function setPlayed() {
      if (played) return;
      played = true;
      root.classList.add('is-played');
    }
    function onMove(e) {
      if (reduced || !ready) return;
      if (e.pointerType !== 'mouse' && !pointer.down) return;
      var p = local(e), t = performance.now();
      if (!pointer.on) {
        pointer.on = true;
        pointer.x = pointer.px = p[0]; pointer.y = pointer.py = p[1];
        pointer.vx = pointer.vy = 0;
      } else {
        var dts = Math.max(8, t - pointer.t) / 1000;
        var ix = (p[0] - pointer.x) / dts, iy = (p[1] - pointer.y) / dts;
        pointer.vx = pointer.vx * 0.45 + clamp(ix, -4000, 4000) * 0.55;
        pointer.vy = pointer.vy * 0.45 + clamp(iy, -4000, 4000) * 0.55;
        var mvx = p[0] - pointer.x, mvy = p[1] - pointer.y;
        var dd = Math.sqrt(mvx * mvx + mvy * mvy);
        pointer.travel += dd;
        markUser(dd);
        pointer.x = p[0]; pointer.y = p[1];
      }
      pointer.t = t;
      pointer.type = e.pointerType;
      if (ghost.on) { ghost.on = false; ghost.done = true; }
    }
    function onDown(e) {
      if (reduced || !ready) return;
      var p = local(e);
      pointer.down = true;
      pointer.type = e.pointerType;
      pointer.downX = p[0]; pointer.downY = p[1]; pointer.downT = performance.now();
      pointer.travel = 0;
      if (ghost.on) { ghost.on = false; ghost.done = true; }
      if (e.pointerType === 'mouse') {
        if (e.button === 0) { spray(p[0], p[1]); setPlayed(); markUser(0); }
      } else {
        pointer.on = true;
        pointer.x = pointer.px = p[0]; pointer.y = pointer.py = p[1];
        pointer.vx = pointer.vy = 0; pointer.t = performance.now();
        markUser(0);
      }
    }
    function onUp(e) {
      if (reduced || !ready) return;
      if (e.pointerType !== 'mouse') {
        if (pointer.down && performance.now() - pointer.downT < 380 && pointer.travel < 14) {
          var p = local(e);
          spray(p[0], p[1]);
          setPlayed();
          markUser(0);
        }
        pointer.on = false;
      }
      pointer.down = false;
    }
    function onCancel(e) {
      pointer.down = false;
      if (e.pointerType !== 'mouse') pointer.on = false;
    }
    function onLeave(e) {
      if (e.pointerType === 'mouse') pointer.on = false;
    }
    canvas.addEventListener('pointermove', onMove, { passive: true });
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('pointerleave', onLeave);

    /* ---------- Видимость, размеры, смена режима движения ---------- */
    function start() {
      if (reduced || !ready || !W) return;
      if (visible) loop.start();
    }
    PD.inView(panel, function (vis) {
      visible = vis;
      if (vis) { visibleAt = now; start(); } else { loop.stop(); pointer.on = false; }
    }, { rootMargin: '40px 0px' });

    var rsTimer = 0;
    function onResize() {
      clearTimeout(rsTimer);
      rsTimer = setTimeout(function () {
        if (reduced) { if (renderStatic()) ready = true; return; }
        var had = drops.length > 0;
        if (setSize()) {
          if (!had) fill();
          draw();
          if (!ready) { ready = true; root.classList.add('is-live'); start(); }
        }
      }, 140);
    }
    if ('ResizeObserver' in window) {
      var ro = new ResizeObserver(onResize);
      ro.observe(panel);
    } else {
      window.addEventListener('resize', onResize, { passive: true });
    }

    function applyMotion() {
      if (reduced) {
        loop.stop();
        canvas.removeAttribute('data-cursor');
        canvas.removeAttribute('data-cursor-label');
        renderStatic();
      } else {
        canvas.setAttribute('data-cursor', 'drag');
        canvas.setAttribute('data-cursor-label', 'Смахнуть');
        start();
      }
    }
    PD.listen('motion', function (d) {
      var r = !!(d && d.reduced);
      if (r === reduced) return;
      reduced = r;
      applyMotion();
    });

    /* ---------- Старт ---------- */
    // если у панели ещё нет размеров, старт произойдёт из ResizeObserver
    if (reduced) {
      canvas.removeAttribute('data-cursor');
      canvas.removeAttribute('data-cursor-label');
      if (renderStatic()) ready = true;
    } else if (setSize()) {
      fill();
      draw();
      ready = true;
      root.classList.add('is-live');
      start();
    }
  });
})();

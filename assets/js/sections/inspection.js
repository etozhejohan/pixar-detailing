/* =====================================================================
   Блок «Лампа мастера» (A06): курсор становится инспекционной лампой над тёмным капотом.

   Физика, на которой держится эффект: тонкая царапина бликует только там, где она
   перпендикулярна направлению на отражение лампы. Поэтому хаотичные риски от моек и
   полировальной машинки складываются в концентрические круги вокруг блика, а вдали
   от лампы лак выглядит обманчиво целым.

   Поле царапин генерируется один раз (тысячи коротких дуг, следы машинки, редкие глубокие
   риски) и запекается в текстуру: R = глубина, G/B = ориентация (cos 2θ, sin 2θ), A = покрытие.
   Каждый кадр фрагментный шейдер WebGL решает для каждого пикселя, бликует ли царапина.
   Без WebGL работает упрощённый Canvas 2D: царапины разложены по корзинам ориентаций,
   каждая проявляется своей повёрнутой маской-«бабочкой».
   ===================================================================== */
(function () {
  'use strict';
  var PD = window.PD;
  if (!PD || !PD.section) return;

  var TAU = Math.PI * 2;
  var IDLE_MS = 4000;
  var BINS = 64;               // точность ориентации при запекании
  var SEED = 20261206;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ---------- Цвета из дизайн-токенов (акцент меняется в админке) ---------- */
  function cssColor(name, fallback) {
    var v = '';
    try { v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); } catch (e) { v = ''; }
    var m = /^#([0-9a-f]{6})$/i.exec(v);
    if (m) {
      var n = parseInt(m[1], 16);
      return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
    }
    m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
    if (m) return [parseInt(m[1] + m[1], 16) / 255, parseInt(m[2] + m[2], 16) / 255, parseInt(m[3] + m[3], 16) / 255];
    m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(v);
    if (m) return [+m[1] / 255, +m[2] / 255, +m[3] / 255];
    return fallback;
  }
  function toLinear(c) {
    return c.map(function (v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  }
  function normLum(c) {
    var l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return l > 0 ? c.map(function (v) { return v / l; }) : [1, 1, 1];
  }

  /* =====================================================================
     Поле царапин в плитке tile×tile (CSS px), бесшовное по краям.
     Возвращает отрезки [x1,y1,x2,y2] и класс: 0 мелкие, 1 средние, 2 глубокие, 3 голограммы.
     ===================================================================== */
  function genScratches(tile, density, rnd) {
    var seg = [], cls = [];
    function push(x1, y1, x2, y2, c) { seg.push(x1, y1, x2, y2); cls.push(c); }
    function curve(x, y, a, len, kappa, step, c) {
      var n = Math.max(1, Math.ceil(len / step)), h = len / n;
      for (var i = 0; i < n; i++) {
        var nx = x + Math.cos(a) * h, ny = y + Math.sin(a) * h;
        push(x, y, nx, ny, c);
        x = nx; y = ny; a += kappa * h;
      }
    }
    var area = tile * tile;

    // 1. Риски от моек: короткие, слегка изогнутые, направление случайное
    var nWash = Math.round(area * 0.0085 * density);
    for (var i = 0; i < nWash; i++) {
      var r = rnd();
      var len = 5 + 48 * r * r;
      var rc = 22 * Math.pow(18, rnd());                       // радиус кривизны 22..400 px
      curve(rnd() * tile, rnd() * tile, rnd() * TAU, len, (rnd() < 0.5 ? -1 : 1) / rc, 3.2, rnd() < 0.18 ? 1 : 0);
    }

    // 2. Голограммы: следы роторной машинки, дуги вокруг центров, ползущих змейкой
    var nTrails = Math.max(2, Math.round(area / 150000 * density));
    for (var t = 0; t < nTrails; t++) {
      var x = rnd() * tile, y = rnd() * tile, dir = rnd() * TAU;
      var pad = 20 + rnd() * 18;
      var steps = Math.round(tile * (0.35 + rnd() * 0.45) / 4.5);
      var sway = 0.5 + rnd() * 0.7, freq = 0.05 + rnd() * 0.08, ph = rnd() * TAU;
      for (var s = 0; s < steps; s++) {
        var d = dir + Math.sin(s * freq + ph) * sway;
        x += Math.cos(d) * 4.5; y += Math.sin(d) * 4.5;
        var cx = ((x % tile) + tile) % tile, cy = ((y % tile) + tile) % tile;
        for (var m = 0; m < 2; m++) {
          var rr = pad * (0.3 + 0.7 * Math.sqrt(rnd()));
          var a0 = rnd() * TAU, span = 0.3 + rnd() * 0.7;
          var ns = Math.max(2, Math.ceil(rr * span / 3.2));
          var px = cx + Math.cos(a0) * rr, py = cy + Math.sin(a0) * rr;
          for (var q = 1; q <= ns; q++) {
            var aa = a0 + span * q / ns;
            var qx = cx + Math.cos(aa) * rr, qy = cy + Math.sin(aa) * rr;
            push(px, py, qx, qy, 3);
            px = qx; py = qy;
          }
        }
      }
    }

    // 3. Редкие глубокие риски: длинные, почти прямые
    var nDeep = Math.max(3, Math.round(area / 52000 * density));
    for (var j = 0; j < nDeep; j++) {
      curve(rnd() * tile, rnd() * tile, rnd() * TAU, 70 + rnd() * 200, (rnd() - 0.5) / 700, 4, 2);
    }
    return { seg: new Float32Array(seg), cls: new Uint8Array(cls), n: cls.length };
  }

  /** Группировка отрезков по (класс, ориентация): одна обводка на группу. */
  function groupSegments(data, bins) {
    var lists = new Array(4 * bins), s = data.seg;
    for (var i = 0; i < data.n; i++) {
      var a = Math.atan2(s[i * 4 + 3] - s[i * 4 + 1], s[i * 4 + 2] - s[i * 4]);
      if (a < 0) a += Math.PI;
      var b = Math.min(bins - 1, Math.floor(a / Math.PI * bins));
      var key = data.cls[i] * bins + b;
      (lists[key] || (lists[key] = [])).push(i);
    }
    return lists;
  }

  var CLASS_ORDER = [3, 0, 1, 2];            // голограммы снизу, глубокие сверху
  var CLASS_WIDTH = [0.55, 0.75, 1.05, 0.5]; // CSS px
  var CLASS_DEPTH = [0.62, 0.85, 1.0, 0.5];

  /** Отрезок с копиями через край плитки (бесшовность). */
  function addSeg(g, s, i, k, T) {
    var x1 = s[i * 4] * k, y1 = s[i * 4 + 1] * k, x2 = s[i * 4 + 2] * k, y2 = s[i * 4 + 3] * k;
    var ox = Math.floor(x1 / T) * T, oy = Math.floor(y1 / T) * T;
    x1 -= ox; x2 -= ox; y1 -= oy; y2 -= oy;
    var pad = 3;
    var xs = [0], ys = [0];
    if (Math.min(x1, x2) < pad) xs.push(T);
    if (Math.max(x1, x2) > T - pad) xs.push(-T);
    if (Math.min(y1, y2) < pad) ys.push(T);
    if (Math.max(y1, y2) > T - pad) ys.push(-T);
    for (var a = 0; a < xs.length; a++) {
      for (var b = 0; b < ys.length; b++) {
        g.moveTo(x1 + xs[a], y1 + ys[b]);
        g.lineTo(x2 + xs[a], y2 + ys[b]);
      }
    }
  }

  /**
   * Запекание по кусочкам (чтобы не подвешивать прокрутку): jobs — массив функций,
   * выполняются, пока не исчерпан бюджет кадра, затем пауза до следующего кадра.
   */
  function runJobs(jobs, done) {
    var i = 0;
    var tick = function () {
      var t0 = now();
      while (i < jobs.length && now() - t0 < 9) { jobs[i++](); }
      if (i < jobs.length) { schedule(tick); } else { done(); }
    };
    var schedule = window.requestIdleCallback
      ? function (fn) { window.requestIdleCallback(fn, { timeout: 120 }); }
      : function (fn) { setTimeout(fn, 16); };
    schedule(tick);
  }

  /** Текстура-код для WebGL: R глубина, G/B ориентация, A покрытие. */
  function bakeEncoded(data, lists, k, T, done) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = T;
    var g = cv.getContext('2d');
    g.lineCap = 'round';
    var jobs = [];
    CLASS_ORDER.forEach(function (cl) {
      for (var b = 0; b < BINS; b++) {
        (function (cl, b) {
          var list = lists[cl * BINS + b];
          if (!list) return;
          jobs.push(function () {
            var th = (b + 0.5) / BINS * Math.PI;
            var G = Math.round(127.5 + 127.4 * Math.cos(2 * th)), B = Math.round(127.5 + 127.4 * Math.sin(2 * th));
            g.strokeStyle = 'rgb(' + Math.round(CLASS_DEPTH[cl] * 255) + ',' + G + ',' + B + ')';
            g.lineWidth = Math.max(0.8, CLASS_WIDTH[cl] * k);
            g.beginPath();
            for (var i = 0; i < list.length; i++) addSeg(g, data.seg, list[i], k, T);
            g.stroke();
          });
        })(cl, b);
      }
    });
    runJobs(jobs, function () { done(cv); });
  }

  /** Металлик: случайные чешуйки с наклоном (R,G), яркостью (B) и наличием (A). */
  function makeFlakes(N, rnd) {
    var a = new Uint8Array(N * N * 4);
    for (var i = 0; i < N * N; i++) {
      if (rnd() > 0.075) continue;
      var u = Math.max(1e-6, rnd()), v = rnd();
      var r = Math.sqrt(-2 * Math.log(u)) * 0.36, t = v * TAU;
      a[i * 4] = Math.round((clamp(r * Math.cos(t), -1, 1) * 0.5 + 0.5) * 255);
      a[i * 4 + 1] = Math.round((clamp(r * Math.sin(t), -1, 1) * 0.5 + 0.5) * 255);
      a[i * 4 + 2] = Math.round((0.3 + 0.7 * rnd()) * 255);
      a[i * 4 + 3] = 255;
    }
    return a;
  }

  /* =====================================================================
     WebGL
     ===================================================================== */
  var VERT = 'attribute vec2 a_pos;void main(){gl_Position=vec4(a_pos,0.0,1.0);}';

  var FRAG = [
    'precision highp float;',
    'uniform vec2 u_res;',        // размер холста, px
    'uniform float u_k;',         // px холста на CSS px
    'uniform vec2 u_lamp;',       // отражение лампы, px (ось Y вверх)
    'uniform float u_on;',        // мощность лампы 0..1
    'uniform float u_seam;',      // шов (центр скотча), px
    'uniform float u_tape;',      // половина ширины скотча, px
    'uniform float u_R;',         // радиус ореола рисок, px
    'uniform float u_head;',      // радиус головы лампы в отражении, px
    'uniform vec3 u_warm;',       // свет 4000K, линейный, яркость 1
    'uniform vec3 u_amber;',      // фирменный акцент, линейный, яркость 1
    'uniform vec3 u_paint;',      // лак, линейный
    'uniform vec3 u_bg;',         // фон страницы, sRGB
    'uniform sampler2D u_scr;',
    'uniform float u_scrN;',      // размер текстуры царапин в px холста
    'uniform sampler2D u_flk;',
    'uniform float u_flkN;',
    'uniform float u_sharp;',

    'float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}',
    'float vnoise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.0-2.0*f);',
    '  return mix(mix(hash12(i),hash12(i+vec2(1.0,0.0)),f.x),mix(hash12(i+vec2(0.0,1.0)),hash12(i+vec2(1.0,1.0)),f.x),f.y);}',
    'float sdHex(vec2 p,float r){const vec3 k=vec3(-0.866025404,0.5,0.577350269);p=abs(p);',
    '  p-=2.0*min(dot(k.xy,p),0.0)*k.xy;p-=vec2(clamp(p.x,-k.z*r,k.z*r),r);return length(p)*sign(p.y);}',

    'void main(){',
    '  vec2 p=gl_FragCoord.xy;',
    '  vec2 uv=p/u_res;',
    '  vec2 dv=p-u_lamp;',
    '  float d2=dot(dv,dv);',
    '  float d=sqrt(d2);',
    '  float L=step(p.x,u_seam);',           // 1: левая половина, до полировки
    '  float on=u_on;',
    '  vec2 pc=p/u_k;',                      // CSS px

    // Лак: глубокий «полночный», к верхнему краю чуть светлее (отражение тёмного потолка бокса)
    '  float sky=smoothstep(0.1,1.0,uv.y);',
    '  vec3 col=u_paint*(0.62+0.75*sky*sky);',
    // До полировки лак «молочнее»: риски рассеивают даже слабый свет
    '  col=mix(col,col*1.10+vec3(0.0004,0.00045,0.00055),L);',

    // Конус лампы: мягкое пятно на пигменте и металлике
    '  vec2 cq=(dv-vec2(0.0,0.20*u_R))/vec2(1.45*u_R,1.1*u_R);',
    '  float cone=exp(-dot(cq,cq)*1.6);',
    '  col+=vec3(0.020,0.030,0.062)*u_warm*cone*on;',

    // Металлик: вспыхивают чешуйки, повёрнутые к лампе
    '  vec4 fl=texture2D(u_flk,p/u_flkN);',
    '  if(fl.a>0.5){',
    '    vec2 tilt=fl.rg*2.0-1.0;',
    '    float m=length(tilt-dv/(u_R*1.15));',
    '    float sp=fl.b*(1.0-smoothstep(0.0,0.10,m));',
    '    col+=u_warm*sp*exp(-d/(u_R*0.95))*mix(1.25,0.8,L)*on;',
    '  }',

    // Ореол блика: после полировки плотный и ровный, до полировки широкий и мутный
    '  float head=u_head;',
    '  vec2 q=dv/head;',
    '  float hexO=sdHex(q,0.866);',
    '  float e=max(hexO,0.0);',
    '  float lobeA=0.50/pow(1.0+e*e/0.22,2.2)+0.045/(1.0+d2/(18.0*head*head));',
    '  float lobeB=0.34/pow(1.0+e*e/1.3,1.45)+0.07/(1.0+d2/(40.0*head*head));',
    '  col+=u_warm*mix(lobeA,lobeB,L)*on;',

    // Отражение головы лампы: шестигранник, рассеиватель и семь светодиодов
    '  if(d<head*2.4){',
    '    float fw=mix(1.3/head,0.26,L);',
    '    float inO=1.0-smoothstep(-fw,fw,hexO);',
    '    float inP=1.0-smoothstep(-fw,fw,sdHex(q,0.70));',
    '    float leds=1.0-smoothstep(0.14-fw,0.14+fw,length(q));',
    '    for(int i=0;i<6;i++){float a=float(i)*1.0471976;',
    '      leds+=1.0-smoothstep(0.125-fw,0.125+fw,length(q-0.43*vec2(cos(a),sin(a))));}',
    '    float hI=inP*mix(1.25,1.0,L)+leds*mix(7.0,2.6,L)+(inO-inP)*0.07;',
    '    col+=u_warm*hI*on;',
    '  }',

    // Дымка до полировки: молочное рассеяние вокруг блика
    '  float haze=exp(-pow(d/(0.40*u_R),1.15));',
    '  col+=mix(u_warm,vec3(1.0),0.4)*haze*0.020*L*on;',

    // Свирлы: царапина бликует, если перпендикулярна направлению на блик
    '  if(L>0.5){',
    '    vec4 s=texture2D(u_scr,p/u_scrN);',
    '    if(s.a>0.01){',
    '      vec3 enc=s.rgb/s.a;',                 // текстура с предумноженной альфой
    '      vec2 o=enc.gb*2.0-1.0;',
    '      o/=max(length(o),0.001);',
    '      vec2 c2=vec2(dv.x*dv.x-dv.y*dv.y,2.0*dv.x*dv.y)/max(d2,0.001);',
    '      float c=dot(o,c2);',
    '      float w=pow(max(0.0,0.5-0.5*c),u_sharp);',
    '      float rad=exp(-pow(d/u_R,1.35));',
    '      float vary=0.45+1.1*vnoise(pc*0.11+o*3.0);',
    '      float g=s.a*enc.r*w*rad*vary;',
    '      float side=o.y*c2.x-o.x*c2.y;',
    '      vec3 tint=mix(vec3(0.80,0.95,1.30),vec3(1.25,0.95,0.70),clamp(0.5+side*2.2,0.0,1.0));',
    '      col+=u_warm*tint*g*3.2*on;',
    '    }',
    '  }',

    // Собственное свечение лампы: тёплый 4000K с фирменным янтарём
    '  col+=mix(u_warm,u_amber,0.6)*0.030/(1.0+d2/(70.0*head*head))*on;',

    // Малярный скотч по шву: матовая бумага, светится рассеянным светом, блика на нём нет
    '  float tx=abs(p.x-u_seam);',
    '  float wob=(vnoise(vec2(pc.y*0.09,p.x>u_seam?7.0:3.0))-0.5)*1.3*u_k;',
    '  float ed=u_tape+wob-tx;',
    '  float inT=smoothstep(-0.7,0.7,ed);',
    '  col*=1.0-0.6*(1.0-smoothstep(0.0,2.6*u_k,-ed))*(1.0-inT);',
    '  if(inT>0.0){',
    '    float H=0.55*u_R;',
    '    float irr=H*H*H/pow(d2+H*H,1.5);',
    '    float crepe=0.86+0.14*sin(pc.y*2.4+vnoise(pc*vec2(0.5,0.12))*6.0);',
    '    float fiber=0.78+0.44*vnoise(pc*vec2(1.7,0.45));',
    '    float shade=mix(0.6,1.0,smoothstep(0.0,2.4*u_k,ed));',
    '    vec3 tc=vec3(0.60,0.50,0.32)*u_warm*(0.0042+irr*0.24*on)*crepe*fiber*shade;',
    '    col=mix(col,tc,inT);',
    '  }',

    // Тонкомаппинг, гамма, виньетка в фон страницы, дизеринг против полос
    '  col=vec3(1.0)-exp(-col);',
    '  vec3 c=pow(col,vec3(0.4545));',
    '  float vig=smoothstep(0.0,0.16,uv.y)*smoothstep(0.0,0.13,1.0-uv.y)*smoothstep(0.0,0.035,uv.x)*smoothstep(0.0,0.035,1.0-uv.x);',
    '  c=mix(u_bg,c,vig);',
    '  c+=(hash12(p)-0.5)/255.0;',
    '  gl_FragColor=vec4(c,1.0);',
    '}'
  ].join('\n');

  function createGL(canvas) {
    var attrs = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'default' };
    var gl = null;
    try { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); } catch (e) { gl = null; }
    if (!gl) return null;
    var hp = gl.getShaderPrecisionFormat ? gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT) : null;
    if (!hp || hp.precision < 16) return null;

    var prog = null, buf = null, texScr = null, texFlk = null, loc = {}, ready = false;
    var scrN = 1024, flkN = 256;

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        console.warn('[inspection] shader', gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    }
    function setupProgram() {
      var vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
      if (!vs || !fs) return false;
      prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
        console.warn('[inspection] link', gl.getProgramInfoLog(prog));
        return false;
      }
      buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      ['u_res', 'u_k', 'u_lamp', 'u_on', 'u_seam', 'u_tape', 'u_R', 'u_head', 'u_warm', 'u_amber', 'u_paint', 'u_bg',
        'u_scr', 'u_scrN', 'u_flk', 'u_flkN', 'u_sharp'].forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });
      loc.a_pos = gl.getAttribLocation(prog, 'a_pos');
      return true;
    }
    function texture(filter) {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      return t;
    }
    if (!setupProgram()) return null;

    return {
      kind: 'webgl',
      gl: gl,
      maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048,
      /** Загрузка текстур: canvas с кодом царапин и массив чешуек */
      upload: function (scrCanvas, flakes, flakeSize) {
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);   // линейная фильтрация без ошибок на краях
        if (texScr) gl.deleteTexture(texScr);
        texScr = texture(gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scrCanvas);
        scrN = scrCanvas.width;
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        if (texFlk) gl.deleteTexture(texFlk);
        texFlk = texture(gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, flakeSize, flakeSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, flakes);
        flkN = flakeSize;
        ready = true;
      },
      ready: function () { return ready && !gl.isContextLost(); },
      render: function (st) {
        if (!ready || gl.isContextLost()) return false;
        var w = st.cw, h = st.ch, sx = st.cw / st.W, sy = st.ch / st.H;
        gl.viewport(0, 0, w, h);
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc.a_pos);
        gl.vertexAttribPointer(loc.a_pos, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texScr);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texFlk);
        gl.uniform1i(loc.u_scr, 0);
        gl.uniform1i(loc.u_flk, 1);
        gl.uniform2f(loc.u_res, w, h);
        gl.uniform1f(loc.u_k, sx);
        gl.uniform2f(loc.u_lamp, st.x * sx, (st.H - st.y) * sy);
        gl.uniform1f(loc.u_on, st.on);
        gl.uniform1f(loc.u_seam, st.seam * sx);
        gl.uniform1f(loc.u_tape, st.tape * sx);
        gl.uniform1f(loc.u_R, st.R * sx);
        gl.uniform1f(loc.u_head, st.head * sx);
        gl.uniform3fv(loc.u_warm, st.colors.warm);
        gl.uniform3fv(loc.u_amber, st.colors.amber);
        gl.uniform3fv(loc.u_paint, st.colors.paint);
        gl.uniform3fv(loc.u_bg, st.colors.bg);
        gl.uniform1f(loc.u_scrN, scrN * st.texScale);
        gl.uniform1f(loc.u_flkN, flkN * st.texScale);
        gl.uniform1f(loc.u_sharp, st.sharp);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        return true;
      },
      restore: function () { ready = false; texScr = texFlk = null; loc = {}; return setupProgram(); },
      lost: function () { return gl.isContextLost(); }
    };
  }

  /* =====================================================================
     Canvas 2D (запасной путь без WebGL)
     ===================================================================== */
  var K2D = 8;   // корзины ориентаций

  function create2D(canvas) {
    var ctx = null;
    try { ctx = canvas.getContext('2d', { alpha: false }); } catch (e) { ctx = null; }
    if (!ctx) return null;
    var pats = [], tmp = null, tctx = null, mask = null, maskR = 0, base = null, sprites = null, ready = false;
    var lastKey = '';

    function lin2srgb(v) { v = 1 - Math.exp(-v); return Math.round(255 * Math.pow(v, 1 / 2.2)); }

    /** Маска-«бабочка»: горизонтальная риска видна над и под бликом; затухание по радиусу. */
    function buildMask(R, rMax) {
      var S = Math.ceil(rMax * 2 * 1.42) | 1;
      var cv = document.createElement('canvas');
      cv.width = cv.height = S;
      var g = cv.getContext('2d'), img = g.createImageData(S, S), a = img.data, c = S / 2;
      for (var y = 0; y < S; y++) {
        for (var x = 0; x < S; x++) {
          var dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.sqrt(dx * dx + dy * dy);
          var s2 = d > 0 ? (dy * dy) / (d * d) : 0;
          var v = Math.pow(s2, 6) * Math.exp(-Math.pow(d / R, 1.35)) * (d < rMax ? 1 : 0);
          var o = (y * S + x) * 4;
          a[o] = a[o + 1] = a[o + 2] = 255;
          a[o + 3] = Math.round(clamp(v * 1.6, 0, 1) * 255);
        }
      }
      g.putImageData(img, 0, 0);
      return cv;
    }

    /** Блик (голова лампы и ореол), уже с тонкомаппингом: чёткий (после) и мутный (до). */
    function buildSprite(st, k, before, warm) {
      var head = st.head * k, R = st.R * k;
      var rMax = before ? R * 1.1 : head * 8;
      var S = Math.ceil(rMax * 2) | 1, c = S / 2;
      var cv = document.createElement('canvas');
      cv.width = cv.height = S;
      var g = cv.getContext('2d'), img = g.createImageData(S, S), a = img.data;
      var fw = before ? 0.26 : 1.3 / head;
      function sdHex(px, py, r) {
        px = Math.abs(px); py = Math.abs(py);
        var dd = Math.min(-0.866025404 * px + 0.5 * py, 0);
        px -= 2 * dd * -0.866025404; py -= 2 * dd * 0.5;
        var cx = clamp(px, -0.577350269 * r, 0.577350269 * r);
        var ex = px - cx, ey = py - r;
        return Math.sqrt(ex * ex + ey * ey) * (ey < 0 ? -1 : 1);
      }
      function ss(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
      for (var y = 0; y < S; y++) {
        for (var x = 0; x < S; x++) {
          var dx = x + 0.5 - c, dy = y + 0.5 - c, d2 = dx * dx + dy * dy, d = Math.sqrt(d2);
          var qx = dx / head, qy = -dy / head;
          var hexO = sdHex(qx, qy, 0.866), e = Math.max(hexO, 0);
          var I = before
            ? 0.34 / Math.pow(1 + e * e / 1.3, 1.45) + 0.07 / (1 + d2 / (40 * head * head)) + 0.02 * Math.exp(-Math.pow(d / (0.4 * R), 1.15))
            : 0.5 / Math.pow(1 + e * e / 0.22, 2.2) + 0.045 / (1 + d2 / (18 * head * head));
          if (d < head * 2.4) {
            var inO = 1 - ss(-fw, fw, hexO), inP = 1 - ss(-fw, fw, sdHex(qx, qy, 0.7));
            var leds = 1 - ss(0.14 - fw, 0.14 + fw, Math.sqrt(qx * qx + qy * qy));
            for (var i = 0; i < 6; i++) {
              var an = i * 1.0471976, lx = qx - 0.43 * Math.cos(an), ly = qy - 0.43 * Math.sin(an);
              leds += 1 - ss(0.125 - fw, 0.125 + fw, Math.sqrt(lx * lx + ly * ly));
            }
            I += inP * (before ? 1.0 : 1.25) + leds * (before ? 2.6 : 7.0) + (inO - inP) * 0.07;
          }
          I += 0.03 / (1 + d2 / (70 * head * head));
          var o = (y * S + x) * 4;
          a[o] = lin2srgb(warm[0] * I); a[o + 1] = lin2srgb(warm[1] * I); a[o + 2] = lin2srgb(warm[2] * I);
          a[o + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      return cv;
    }

    /** Подложка: лак, виньетка, неосвещённый скотч. */
    function buildBase(st, k, colors) {
      var w = st.cw, h = st.ch;
      var cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      var g = cv.getContext('2d');
      var p = colors.paint, bg = colors.bg;
      var top = 'rgb(' + p.map(function (v) { return lin2srgb(v * 1.35); }).join(',') + ')';
      var mid = 'rgb(' + p.map(function (v) { return lin2srgb(v * 0.75); }).join(',') + ')';
      var bot = 'rgb(' + p.map(function (v) { return lin2srgb(v * 0.62); }).join(',') + ')';
      var gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, top); gr.addColorStop(0.5, mid); gr.addColorStop(1, bot);
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(234,242,255,0.012)';
      g.fillRect(0, 0, st.seam * k, h);
      var tw = st.tape * k, sx = st.seam * k;
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fillRect(sx - tw - 2 * k, 0, tw * 2 + 4 * k, h);
      g.fillStyle = 'rgb(' + [0.60 * colors.warm[0], 0.50 * colors.warm[1], 0.32 * colors.warm[2]].map(function (v) { return lin2srgb(v * 0.0042); }).join(',') + ')';
      g.fillRect(sx - tw, 0, tw * 2, h);
      var bgc = 'rgb(' + bg.map(function (v) { return Math.round(v * 255); }).join(',') + ')';
      var bga = 'rgba(' + bg.map(function (v) { return Math.round(v * 255); }).join(',') + ',0)';
      var v = g.createLinearGradient(0, 0, 0, h);
      v.addColorStop(0, bgc); v.addColorStop(0.16, bga); v.addColorStop(0.87, bga); v.addColorStop(1, bgc);
      g.fillStyle = v; g.fillRect(0, 0, w, h);
      var hz = g.createLinearGradient(0, 0, w, 0);
      hz.addColorStop(0, bgc); hz.addColorStop(0.035, bga); hz.addColorStop(0.965, bga); hz.addColorStop(1, bgc);
      g.fillStyle = hz; g.fillRect(0, 0, w, h);
      return cv;
    }

    return {
      kind: '2d',
      maxTex: 1024,
      /** Корзины ориентаций: каждая своим холстом-узором, тёплые риски на прозрачном. */
      uploadBins: function (data, lists, k, T, warm, done) {
        var jobs = [];
        var col = 'rgb(' + warm.map(function (v) { return Math.round(255 * Math.min(1, v / 1.45)); }).join(',') + ')';
        var canv = [];
        for (var kb = 0; kb < K2D; kb++) {
          (function (kb) {
            jobs.push(function () {
              var cv = document.createElement('canvas');
              cv.width = cv.height = T;
              var g = cv.getContext('2d');
              g.lineCap = 'round';
              g.strokeStyle = col;
              CLASS_ORDER.forEach(function (cl) {
                g.globalAlpha = CLASS_DEPTH[cl];
                g.lineWidth = Math.max(0.8, CLASS_WIDTH[cl] * k);
                g.beginPath();
                var per = BINS / K2D;
                for (var b = kb * per; b < (kb + 1) * per; b++) {
                  var list = lists[cl * BINS + b];
                  if (!list) continue;
                  for (var i = 0; i < list.length; i++) addSeg(g, data.seg, list[i], k, T);
                }
                g.stroke();
              });
              canv[kb] = cv;
            });
          })(kb);
        }
        runJobs(jobs, function () {
          pats = canv.map(function (cv) { return ctx.createPattern(cv, 'repeat'); });
          ready = true;
          done();
        });
      },
      ready: function () { return ready; },
      render: function (st) {
        if (!ready) return false;
        var k = st.cw / st.W;
        var key = [st.cw, st.ch, st.R, st.head, st.seam, st.tape].join('|');
        if (key !== lastKey) {
          lastKey = key;
          base = buildBase(st, k, st.colors);
          maskR = st.R * k;
          mask = buildMask(maskR, maskR * 2.2);
          var size = Math.ceil(maskR * 2.2 * 2);
          tmp = document.createElement('canvas');
          tmp.width = tmp.height = size;
          tctx = tmp.getContext('2d');
          sprites = { after: buildSprite(st, k, false, st.colors.warm), before: buildSprite(st, k, true, st.colors.warm) };
        }
        var lx = st.x * k, ly = st.y * k, sx = st.seam * k, on = st.on;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.drawImage(base, 0, 0);
        ctx.globalCompositeOperation = 'lighter';

        // Риски: только левая половина
        var rm = tmp.width / 2;
        var ox = Math.round(lx - rm), oy = Math.round(ly - rm);
        if (on > 0.01 && ox < sx) {
          ctx.save();
          ctx.beginPath(); ctx.rect(0, 0, sx, st.ch); ctx.clip();
          for (var b = 0; b < K2D; b++) {
            tctx.setTransform(1, 0, 0, 1, -ox, -oy);
            tctx.globalCompositeOperation = 'copy';
            tctx.fillStyle = pats[b];
            tctx.fillRect(ox, oy, tmp.width, tmp.height);
            tctx.setTransform(1, 0, 0, 1, rm, rm);
            tctx.rotate((b + 0.5) / K2D * Math.PI);
            tctx.globalCompositeOperation = 'destination-in';
            tctx.drawImage(mask, -mask.width / 2, -mask.height / 2);
            tctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha = on;
            ctx.drawImage(tmp, ox, oy);
          }
          ctx.globalAlpha = on;
          ctx.drawImage(sprites.before, Math.round(lx - sprites.before.width / 2), Math.round(ly - sprites.before.height / 2));
          ctx.restore();
        }
        ctx.save();
        ctx.beginPath(); ctx.rect(sx, 0, st.cw - sx, st.ch); ctx.clip();
        ctx.globalAlpha = on;
        ctx.drawImage(sprites.after, Math.round(lx - sprites.after.width / 2), Math.round(ly - sprites.after.height / 2));
        ctx.restore();

        // Скотч светится рассеянным светом
        var tw = st.tape * k, H = 0.55 * st.R * k;
        var rg = ctx.createRadialGradient(lx, ly, 0, lx, ly, H * 3);
        var tc = [0.6 * st.colors.warm[0], 0.5 * st.colors.warm[1], 0.32 * st.colors.warm[2]];
        [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
          var dd = t * 3, irr = 1 / Math.pow(dd * dd + 1, 1.5);
          rg.addColorStop(t, 'rgba(' + tc.map(function (v) { return lin2srgb(v * irr * 0.24); }).join(',') + ',' + on.toFixed(3) + ')');
        });
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.fillStyle = rg;
        ctx.fillRect(sx - tw, 0, tw * 2, st.ch);
        return true;
      },
      restore: function () { return true; },
      lost: function () { return false; }
    };
  }

  /* =====================================================================
     Блок
     ===================================================================== */
  PD.section('inspection', function (el) {
    var stage = PD.qs('.s-inspection__stage', el);
    var canvas = PD.qs('.s-inspection__canvas', el);
    if (!stage || !canvas) return;

    var reduced = !!PD.reducedMotion;
    var renderer = (stage.getAttribute('data-renderer') === '2d') ? null : createGL(canvas);
    if (!renderer) {
      // Холст мог уже получить WebGL-контекст: для 2D нужен чистый
      renderer = create2D(freshCanvas());
    }
    if (!renderer) { stage.classList.add('is-static'); return; }

    function freshCanvas() {
      var c = document.createElement('canvas');
      c.className = canvas.className;
      c.setAttribute('aria-hidden', 'true');
      canvas.parentNode.replaceChild(c, canvas);
      canvas = c;
      return c;
    }

    var accent = cssColor('--c-accent', [1, 0.71, 0.28]);
    var bg = cssColor('--c-ink', [7 / 255, 11 / 255, 18 / 255]);
    var colors = {
      warm: normLum(toLinear([1, 0.82, 0.64])),              // 4000K
      amber: normLum(toLinear(accent)),
      paint: toLinear(bg).map(function (v) { return v * 0.92; }),
      bg: bg
    };

    var st = {
      W: 1, H: 1, cw: 1, ch: 1, seam: 0.5, tape: 7, R: 150, head: 12,
      x: 0, y: 0, on: reduced ? 1 : 0, sharp: 16, texScale: 1, colors: colors
    };
    var genK = 1;               // масштаб, в котором запечены текстуры
    var quality = 1;            // понижается, если кадры медленные
    var texReady = false;
    var visible = false;
    var firstFrame = false;

    /* ---------- Размеры ---------- */
    function layout() {
      var r = stage.getBoundingClientRect();
      var W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(r.height));
      var base = PD.dpr || 1;
      if (renderer.kind === '2d') base = Math.min(base, 1);
      var maxPx = PD.lowPower ? 1.0e6 : 3.4e6;
      var k = Math.max(0.6, Math.min(base, Math.sqrt(maxPx / (W * H))) * quality);
      var cw = Math.round(W * k), ch = Math.round(H * k);
      if (canvas.width !== cw) canvas.width = cw;
      if (canvas.height !== ch) canvas.height = ch;
      var R = clamp(Math.min(W, H * 1.4) * 0.2, 78, 175);
      st.W = W; st.H = H; st.cw = cw; st.ch = ch;
      st.seam = W / 2;
      st.tape = W < 600 ? 5.5 : 7;
      st.R = R;
      st.head = clamp(R * 0.085, 7, 15);
      st.texScale = (cw / W) / genK;
      if (!texReady) { st.x = st.seam; st.y = H * 0.5; tx = st.x; ty = st.y; }
      return k;
    }

    /* ---------- Текстуры ---------- */
    function build() {
      var k = layout();
      genK = k;
      st.texScale = 1;
      var want = st.R * 2.4 * k;
      var T = want > 1100 && !PD.lowPower ? 2048 : (want > 560 ? 1024 : 512);
      T = Math.min(T, renderer.maxTex || 2048);
      var tileCss = T / k;
      var rnd = mulberry32(SEED);
      var data = genScratches(tileCss, PD.lowPower ? 0.8 : 1, rnd);
      var lists = groupSegments(data, BINS);
      var finish = function () {
        texReady = true;
        st.texScale = (st.cw / st.W) / genK;
        draw(true);
        if (visible) kick();
      };
      if (renderer.kind === 'webgl') {
        bakeEncoded(data, lists, k, T, function (cv) {
          try { renderer.upload(cv, makeFlakes(256, mulberry32(SEED + 1)), 256); } catch (e) { console.warn('[inspection]', e); return; }
          cv.width = cv.height = 1;   // освободить память
          finish();
        });
      } else {
        renderer.uploadBins(data, lists, k, Math.min(T, 1024), colors.warm, finish);
      }
    }

    /* ---------- Состояние лампы ---------- */
    var mode = 'auto';          // auto | user
    var tx = 0, ty = 0;         // цель
    var tracking = false;       // палец на сцене
    var ptrType = 'mouse';
    var lastInput = -1e9;
    var autoT = 0, autoBlend = 1, fromX = 0, fromY = 0;
    var onT = reduced ? 1 : -1; // время включения лампы
    var lastClient = null;
    var touched = false;

    function pathPos(t) {
      var ax = st.W * (st.W < 600 ? 0.3 : 0.29), ay = st.H * 0.19;
      return {
        x: st.seam + ax * Math.sin(t * TAU / 13 - 0.78),
        y: st.H * 0.52 + ay * Math.sin(t * TAU / 8.3 + 0.6)
      };
    }

    function local(e) {
      var r = stage.getBoundingClientRect();
      return { x: clamp(e.clientX - r.left, 0, r.width), y: clamp(e.clientY - r.top, 0, r.height) };
    }
    function input(e) {
      var p = local(e);
      lastClient = { x: e.clientX, y: e.clientY };
      ptrType = e.pointerType || 'mouse';
      mode = 'user';
      tx = p.x; ty = p.y;
      lastInput = now();
      if (!touched) { touched = true; stage.classList.add('is-touched'); }
      if (reduced) { st.x = tx; st.y = ty; draw(true); }
      else kick();
    }

    PD.on(stage, 'pointermove', function (e) {
      if (e.pointerType === 'touch' && !tracking) return;
      input(e);
    });
    PD.on(stage, 'pointerdown', function (e) {
      if (e.pointerType === 'touch') tracking = true;
      input(e);
    });
    var endTouch = function (e) {
      if (e.pointerType === 'touch') { tracking = false; lastInput = now(); }
    };
    PD.on(stage, 'pointerup', endTouch);
    PD.on(stage, 'pointercancel', endTouch);
    PD.on(stage, 'pointerleave', function (e) {
      if (e.pointerType !== 'touch') { lastInput = now(); lastClient = null; }
    });
    // Прокрутка колесом: лампа остаётся под курсором
    PD.on(window, 'scroll', function () {
      if (mode !== 'user' || !lastClient || ptrType === 'touch') return;
      var r = stage.getBoundingClientRect();
      tx = clamp(lastClient.x - r.left, 0, r.width);
      ty = clamp(lastClient.y - r.top, 0, r.height);
      if (reduced) { st.x = tx; st.y = ty; draw(true); } else kick();
    }, { passive: true });

    /* ---------- Кадр ---------- */
    function draw() {
      if (!texReady) return;
      var ok = renderer.render(st);
      if (ok && !firstFrame) {
        firstFrame = true;
        stage.classList.add('is-live');
      }
    }

    var emaDt = 16, slowFor = 0;
    var loop = PD.loop(function (t, dt) {
      if (!texReady) return;
      var s = dt / 1000, tn = now();
      var changed = false;

      // Включение лампы: короткое мигание светодиода и плавный выход на полную мощность
      if (onT < 0) onT = tn;
      var since = (tn - onT) / 1000;
      var on = since < 0.06 ? 0.7 * since / 0.06 : since < 0.12 ? 0.7 - 0.5 * (since - 0.06) / 0.06 : since < 0.55 ? 0.2 + 0.8 * smooth((since - 0.12) / 0.43) : 1;
      if (on !== st.on) { st.on = on; changed = true; }

      // Простой: через 4 с без касаний лампа снова гуляет сама
      if (mode === 'user' && !tracking && tn - lastInput > IDLE_MS) {
        mode = 'auto'; autoBlend = 0; fromX = st.x; fromY = st.y;
      }
      if (mode === 'auto') {
        autoT += s;
        autoBlend = Math.min(1, autoBlend + s / 1.8);
        var pp = pathPos(autoT), b = smooth(autoBlend);
        tx = fromX + (pp.x - fromX) * b;
        ty = fromY + (pp.y - fromY) * b;
      }
      var tau = mode === 'auto' ? 0.1 : (ptrType === 'touch' ? 0.07 : 0.045);
      var a = 1 - Math.exp(-s / tau);
      var nx = st.x + (tx - st.x) * a, ny = st.y + (ty - st.y) * a;
      if (Math.abs(nx - st.x) > 0.01 || Math.abs(ny - st.y) > 0.01) { st.x = nx; st.y = ny; changed = true; }

      if (changed || !firstFrame) draw(true);

      // Если кадры заметно медленные, снижаем разрешение (до двух раз)
      emaDt += (dt - emaDt) * 0.05;
      if (changed && emaDt > 40) {
        slowFor += dt;
        if (slowFor > 2000 && quality > 0.65) { quality *= 0.8; slowFor = 0; layout(); draw(true); }
      } else { slowFor = 0; }
    });

    function kick() {
      if (reduced || !texReady || !visible) return;
      loop.start();
    }

    PD.inView(stage, function (vis) {
      visible = vis;
      if (vis) {
        if (reduced) draw(true); else kick();
      } else {
        loop.stop();
      }
    }, { threshold: 0 });

    PD.listen('motion', function (d) {
      reduced = !!d.reduced;
      if (reduced) {
        loop.stop();
        st.on = 1; st.x = st.seam; st.y = st.H * 0.5; mode = 'user'; lastInput = 1e15;
        draw(true);
      } else {
        lastInput = -1e9; kick();
      }
    });

    /* ---------- Размер сцены ---------- */
    var rq = 0;
    var onResize = function () {
      if (rq) return;
      rq = requestAnimationFrame(function () {
        rq = 0;
        var oldW = st.W, oldH = st.H;
        layout();
        if (oldW > 1 && (oldW !== st.W || oldH !== st.H)) {
          // сохранить положение лампы относительно сцены
          st.x = st.x / oldW * st.W; st.y = st.y / oldH * st.H;
          tx = tx / oldW * st.W; ty = ty / oldH * st.H;
          fromX = st.x; fromY = st.y;
          if (reduced) { st.x = st.seam; st.y = st.H * 0.5; }
        }
        draw(true);
      });
    };
    if ('ResizeObserver' in window) { new ResizeObserver(onResize).observe(stage); } else { PD.on(window, 'resize', onResize); }

    /* ---------- Потеря WebGL-контекста ---------- */
    if (renderer.kind === 'webgl') {
      PD.on(canvas, 'webglcontextlost', function (e) { e.preventDefault(); texReady = false; loop.stop(); });
      PD.on(canvas, 'webglcontextrestored', function () { if (renderer.restore()) build(); });
    }

    // Без анимации: лампа стоит на шве и показывает обе половины
    if (reduced) { mode = 'user'; lastInput = 1e15; }
    build();
  });
})();

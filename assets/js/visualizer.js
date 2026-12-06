(() => {
  const panel = document.querySelector('[data-wrap-lab]');
  if (!panel) return;

  const stage = panel.querySelector('.wrap-lab__stage');
  const source = stage.querySelector('.wrap-lab__source');
  const render = stage.querySelector('.wrap-lab__render');
  const previous = stage.querySelector('.wrap-lab__previous');
  const beam = stage.querySelector('.wrap-lab__beam');
  const light = stage.querySelector('.wrap-lab__light');
  const readout = stage.querySelector('.wrap-lab__readout');
  const colorReadout = panel.querySelector('[data-wrap-color]');
  const finishReadout = panel.querySelector('[data-wrap-finish]');
  const controls = panel.querySelector('.wrap-lab__controls');
  const inspector = panel.querySelector('.wrap-lab__inspect');
  const factory = panel.querySelector('[name="wrap-factory"]');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const colors = {
    blue: { hue: .635, saturation: 1, power: 1, value: 1, swatch: '#1a4fc4' },
    white: { hue: .128, saturation: .088, power: .46, value: .976, swatch: '#e6e3dc' },
    green: { hue: .441, saturation: .78, power: .94, value: .71, swatch: '#206451' },
    red: { hue: .968, saturation: .87, power: .95, value: .89, swatch: '#a7243e' },
    factory: { hue: .613, saturation: .075, power: 1.08, value: .64, swatch: '#58626e' }
  };
  const finishes = { gloss: 0, satin: .31, matte: .84 };
  const clamp = (value) => Math.min(1, Math.max(0, value));
  const hueChannel = (hue, channel, value, chroma) => {
    const position = (channel + hue * 6) % 6;
    return value - chroma * Math.max(0, Math.min(position, 4 - position, 1));
  };

  function buildRenderer() {
    const width = source.naturalWidth;
    const height = source.naturalHeight;
    render.width = previous.width = width;
    render.height = previous.height = height;
    const context = render.getContext('2d', { alpha: false, willReadFrequently: true });
    const previousContext = previous.getContext('2d', { alpha: false });
    if (!context || !previousContext) return;

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = width;
    maskCanvas.height = height;
    const maskContext = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!maskContext) return;

    return { width, height, context, previousContext, maskContext };
  }

  function paintData(renderer, mask) {
    const { width, height, context, maskContext } = renderer;
    maskContext.drawImage(mask, 0, 0, width, height);
    const maskPixels = maskContext.getImageData(0, 0, width, height).data;
    context.drawImage(source, 0, 0, width, height);
    const original = context.getImageData(0, 0, width, height);
    const recolored = context.createImageData(width, height);
    recolored.data.set(original.data);

    const paintOffsets = [];
    for (let offset = 0; offset < maskPixels.length; offset += 4) {
      if (maskPixels[offset + 3] > 4) paintOffsets.push(offset);
    }
    return { maskPixels, original, recolored, paintOffsets };
  }

  function drawPaint(renderer, data, color, finish) {
    const { context } = renderer;
    const { original, recolored, maskPixels, paintOffsets } = data;
    if (color === 'blue' && finish === 'gloss') {
      context.putImageData(original, 0, 0);
      return;
    }

    const profile = colors[color];
    const finishAmount = finishes[finish];
    const rgb = original.data;
    const destination = recolored.data;
    // The local mask isolates blue-painted panels, keeping glass, wheels and the studio unchanged.
    for (const offset of paintOffsets) {
      const r = rgb[offset] / 255;
      const g = rgb[offset + 1] / 255;
      const b = rgb[offset + 2] / 255;
      const value = Math.max(r, g, b);
      const delta = value - Math.min(r, g, b);
      const saturation = value > 0 ? delta / value : 0;
      const reflection = clamp((value - .48) / .45) * (1 - clamp((saturation - .08) / .83));
      const diffuseLift = Math.max(0, .56 - value) * .075;
      const bodyTone = Math.pow(value, profile.power) * profile.value;
      const tone = clamp(bodyTone - finishAmount * reflection * .43 + finishAmount * diffuseLift);
      const hue = color === 'blue' && delta > .012 ? (4 + (r - g) / delta) / 6 : profile.hue;
      const targetSaturation = color === 'blue' ? saturation : profile.saturation * Math.min(1, saturation / .74);
      const chroma = tone * targetSaturation * (1 - finishAmount * .19);
      const mix = maskPixels[offset + 3] / 255;
      destination[offset] = rgb[offset] + (hueChannel(hue, 5, tone, chroma) * 255 - rgb[offset]) * mix;
      destination[offset + 1] = rgb[offset + 1] + (hueChannel(hue, 3, tone, chroma) * 255 - rgb[offset + 1]) * mix;
      destination[offset + 2] = rgb[offset + 2] + (hueChannel(hue, 1, tone, chroma) * 255 - rgb[offset + 2]) * mix;
    }
    context.putImageData(recolored, 0, 0);
  }

  function mount(renderer, data) {
    let priorColor = 'blue';
    let priorFinish = 'gloss';
    let wipeAnimation;
    let beamAnimation;
    let lightAnimation;
    const canAnimate = typeof stage.animate === 'function';

    const stopWipe = () => {
      wipeAnimation?.cancel();
      beamAnimation?.cancel();
      previous.hidden = true;
    };

    function beginWipe() {
      const timing = { duration: 720, easing: 'cubic-bezier(.27,.76,.36,1)' };
      wipeAnimation = previous.animate([
        { clipPath: 'inset(0 0 0 0)' },
        { clipPath: 'inset(0 0 0 100%)' }
      ], timing);

      beamAnimation = beam.animate([
        { transform: 'translateX(-50%)', opacity: 0 },
        { transform: 'translateX(110%)', opacity: .8, offset: .19 },
        { transform: 'translateX(610%)', opacity: .75, offset: .91 },
        { transform: 'translateX(700%)', opacity: 0 }
      ], timing);
      wipeAnimation.onfinish = () => { previous.hidden = true; };
    }

    function showLight(loop) {
      lightAnimation?.cancel();
      light.style.opacity = '';
      light.style.backgroundPosition = '';
      if (reduceMotion.matches || !canAnimate) {
        if (loop) {
          light.style.opacity = 'var(--wrap-light-strength)';
          light.style.backgroundPosition = '53% 0';
        }
        return;
      }

      lightAnimation = light.animate([
        { backgroundPosition: '-105% 0', opacity: 0 },
        { backgroundPosition: '4% 0', opacity: 'var(--wrap-light-strength)', offset: .2 },
        { backgroundPosition: '142% 0', opacity: 'var(--wrap-light-strength)', offset: .68 },
        { backgroundPosition: '217% 0', opacity: 0, offset: .86 },
        { backgroundPosition: '217% 0', opacity: 0 }
      ], { duration: loop ? 2900 : 1510, iterations: loop ? Infinity : 1, easing: 'ease-in-out' });
    }

    function hideLight() {
      lightAnimation?.cancel();
      light.style.opacity = '';
      light.style.backgroundPosition = '';
    }

    function setSelection() {
      const colorRadio = controls.querySelector('[name="wrap-color"]:checked');
      const finishRadio = controls.querySelector('[name="wrap-finish"]:checked');
      const color = factory.checked ? 'factory' : colorRadio.value;
      const finish = factory.checked ? 'gloss' : finishRadio.value;
      if (color === priorColor && finish === priorFinish) return;

      stopWipe();
      const animate = canAnimate && !reduceMotion.matches;
      if (animate) {
        renderer.previousContext.drawImage(render, 0, 0);
        previous.hidden = false;
      }
      drawPaint(renderer, data, color, finish);
      colorReadout.textContent = factory.checked ? 'Исходная окраска' : colorRadio.labels[0].querySelector('.wrap-choice__name').textContent;
      finishReadout.textContent = factory.checked ? 'Графит' : finishRadio.labels[0].textContent.trim();
      readout.style.setProperty('--wrap-dot', colors[color].swatch);
      stage.dataset.finish = finish;
      priorColor = color;
      priorFinish = finish;
      if (animate) beginWipe();
    }

    controls.addEventListener('change', setSelection);
    inspector.addEventListener('click', () => {
      const active = inspector.getAttribute('aria-pressed') === 'true';
      inspector.setAttribute('aria-pressed', String(!active));
      if (active) hideLight();
      else showLight(true);
    });
    reduceMotion.addEventListener('change', () => {
      stopWipe();
      const active = inspector.getAttribute('aria-pressed') === 'true';
      if (active) showLight(true);
      else hideLight();
    });

    render.hidden = false;
    readout.hidden = false;
    controls.hidden = false;

    if ('IntersectionObserver' in window) {
      const entrance = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        entrance.disconnect();
        if (inspector.getAttribute('aria-pressed') === 'false') showLight(false);
      }, { threshold: .42 });
      entrance.observe(stage);
    }
  }

  async function activate() {
    try {
      const mask = new Image();
      mask.src = new URL('wrap-paint-mask.webp', source.currentSrc || source.src).href;
      await Promise.all([source.decode(), mask.decode()]);
      const renderer = buildRenderer();
      if (renderer) mount(renderer, paintData(renderer, mask));
    } catch {
      // The static photograph stays usable when a canvas, decoder or mask is unavailable.
    }
  }

  if ('IntersectionObserver' in window) {
    const preload = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      preload.disconnect();
      activate();
    }, { rootMargin: '620px' });
    preload.observe(stage);
  } else {
    activate();
  }
})();
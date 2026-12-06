(function (PD) {
  'use strict';
  if (!PD) return;

  PD.section('configurator', function (section) {
    const config = section.querySelector('[data-cfg]');
    if (!config) return;

    const get = selector => config.querySelector(selector);
    const colors = Array.from(config.querySelectorAll('.cfg-sw'));
    const finishes = Array.from(config.querySelectorAll('.cfg-finish__opt'));
    const factory = config.dataset.factory;
    const factoryName = config.dataset.factoryLabel;
    const frame = get('[data-cfg-car]');
    const base = get('[data-cfg-layer="base"]');
    const template = get('[data-cfg-tpl]');
    const compare = get('[data-cfg-compare]');
    const colorName = get('[data-cfg-name]');
    const finishName = get('[data-cfg-finish-name]');
    const finishGroup = get('[data-cfg-finishes]');
    const chip = get('.cfg-now__chip');
    const live = get('[data-cfg-live]');
    const finishClasses = ['car--gloss', 'car--satin', 'car--matte'];
    const selected = PD.store.get('wrap-preview', {});
    let comparing = false;
    let color = colors.find(button => button.dataset.id === (selected && selected.color))
      || colors.find(button => button.getAttribute('aria-checked') === 'true');
    let finish = finishes.find(button => button.dataset.finish === (selected && selected.finish)) || finishes[0];
    let previous;
    let overlay;

    const title = button => button ? button.textContent.trim() : '';

    function setLayer(layer, style) {
      layer.style.setProperty('--car-paint', style.hex);
      const car = layer.querySelector('.car');
      car.classList.remove(...finishClasses);
      car.classList.add('car--' + style.finish);
    }

    function clearWipe() {
      if (!overlay) return;
      const outgoing = overlay;
      overlay = null;
      outgoing.remove();
    }

    function paint(next, animate) {
      const old = previous;
      previous = next;
      clearWipe();
      setLayer(base, next);
      if (!animate || PD.reducedMotion || !old || old.hex === next.hex || !base.animate || !template) return;
      const layer = PD.el('div', { class: 'cfg-layer cfg-layer--wipe', 'aria-hidden': 'true' });
      layer.append(template.content.firstElementChild.cloneNode(true));
      setLayer(layer, old);
      overlay = layer;
      frame.append(layer);
      const wipe = layer.animate([
        { clipPath: 'inset(-5% -5% -5% -5%)' },
        { clipPath: 'inset(-5% -5% -5% 105%)' }
      ], { duration: 540, easing: 'cubic-bezier(.28,.65,.25,1)', fill: 'both' });
      frame.querySelector('.cfg-wipe-line').getAnimations().forEach(animation => animation.cancel());
      frame.querySelector('.cfg-wipe-line').animate([
        { left: '0%', opacity: 0 },
        { offset: .19, opacity: .8 },
        { offset: .78, opacity: .55 },
        { left: '100%', opacity: 0 }
      ], { duration: 540, easing: 'cubic-bezier(.28,.65,.25,1)' });
      wipe.finished.then(() => { if (overlay === layer) clearWipe(); }, () => {});
    }

    function checked(list, item) {
      list.forEach(button => {
        button.setAttribute('aria-checked', String(button === item));
        button.tabIndex = button === item ? 0 : -1;
      });
    }

    function render(animate, announce) {
      const preview = { hex: color ? color.dataset.hex : factory, finish: finish ? finish.dataset.finish : 'gloss' };
      checked(colors, color);
      checked(finishes, finish);
      colorName.textContent = color ? title(color) : factoryName;
      if (finish && finishName) {
        finishName.textContent = color ? title(finish) : '';
        finishGroup.dataset.active = finishes.indexOf(finish);
      }
      config.classList.toggle('is-factory', comparing);
      config.style.setProperty('--cfg-paint', preview.hex);
      config.dataset.finish = preview.finish;
      chip.style.setProperty('--sw', preview.hex);
      compare.setAttribute('aria-pressed', String(comparing));
      paint(comparing ? { hex: factory, finish: 'gloss' } : preview, animate);
      if (announce) live.textContent = comparing ? factoryName : [color ? title(color) : factoryName, title(finish)].filter(Boolean).join(', ');
    }

    function pick(button, type) {
      if (type === 'color') color = button;
      else finish = button;
      comparing = false;
      PD.store.set('wrap-preview', { color: color ? color.dataset.id : '', finish: finish ? finish.dataset.finish : 'gloss' });
      render(true, true);
    }

    function bindRadios(buttons, type) {
      buttons.forEach((button, index) => {
        button.disabled = false;
        button.addEventListener('click', () => pick(button, type));
        button.addEventListener('keydown', event => {
          let next;
          switch (event.key) {
            case 'ArrowRight':
            case 'ArrowDown':
              next = (index + 1) % buttons.length;
              break;
            case 'ArrowLeft':
            case 'ArrowUp':
              next = (index + buttons.length - 1) % buttons.length;
              break;
            case 'Home':
              next = 0;
              break;
            case 'End':
              next = buttons.length - 1;
              break;
            default:
              return;
          }
          event.preventDefault();
          pick(buttons[next], type);
          buttons[next].focus();
        });
      });
    }

    bindRadios(colors, 'color');
    bindRadios(finishes, 'finish');
    compare.hidden = !color;
    compare.addEventListener('click', () => { comparing = !comparing; render(true, true); });
    const cta = get('[data-cfg-book]');
    cta.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const detail = { service: cta.dataset.service, source: 'configurator' };
      if (color && finish) {
        detail.comment = 'Цвет плёнки: ' + title(color) + '. Фактура: ' + title(finish) + '.';
        detail.extra = { color: title(color), colorHex: color.dataset.hex, finish: title(finish) };
      }
      PD.book(detail);
    });

    const stopMotion = PD.listen('motion', state => { if (state.reduced) clearWipe(); });
    const stopEntrance = PD.inView(get('[data-cfg-stage]'), visible => {
      if (visible && !PD.reducedMotion) config.classList.add('is-revealed');
    }, { threshold: .35, once: true });
    render(false, false);
    return { destroy: () => { clearWipe(); stopMotion(); stopEntrance(); } };
  });
})(window.PD);

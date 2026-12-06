(function (PD) {
  'use strict';
  if (!PD) return;

  PD.section('pricing', function (section) {
    const calc = section.querySelector('[data-pc]');
    const priceList = section.querySelector('[data-pl]');
    if (priceList && !priceList.hasAttribute('data-keep-open')) priceList.open = false;
    if (!calc) return;

    const get = selector => calc.querySelector(selector);
    const cars = Array.from(calc.querySelectorAll('.pc-class__input'));
    const services = Array.from(calc.querySelectorAll('.pc-svc')).map(label => ({
      label,
      input: label.querySelector('.pc-svc__input'),
      price: label.querySelector('[data-pc-num]'),
      title: label.querySelector('.pc-svc__title').textContent.trim()
    }));
    const total = get('[data-pc-total]');
    const tray = get('[data-pc-break]');
    const template = get('[data-pc-tpl]');
    const mini = get('[data-pc-mini]');
    const miniTotal = get('[data-pc-mini-num]');
    const miniCount = get('[data-pc-mini-count]');
    const display = get('[data-pc-odo]');
    const count = get('[data-pc-count]');
    const className = get('[data-pc-class]');
    const live = get('[data-pc-live]');
    const cta = get('[data-pc-cta]');
    const chooser = get('[data-pc-services]');
    const bar = get('[data-pc-bar]');
    const track = get('[data-pc-track]');
    const meter = Array.from(calc.querySelectorAll('[data-pc-meter] i'));
    const ready = [];
    let activeCar = null;
    let calculation;
    let displayedAmount = null;
    let pulse;

    const priceLabel = value => 'от ' + PD.fmtMoney(value) + ' ₽';
    const serviceLabel = value => value + ' ' + PD.plural(value, 'услуга', 'услуги', 'услуг');
    const clearPulse = () => {
      chooser.classList.remove('is-nudge');
      window.clearTimeout(pulse);
    };

    function moveBar() {
      if (!bar || !activeCar) return;
      const segment = activeCar.closest('label');
      const y = segment.offsetTop + segment.offsetHeight;
      const x = segment.offsetLeft;
      bar.style.transform = 'translate(' + x + 'px, ' + y + 'px) scaleX(' + segment.offsetWidth / 100 + ')';
    }

    function makeBreakdown(service) {
      const row = template.content.firstElementChild.cloneNode(true);
      const remove = row.querySelector('button');
      row.querySelector('.pc-break__name').textContent = service.title;
      remove.setAttribute('aria-label', 'Убрать из расчёта: ' + service.title);
      remove.addEventListener('click', () => {
        service.input.checked = false;
        const remaining = calculation.services.filter(candidate => candidate !== service);
        const next = remaining.find(candidate => services.indexOf(candidate) > services.indexOf(service)) || remaining[remaining.length - 1];
        const nextButton = next ? next.row.querySelector('button') : service.input;
        render();
        nextButton.focus();
      });
      return row;
    }

    function render() {
      const car = cars.find(input => input.checked);
      const multiplier = car ? Number(car.dataset.km) : 1000;
      const label = car ? car.parentElement.querySelector('.pc-class__title').textContent.trim() : '';
      if (car && car !== activeCar) {
        if (activeCar) activeCar.parentElement.classList.remove('is-picked');
        activeCar = car;
        car.parentElement.classList.add('is-picked');
        className.textContent = label;
        moveBar();
      }

      let amount = 0;
      const selected = [];
      services.forEach(service => {
        const basePrice = Number(service.input.dataset.price);
        service.amount = Math.round(basePrice * multiplier / 10000) * 10;
        service.price.textContent = PD.fmtMoney(service.amount);
        service.label.classList.toggle('is-on', service.input.checked);
        if (service.input.checked) {
          amount += service.amount;
          selected.push(service);
        }
      });

      const quantity = selected.length;
      const quantityLabel = serviceLabel(quantity);
      calc.classList.toggle('is-empty', quantity === 0);
      if (quantity) cta.removeAttribute('aria-describedby');
      else cta.setAttribute('aria-describedby', 'pc-empty');
      count.textContent = quantityLabel;
      miniTotal.textContent = PD.fmtMoney(amount);
      miniCount.textContent = quantityLabel;
      mini.setAttribute('aria-label', quantity ? 'Итого ' + priceLabel(amount) + '. Перейти к составу расчёта' : 'Перейти к итогу расчёта');
      meter.forEach((lamp, index) => lamp.classList.toggle('is-lit', index < quantity));

      if (displayedAmount !== amount) {
        display.textContent = PD.fmtMoney(amount);
        if (displayedAmount !== null && quantity && !PD.reducedMotion && display.animate) {
          display.getAnimations().forEach(animation => animation.cancel());
          display.animate([
            { opacity: .46, transform: 'translateY(.16em)' },
            { opacity: 1, transform: 'none' }
          ], { duration: 440, easing: 'cubic-bezier(.16, 1, .3, 1)' });
        }
        displayedAmount = amount;
      }

      services.forEach(service => {
        if (service.input.checked) {
          if (!service.row) {
            service.row = makeBreakdown(service);
            service.row.classList.add('is-new');
            const following = services.slice(services.indexOf(service) + 1).find(item => item.row && item.input.checked);
            tray.insertBefore(service.row, following ? following.row : null);
          }
          service.row.querySelector('.pc-break__num').textContent = PD.fmtMoney(service.amount);
        } else if (service.row) {
          service.row.remove();
          service.row = null;
        }
      });
      live.textContent = quantity ? [label, quantityLabel, 'Итого ' + priceLabel(amount)].filter(Boolean).join('. ') : 'Услуги пока не выбраны';
      calculation = { services: selected, amount, label, multiplier, classId: car ? car.value : '' };
    }

    calc.addEventListener('change', event => {
      if (!event.target.matches('.pc-class__input, .pc-svc__input')) return;
      clearPulse();
      render();
    });

    cta.addEventListener('click', () => {
      if (!calculation.services.length) {
        clearPulse();
        chooser.classList.add('is-nudge');
        chooser.scrollIntoView({ behavior: PD.reducedMotion ? 'auto' : 'smooth', block: 'center' });
        services[0].input.focus({ preventScroll: true });
        pulse = window.setTimeout(clearPulse, 1500);
        return;
      }
      const rows = calculation.services.map(service => ({ id: service.input.value, price: service.amount }));
      const brief = calculation.services.slice(0, 7).map(service => service.title).join(', ');
      const additional = calculation.services.length > 7 ? ' и ещё ' + (calculation.services.length - 7) : '';
      const comment = [
        calculation.label && 'Класс: ' + calculation.label,
        'Услуги: ' + brief + additional,
        'Предварительный итог: ' + priceLabel(calculation.amount)
      ].filter(Boolean).join('\n');
      PD.book({
        service: calculation.services[0].title,
        source: 'calculator',
        comment,
        extra: { class: calculation.classId, multiplier: calculation.multiplier / 1000, total: calculation.amount, services: rows }
      });
    });

    mini.addEventListener('click', () => {
      total.scrollIntoView({ behavior: PD.reducedMotion ? 'auto' : 'smooth', block: 'center' });
      cta.focus({ preventScroll: true });
    });

    if (track && 'ResizeObserver' in window) {
      const resize = new ResizeObserver(moveBar);
      resize.observe(track);
      ready.push(() => resize.disconnect());
    } else {
      ready.push(PD.on(window, 'resize', moveBar));
    }
    ready.push(PD.inView(total, visible => calc.classList.toggle('is-total-visible', visible), { threshold: .35 }));
    render();
    calc.classList.add('is-live');
    return { destroy: () => ready.forEach(stop => stop()) };
  });
})(window.PD);

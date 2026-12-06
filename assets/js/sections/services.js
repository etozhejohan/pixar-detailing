(function (PD) {
  'use strict';
  if (!PD) return;

  PD.section('services', function (section) {
    const data = section.querySelector('.svc-json');
    const list = section.querySelector('.svc-list');
    const stage = section.querySelector('.svc-car');
    if (!data || !list || !stage) return;

    const { zones, totalLabel } = JSON.parse(data.textContent);
    const car = stage.querySelector('.car');
    const markers = Array.from(car.querySelectorAll('.car__hotspot'));
    const chips = Array.from(section.querySelectorAll('.svc-chip'));
    const rows = Array.from(list.querySelectorAll('.svc-row'));
    const reset = section.querySelector('.svc-reset');
    const status = section.querySelector('.svc-status');
    const tag = stage.querySelector('.svc-tag');
    const art = section.querySelector('.svc-modal-art');
    const wide = window.matchMedia('(min-width: 1024px)');
    let active = '';
    let preview = '';
    let modal;

    function lightZone(svg, zone) {
      svg.classList.toggle('is-lit', !!zone);
      svg.querySelectorAll('.car__zone').forEach(part => part.classList.toggle('is-zone-lit', part.dataset.zone === zone));
    }

    function updateMode() {
      section.classList.toggle('is-wide', wide.matches);
      section.classList.toggle('is-narrow', !wide.matches);
      rows.forEach(row => {
        const summary = row.querySelector('summary');
        if (wide.matches) {
          summary.setAttribute('aria-haspopup', 'dialog');
          row.querySelector('details').open = false;
        } else {
          summary.removeAttribute('aria-haspopup');
        }
      });
      showPreview(preview);
    }

    function showPreview(zone) {
      preview = zone;
      const current = preview || active;
      const marker = markers.find(point => point.dataset.zone === current);
      lightZone(car, current);
      markers.forEach(point => point.classList.toggle('is-active', point === marker));
      tag.classList.toggle('is-on', Boolean(wide.matches && marker));
      if (!wide.matches || !marker) return;

      const position = marker.getBoundingClientRect();
      const bounds = stage.getBoundingClientRect();
      const x = position.left + position.width / 2 - bounds.left;
      const y = position.top + position.height / 2 - bounds.top;
      tag.querySelector('.svc-tag__name').textContent = zones[current].name;
      tag.querySelector('.svc-tag__meta').textContent = zones[current].meta;
      const half = tag.offsetWidth / 2;
      const shift = PD.clamp(x, half + 6, Math.max(half + 6, bounds.width - half - 6)) - x;
      tag.style.setProperty('--x', x + 'px');
      tag.style.setProperty('--y', y + 'px');
      tag.style.setProperty('--dx', shift + 'px');
      tag.classList.toggle('is-below', y < tag.offsetHeight + 30);
    }

    function select(zone) {
      active = zone;
      status.textContent = zone ? zones[zone].name + ' · ' + zones[zone].meta : 'Все услуги · ' + totalLabel;
      reset.hidden = !zone;
      chips.forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.zone === zone)));
      rows.forEach(row => {
        const match = row.dataset.zone === zone;
        row.hidden = Boolean(zone && !match);
        row.classList.toggle('is-match', match);
        if (row.hidden) row.querySelector('details').open = false;
      });
      showPreview('');
    }

    function openDetails(row) {
      if (modal) modal.close();
      const info = zones[row.dataset.zone];
      const article = PD.el('article', { class: 'svc-detail' });
      const figure = PD.el('div', { class: 'svc-detail__art', 'aria-hidden': 'true' });
      const detailCar = art.content.firstElementChild.cloneNode(true);
      lightZone(detailCar, row.dataset.zone);
      const artLabel = PD.el('div', { class: 'svc-detail__zone' }, [
        PD.el('span', { class: 'svc-detail__led' }),
        info.name
      ]);
      figure.append(artLabel, detailCar);

      const name = row.querySelector('.svc-row__title').textContent.trim();
      const title = PD.el('h3', { class: 'svc-detail__title', tabindex: '-1', autofocus: true, text: name });
      const body = PD.el('div', { class: 'svc-detail__body' }, [title]);
      const short = row.querySelector('.svc-row__short');
      if (short) body.append(PD.el('p', { class: 'svc-detail__short', text: short.textContent }));
      const price = row.querySelector('.svc-row__price').cloneNode(true);
      price.className = 'svc-detail__price';
      body.append(price, row.querySelector('.svc-row__body').cloneNode(true));
      article.append(figure, body);
      modal = PD.modal.open({ content: article, label: name, className: 'svc-modal', onClose: () => { modal = null; } });
    }

    chips.forEach(chip => {
      chip.addEventListener('click', () => select(chip.dataset.zone));
      chip.addEventListener('focus', () => showPreview(chip.dataset.zone));
      chip.addEventListener('blur', () => showPreview(''));
    });
    reset.addEventListener('click', () => {
      chips[0].focus();
      select('');
    });

    markers.forEach((marker, index) => {
      const zone = marker.dataset.zone;
      if (!zones[zone]) {
        marker.classList.add('is-off');
        return;
      }
      marker.style.setProperty('--i', index);
      marker.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') showPreview(zone); });
      marker.addEventListener('pointerleave', () => showPreview(''));
      marker.addEventListener('click', () => select(active === zone ? '' : zone));
    });

    rows.forEach((row, index) => {
      const details = row.querySelector('details');
      const summary = row.querySelector('summary');
      const zone = row.dataset.zone;
      row.style.setProperty('--i', index);
      row.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'mouse') return;
        row.classList.add('is-hover');
        showPreview(zone);
      });
      row.addEventListener('pointerleave', () => {
        row.classList.remove('is-hover');
        showPreview('');
      });
      row.addEventListener('focusin', () => showPreview(zone));
      row.addEventListener('focusout', event => {
        if (!row.contains(event.relatedTarget)) showPreview('');
      });
      details.addEventListener('toggle', () => row.classList.toggle('is-open', details.open));
      summary.addEventListener('click', event => {
        if (!wide.matches) return;
        event.preventDefault();
        openDetails(row);
      });
    });

    const stopMotion = PD.inView(stage, visible => section.classList.toggle('is-live', visible), { threshold: .12 });
    const stopEntrance = PD.inView(list, visible => {
      if (visible && !PD.reducedMotion) list.classList.add('is-ignited');
    }, { threshold: .04, once: true });
    const stopResize = PD.on(window, 'resize', () => { if (active || preview) showPreview(preview); });
    wide.addEventListener('change', updateMode);
    updateMode();
    select('');
    return { destroy: () => {
      stopMotion();
      stopEntrance();
      stopResize();
      wide.removeEventListener('change', updateMode);
    } };
  });
})(window.PD);

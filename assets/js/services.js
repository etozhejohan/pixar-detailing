(() => {
  const section = document.getElementById('services');
  if (!section) return;

  const map = section.querySelector('.service-map');
  const points = map.querySelector('.service-map__points');
  const panels = Array.from(section.querySelectorAll('[data-service-zone]'));

  function syncSelection() {
    const expanded = panels.find((panel) => panel.open);
    const zone = expanded?.dataset.serviceZone || '';
    map.dataset.selected = zone;

    for (const point of points.querySelectorAll('[data-service-spot]')) {
      point.setAttribute('aria-expanded', String(point.dataset.serviceSpot === zone));
      point.firstElementChild.textContent = point.dataset.serviceSpot === zone ? '−' : '+';
    }
  }

  for (const panel of panels) {
    panel.addEventListener('toggle', () => {
      if (panel.open) {
        for (const otherPanel of panels) {
          if (otherPanel !== panel) otherPanel.open = false;
        }
      }
      syncSelection();
    });
  }

  points.addEventListener('click', (event) => {
    const point = event.target.closest('[data-service-spot]');
    if (!point) return;

    const panel = panels.find((item) => item.dataset.serviceZone === point.dataset.serviceSpot);
    const expandPanel = !panel.open;

    for (const otherPanel of panels) {
      otherPanel.open = otherPanel === panel && expandPanel;
    }
    syncSelection();
  });

  syncSelection();
  points.hidden = false;
  section.querySelector('[data-service-hint]').hidden = false;
})();

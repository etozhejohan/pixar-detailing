(() => {
  const section = document.getElementById('services');
  if (!section) return;

  const map = section.querySelector('.service-map');
  const scene = map.querySelector('.service-map__scene');
  const points = map.querySelector('.service-map__points');
  const hint = section.querySelector('[data-service-hint]');
  const panels = Array.from(section.querySelectorAll('[data-service-zone]'));

  function syncSelection() {
    const expanded = panels.find((panel) => panel.open);
    const zone = expanded?.dataset.serviceZone || '';
    map.dataset.selected = zone;

    for (const point of points.querySelectorAll('[data-service-spot]')) {
      const isExpanded = point.dataset.serviceSpot === zone;
      point.setAttribute('aria-expanded', String(isExpanded));
      point.querySelector('.service-map__pin').textContent = isExpanded ? '−' : '+';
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

  if (typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      map.classList.add('is-lit');
      observer.disconnect();
    }, { threshold: 0.32 });
    observer.observe(scene);
  }

  const cursorMotion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  scene.addEventListener('pointermove', (event) => {
    if (!cursorMotion.matches || event.pointerType !== 'mouse') return;

    const bounds = scene.getBoundingClientRect();
    scene.style.setProperty('--pointer-x', ((event.clientX - bounds.left) / bounds.width * 100).toFixed(1) + '%');
    scene.style.setProperty('--pointer-y', ((event.clientY - bounds.top) / bounds.height * 100).toFixed(1) + '%');
  }, { passive: true });

  syncSelection();
  points.hidden = false;
  hint.hidden = false;
})();

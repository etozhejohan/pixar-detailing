const comparisonRange = document.querySelector('#comparison-position');

if (comparisonRange) {
  const comparisonWindow = comparisonRange.closest('[data-comparison-window]');
  const comparisonHint = document.querySelector('[data-comparison-hint]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const beforeCaption = comparisonWindow.querySelector('.comparison__caption--before');
  const afterCaption = comparisonWindow.querySelector('.comparison__caption--after');
  let observer;
  let sweepFrame;
  let minimumBefore;
  let minimumAfter;

  function measureCaptions() {
    const width = comparisonWindow.clientWidth;
    minimumBefore = 100 * (beforeCaption.offsetWidth + parseFloat(getComputedStyle(beforeCaption).left) + 5) / width;
    minimumAfter = 100 * (afterCaption.offsetWidth + parseFloat(getComputedStyle(afterCaption).right) + 5) / width;
    updateComparison();
  }

  function drawComparison(before) {
    comparisonWindow.style.setProperty('--comparison-position', `${before}%`);
    comparisonWindow.toggleAttribute('data-hide-before', before < minimumBefore);
    comparisonWindow.toggleAttribute('data-hide-after', 100 - before < minimumAfter);
  }

  function updateComparison() {
    const before = comparisonRange.valueAsNumber;
    drawComparison(before);
    comparisonRange.setAttribute('aria-valuetext', `${before} % до полировки, ${100 - before} % после`);
  }

  function stopSweep() {
    observer?.disconnect();
    cancelAnimationFrame(sweepFrame);
    sweepFrame = undefined;
    updateComparison();
  }

  function playSweep() {
    const segments = [
      { duration: 330, start: 50, end: 27 },
      { duration: 670, start: 27, end: 71 },
      { duration: 420, start: 71, end: 50 },
    ];
    let activeSegment = 0;
    let startedAt;

    function tick(now) {
      startedAt ??= now;
      const { duration, start, end } = segments[activeSegment];
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = (1 - Math.cos(progress * Math.PI)) / 2;
      drawComparison(start + (end - start) * eased);

      if (progress === 1) {
        activeSegment += 1;
        startedAt = now;
        if (activeSegment === segments.length) {
          stopSweep();
          return;
        }
      }

      sweepFrame = requestAnimationFrame(tick);
    }

    sweepFrame = requestAnimationFrame(tick);
  }

  measureCaptions();
  comparisonRange.addEventListener('input', stopSweep);
  comparisonRange.addEventListener('pointerdown', stopSweep, { once: true });
  comparisonRange.addEventListener('focus', stopSweep, { once: true });
  window.addEventListener('resize', measureCaptions);
  reducedMotion.addEventListener('change', stopSweep);
  comparisonRange.hidden = false;
  comparisonHint.hidden = false;

  if (!reducedMotion.matches && 'IntersectionObserver' in window) {
    observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= .55) {
        observer.disconnect();
        playSweep();
      }
    }, { threshold: .55 });
    observer.observe(comparisonWindow);
  }
}

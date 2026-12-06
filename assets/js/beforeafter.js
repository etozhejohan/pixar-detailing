const comparisonRange = document.querySelector('#comparison-position');

if (comparisonRange) {
  const comparisonWindow = comparisonRange.closest('[data-comparison-window]');
  const comparisonHint = document.querySelector('[data-comparison-hint]');

  function updateComparison() {
    const before = comparisonRange.valueAsNumber;
    comparisonWindow.style.setProperty('--comparison-position', `${before}%`);
    comparisonWindow.toggleAttribute('data-hide-before', before < 12);
    comparisonWindow.toggleAttribute('data-hide-after', before > 82);
    comparisonRange.setAttribute('aria-valuetext', `${before} % до полировки, ${100 - before} % после`);
  }

  updateComparison();
  comparisonRange.addEventListener('input', updateComparison);
  comparisonRange.hidden = false;
  comparisonHint.hidden = false;
}

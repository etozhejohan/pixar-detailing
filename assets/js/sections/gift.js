(function () {
  'use strict';

  const PD = window.PD;
  if (!PD || !PD.data.newyear) return;

  PD.ready(function () {
    const section = document.getElementById('gift');
    if (!section) return;

    section.addEventListener('click', function (event) {
      const link = event.target.closest && event.target.closest('[data-gift-amount]');
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const amount = Number(link.dataset.giftAmount);
      if (!Number.isSafeInteger(amount) || amount <= 0) return;

      event.preventDefault();
      PD.book({
        service: 'Подарочный сертификат',
        comment: 'Номинал сертификата: ' + PD.fmtMoney(amount) + ' ₽.',
        source: 'gift',
        extra: { amount: amount }
      });
    });

    const countdown = section.querySelector('[data-gift-countdown]');
    const target = Date.parse(PD.data.newyear.target || '');
    if (!countdown || !Number.isFinite(target)) return;

    const days = countdown.querySelector('[data-gift-days]');
    const hours = countdown.querySelector('[data-gift-hours]');
    const minutes = countdown.querySelector('[data-gift-minutes]');
    let timer;

    function tick() {
      window.clearTimeout(timer);
      const enabled = document.documentElement.classList.contains('is-newyear');
      const remaining = target - Date.now();
      countdown.hidden = !enabled || remaining <= 0;
      if (countdown.hidden || document.hidden) return;

      const totalMinutes = Math.ceil(remaining / 60000);
      days.textContent = Math.floor(totalMinutes / 1440);
      hours.textContent = Math.floor(totalMinutes % 1440 / 60);
      minutes.textContent = totalMinutes % 60;
      timer = window.setTimeout(tick, remaining % 60000 + 100);
    }

    PD.listen('newyear', tick);
    document.addEventListener('visibilitychange', tick);
    tick();
  });
})();

(function () {
  'use strict';

  var PD = window.PD;
  if (!PD || !PD.consent) return;

  PD.ready(function () {
    var banner = document.querySelector('[data-cookie-banner]');
    var dialog = document.querySelector('[data-cookie-dialog]');
    var scopes = Array.from(document.querySelectorAll('.ext-embed[data-ext-src]'));
    var settingsLink = document.querySelector('button[data-cookie-settings]:not(.cookie-note__action)');
    if (settingsLink) settingsLink.hidden = false;
    var metrika = PD.data.metrika || {};
    var analyticsId = /^[0-9]{5,12}$/.test(String(metrika.id || '')) ? Number(metrika.id) : null;
    var metrikaScript = null;
    var frames = new Map();

    function showSettings() {
      if (!dialog || typeof dialog.showModal !== 'function') return false;
      var analytics = dialog.querySelector('[name="analytics"]');
      if (analytics) analytics.checked = PD.consent.has('analytics');
      dialog.querySelector('[name="external"]').checked = PD.consent.has('external');
      if (!dialog.open) dialog.showModal();
      return true;
    }

    function frameUrl(scope) {
      try {
        var url = new URL(scope.dataset.extSrc);
        var knownPath = /^\/(?:map-widget\/v1\/|maps-reviews-widget\/[0-9]+\/?$)/.test(url.pathname);
        if (url.origin === 'https://yandex.ru' && knownPath && !url.username && !url.password) return url.href;
      } catch (error) {
        return '';
      }
      return '';
    }

    function mountFrame(scope) {
      if (frames.has(scope) || !PD.consent.has('external')) return;
      var url = frameUrl(scope);
      if (!url) return;
      var height = Math.round(Number(scope.dataset.extHeight));
      var iframe = document.createElement('iframe');
      iframe.className = 'ext-embed__frame';
      iframe.title = scope.dataset.extTitle || 'Встроенное содержимое Яндекса';
      iframe.height = String(height >= 180 && height <= 1400 ? height : 420);
      iframe.loading = 'lazy';
      iframe.referrerPolicy = 'no-referrer';
      iframe.src = url;
      scope.append(iframe);
      var placeholder = scope.querySelector('.ext-embed__ph');
      if (placeholder) placeholder.hidden = true;
      frames.set(scope, iframe);
    }

    function removeFrame(scope) {
      var frame = frames.get(scope);
      if (!frame) return;
      frame.remove();
      frames.delete(scope);
      var placeholder = scope.querySelector('.ext-embed__ph');
      if (placeholder) placeholder.hidden = false;
    }

    function startAnalytics() {
      if (!analyticsId || metrikaScript) return;
      var queue = function () { queue.a.push(arguments); };
      queue.a = [];
      queue.l = Date.now();
      window.ym = window.ym || queue;
      window.ym(analyticsId, 'init', { accurateTrackBounce: true, webvisor: !!metrika.webvisor, disableYtm: true });
      metrikaScript = document.createElement('script');
      metrikaScript.async = true;
      metrikaScript.src = 'https://mc.yandex.ru/metrika/tag.js';
      metrikaScript.addEventListener('error', function () {
        metrikaScript.remove();
        metrikaScript = null;
        if (window.ym === queue) delete window.ym;
      }, { once: true });
      document.head.append(metrikaScript);
    }

    function clearAnalyticsData() {
      var prefixes = /^_?ym(?:_|[0-9])/;
      document.cookie.split(';').forEach(function (item) {
        var key = item.split('=')[0].trim();
        if (prefixes.test(key)) document.cookie = key + '=; Path=/; Max-Age=0; SameSite=Lax';
      });
      try {
        Object.keys(window.localStorage).filter(function (key) { return prefixes.test(key); }).forEach(function (key) {
          window.localStorage.removeItem(key);
        });
      } catch (error) {
        /* Настройки браузера могут запрещать локальное хранилище. */
      }
    }

    function sync() {
      if (banner) banner.hidden = PD.consent.decided();
      if (PD.consent.has('external')) scopes.forEach(mountFrame);
      else scopes.forEach(removeFrame);
      if (PD.consent.has('analytics')) {
        startAnalytics();
      } else if (metrikaScript) {
        metrikaScript.remove();
        metrikaScript = null;
        if (window.ym && Array.isArray(window.ym.a)) window.ym.a.length = 0;
        clearAnalyticsData();
        window.location.reload();
      }
    }

    function choose(analytics, external) {
      if (dialog && dialog.open) dialog.close();
      PD.consent.set({ analytics: !!analytics, external: !!external });
    }

    document.addEventListener('click', function (event) {
      var trigger = event.target.closest('[data-cookie-settings], [data-cookie-allow], [data-cookie-deny], [data-cookie-close], [data-ext-load]');
      if (!trigger) return;
      if (trigger.hasAttribute('data-cookie-settings')) {
        if (showSettings()) event.preventDefault();
      } else if (trigger.hasAttribute('data-cookie-allow')) {
        choose(analyticsId !== null, true);
      } else if (trigger.hasAttribute('data-cookie-deny')) {
        choose(false, false);
      } else if (trigger.hasAttribute('data-cookie-close')) {
        if (dialog && dialog.open) dialog.close();
      } else {
        var scope = trigger.closest('.ext-embed');
        if (!scope || !frameUrl(scope)) return;
        event.preventDefault();
        choose(PD.consent.has('analytics'), true);
        var frame = frames.get(scope);
        if (frame) frame.focus({ preventScroll: true });
      }
    });

    if (dialog) dialog.addEventListener('submit', function (event) {
      event.preventDefault();
      var selected = new FormData(event.target);
      choose(selected.has('analytics'), selected.has('external'));
    });
    PD.consent.onChange(sync);
    document.addEventListener('pd:consent:reset', sync);
    sync();
  });
}());

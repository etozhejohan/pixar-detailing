(function () {
  'use strict';
  var PD = window.PD;
  if (!PD) return;

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function phoneDigits(value) {
    var digits = value.replace(/\D/g, '');
    if (digits.length === 11 && /^[78]/.test(digits)) return digits.slice(1);
    if (value.trim().indexOf('+') === 0) return '';
    return digits;
  }

  function maskedPhone(digits) {
    if (!digits) return '+7';
    var value = '+7 (' + digits.slice(0, 3);
    if (digits.length > 3) value += ') ' + digits.slice(3, 6);
    if (digits.length > 6) value += '-' + digits.slice(6, 8);
    if (digits.length > 8) value += '-' + digits.slice(8, 10);
    return value;
  }

  function maskPhone(input, event) {
    if (event.isComposing || input.selectionStart !== input.value.length) return;
    var raw = input.value.trim();
    var digits = raw.replace(/\D/g, '');
    if (!digits) {
      input.value = '';
      return;
    }
    if (/[^\d\s()+.\-]/.test(raw) || (raw[0] === '+' && !raw.startsWith('+7'))) return;
    if (raw.startsWith('+7') || (digits.length !== 10 && /^[78]/.test(digits))) {
      digits = digits.slice(1);
    }
    if (digits.length <= 10) input.value = maskedPhone(digits);
  }

  function mapLamp(section) {
    var map = section.querySelector('[data-bk-map]');
    if (!map) return;
    var art = map.querySelector('svg');
    var grid = art.querySelector('[data-bk-map-grid]');
    var lamp = art.querySelector('[data-bk-lamp]');
    if (!grid || !lamp || typeof art.createSVGPoint !== 'function') return;

    var point = art.createSVGPoint();
    var frame = 0;
    map.addEventListener('pointermove', function (event) {
      if (PD.reducedMotion || event.pointerType !== 'mouse') return;
      point.x = event.clientX;
      point.y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(function () {
        frame = 0;
        var transform = grid.getScreenCTM();
        if (!transform || PD.reducedMotion) return;
        var local = point.matrixTransform(transform.inverse());
        lamp.setAttribute('cx', local.x);
        lamp.setAttribute('cy', local.y);
      });
    });
    function resetLamp() {
      cancelAnimationFrame(frame);
      frame = 0;
      lamp.setAttribute('cx', '470');
      lamp.setAttribute('cy', '160');
    }
    map.addEventListener('pointerleave', resetLamp);
    PD.listen('motion', function (detail) {
      if (detail.reduced) resetLamp();
    });
  }

  PD.section('booking', function (section) {
    mapLamp(section);
    var form = section.querySelector('[data-bk-form]');
    if (!form || typeof window.fetch !== 'function' || typeof FormData !== 'function') return;

    var panel = section.querySelector('[data-bk-panel]');
    var alertBox = form.querySelector('[data-bk-alert]');
    var alertText = form.querySelector('[data-bk-alert-text]');
    var reload = form.querySelector('[data-bk-reload]');
    var send = form.querySelector('[data-bk-submit]');
    var sendLabel = form.querySelector('[data-bk-submit-label]');
    var idleLabel = sendLabel.textContent;
    var success = section.querySelector('[data-bk-ok]');
    var successTitle = success.querySelector('[data-bk-ok-title]');
    var successNumber = success.querySelector('[data-bk-ok-num]');
    var successPhone = success.querySelector('[data-bk-ok-phone]');
    var defaultError = form.dataset.errorText;
    var fields = {};
    form.querySelectorAll('[data-field]').forEach(function (container) {
      fields[container.dataset.field] = {
        control: container.querySelector('input, select, textarea'),
        notice: container.querySelector('[data-bk-error]')
      };
    });

    var phone = fields.phone.control;
    var comment = fields.comment.control;
    var service = fields.service.control;
    var counter = form.querySelector('[data-bk-count]');
    var info = { previousComment: '', customOption: null };
    var inFlight = false;
    var token = form.elements.namedItem('token');
    // Возраст токена считаем от загрузки страницы или ответа API, без часов устройства.
    var tokenStarted = 0;
    var apiUrl = new URL(form.action, window.location.href);

    function updateCount() {
      counter.textContent = comment.value.length + ' / ' + comment.maxLength;
    }

    function fieldError(field, message) {
      if (message) field.control.setAttribute('aria-invalid', 'true');
      else field.control.removeAttribute('aria-invalid');
      field.notice.textContent = message;
    }

    function showAlert(message, refresh) {
      alertText.textContent = message;
      reload.hidden = !refresh;
      alertBox.hidden = !message;
    }

    function showErrors(errors, message) {
      var first;
      Object.keys(fields).forEach(function (key) {
        var text = typeof errors[key] === 'string' ? errors[key] : '';
        fieldError(fields[key], text);
        if (text && !first) first = fields[key].control;
      });
      showAlert(message || '');
      if (first) first.focus();
    }

    function validate() {
      var errors = {};
      var name = fields.name.control.value.trim();
      var date = fields.date.control;
      if (!name) errors.name = 'Напишите, как к вам обращаться.';
      else if ((name.match(/\p{L}/gu) || []).length < 2) errors.name = 'Нужно хотя бы две буквы.';
      else if (/https?:|www\.|:\/\/|[<>{}\[\]@\\/]/iu.test(name)) errors.name = 'В имени не должно быть ссылок и служебных символов.';
      if (!phone.value.trim() || /^\+?[78]$/.test(phone.value.trim())) {
        errors.phone = 'Укажите телефон, чтобы мы могли перезвонить.';
      } else if (/[^\d\s()+.\-]/.test(phone.value) || !/^[3-9]\d{9}$/.test(phoneDigits(phone.value))) {
        errors.phone = 'Проверьте номер: нужны 10 цифр после +7.';
      }
      if (date.validity.badInput) errors.date = 'Проверьте дату.';
      else if (date.value && date.value < date.min) errors.date = 'Выберите дату не раньше сегодняшней.';
      else if (date.value && date.value > date.max) errors.date = 'Выберите дату в пределах года.';
      if (!fields.consent.control.checked) errors.consent = 'Отметьте согласие на обработку персональных данных.';
      return errors;
    }

    function setBusy(busy) {
      inFlight = busy;
      send.setAttribute('aria-disabled', String(busy));
      form.setAttribute('aria-busy', String(busy));
      sendLabel.textContent = busy ? 'Отправляем…' : idleLabel;
    }

    function showSuccess(formatted) {
      form.hidden = true;
      form.reset();
      success.hidden = false;
      successPhone.textContent = formatted;
      successNumber.hidden = !formatted;
      panel.classList.add('is-sent');
      if (!PD.reducedMotion) panel.classList.add('is-animated');
      successTitle.focus();
    }

    function reopen() {
      if (!success.hidden) {
        success.hidden = true;
        panel.classList.remove('is-sent', 'is-animated');
        form.hidden = false;
        info.previousComment = '';
        if (info.customOption) {
          info.customOption.remove();
          info.customOption = null;
        }
        showErrors({});
        updateCount();
      }
    }

    function prefill(detail) {
      if (inFlight) return;
      reopen();
      var title = typeof detail.service === 'string' ? detail.service.trim().slice(0, 120) : '';
      var selected = Array.from(service.options).find(function (option) { return option.value === title; });
      if (info.customOption && info.customOption !== selected) {
        info.customOption.remove();
        info.customOption = null;
      }
      if (!selected && title) {
        info.customOption = new Option(title, title);
        service.add(info.customOption);
      }
      service.value = title || service.options[0].value;

      var generated = typeof detail.comment === 'string' ? detail.comment.trim().slice(0, comment.maxLength) : '';
      var previous = info.previousComment;
      var manual = comment.value;
      if (previous && manual === previous) manual = '';
      else if (previous && manual.startsWith(previous + '\n\n')) manual = manual.slice(previous.length + 2);
      if (generated.length + manual.length + (manual && generated ? 2 : 0) <= comment.maxLength) {
        comment.value = [generated, manual].filter(Boolean).join('\n\n');
        info.previousComment = generated;
      }
      form.elements.namedItem('source').value = typeof detail.source === 'string' ? detail.source.slice(0, 40) : 'form';
      var extraField = form.elements.namedItem('extra');
      extraField.value = '';
      if (detail.extra && typeof detail.extra === 'object') {
        try {
          var extra = JSON.stringify(detail.extra);
          if (new Blob([extra]).size <= 4096) extraField.value = extra;
        } catch (_error) { /* Остальные поля можно отправить и без дополнительных данных. */ }
      }
      updateCount();
    }

    async function refreshToken() {
      var url = new URL(apiUrl.href);
      url.searchParams.set('action', 'token');
      var response = await fetch(url.href, { headers: { Accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin' });
      var result = await response.json();
      if (!response.ok || !result.ok || typeof result.token !== 'string') {
        throw new Error('Не удалось обновить форму');
      }
      token.value = result.token;
      tokenStarted = performance.now();
    }

    async function sendLead(payload) {
      var age = performance.now() - tokenStarted;
      if (age < 3100) await delay(3100 - age);
      payload.token = token.value;
      var response = await fetch(apiUrl.href, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      var result = await response.json();
      if (!result || typeof result !== 'object') throw new Error('Ответ формы не распознан');
      return result;
    }

    form.noValidate = true;
    form.addEventListener('input', function (event) {
      var field = fields[event.target.name];
      if (field && field.control === event.target) fieldError(field, '');
      if (event.target === phone) maskPhone(phone, event);
      if (event.target === comment) updateCount();
    });
    updateCount();
    PD.listen('booking:prefill', prefill);

    success.querySelector('[data-bk-again]').addEventListener('click', function (event) {
      event.preventDefault();
      reopen();
      var url = new URL(window.location.href);
      if (url.searchParams.has('lead')) {
        url.searchParams.delete('lead');
        url.searchParams.delete('reason');
        history.replaceState(history.state, '', url.href);
      }
      fields.name.control.focus();
    });
    window.addEventListener('pageshow', function (event) {
      if (event.persisted) fields.consent.control.checked = false;
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (inFlight) return;
      var errors = validate();
      if (Object.keys(errors).length) {
        showErrors(errors, 'Проверьте отмеченные поля.');
        return;
      }
      showErrors({});
      var payload = Object.fromEntries(new FormData(form));
      var digits = phoneDigits(payload.phone);
      payload.phone = '+7' + digits;
      setBusy(true);
      try {
        if (!token.value || performance.now() - tokenStarted > 7100000) await refreshToken();
        var result = await sendLead(payload);
        if (result.code === 'token') {
          await refreshToken();
          result = await sendLead(payload);
        }
        if (result.ok === true) {
          showSuccess(maskedPhone(digits));
        } else if (result.fields && typeof result.fields === 'object') {
          showErrors(result.fields, result.error);
        } else {
          var needsRefresh = result.code === 'consent_version';
          if (needsRefresh) fields.consent.control.checked = false;
          showAlert(typeof result.error === 'string' ? result.error : defaultError, needsRefresh);
          (needsRefresh ? reload : alertBox).focus();
        }
      } catch (_error) {
        showAlert(defaultError);
        alertBox.focus();
      } finally {
        setBusy(false);
      }
    });
  });
})();

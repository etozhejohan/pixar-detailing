(function () {
  'use strict';
  var PD = window.PD;
  if (!PD || !PD.modal) return;
  var current = null;

  function arrow(label, direction) {
    var mark = PD.el('span', { 'aria-hidden': 'true', text: direction === 'prev' ? '‹' : '›' });
    return PD.el('button', { type: 'button', class: 'work-lightbox__arrow', 'aria-label': label }, [mark]);
  }

  function open(items, index) {
    if (!Array.isArray(items) || !items[index] || !items[index].src) return null;
    if (current) current.close();

    var title = PD.el('p', { class: 'work-lightbox__title', text: 'Просмотр' });
    var stage = PD.el('div', { class: 'work-lightbox__stage' });
    var caption = PD.el('figcaption', { class: 'work-lightbox__caption' });
    var previous = arrow('Предыдущий файл', 'prev');
    var next = arrow('Следующий файл', 'next');
    var position = PD.el('p', { class: 'work-lightbox__position', role: 'status' });
    var controls = PD.el('div', { class: 'work-lightbox__controls', hidden: items.length < 2 }, [previous, position, next]);
    var figure = PD.el('figure', { class: 'work-lightbox__figure' }, [stage, caption]);
    var content = PD.el('div', { class: 'work-lightbox__content' }, [title, figure, controls]);
    var pointer = null;
    var media = null;
    var releaseModal = null;

    function clear() {
      pointer = null;
      if (media && media.tagName === 'VIDEO') {
        media.pause();
        media.removeAttribute('src');
        media.load();
      }
      media = null;
      stage.replaceChildren();
    }

    function render() {
      clear();
      var item = items[index];
      var captionText = item.caption || '';
      var isVideo = item.type === 'video';
      var asset = isVideo ? PD.el('video', {
        class: 'work-lightbox__asset',
        poster: item.poster || null,
        controls: true,
        playsinline: true,
        preload: 'metadata',
        'aria-label': item.alt || captionText || 'Видео'
      }) : PD.el('img', {
        class: 'work-lightbox__asset',
        alt: item.alt || captionText || 'Фото',
        width: item.w || null,
        height: item.h || null,
        draggable: 'false',
        decoding: 'async'
      });

      title.textContent = isVideo ? 'Видеозапись' : 'Фотография';
      caption.textContent = captionText;
      caption.hidden = !captionText;
      position.textContent = (index + 1) + ' из ' + items.length;
      stage.classList.toggle('work-lightbox__stage--photo', !isVideo);
      media = asset;
      asset.addEventListener('error', function () {
        if (media !== asset || asset.getAttribute('src') !== item.src) return;
        var fallback = PD.el('div', { class: 'work-lightbox__fallback', role: 'status' }, [
          PD.el('p', { text: 'Не удалось показать файл.' }),
          PD.el('a', { href: item.src, text: 'Открыть файл' })
        ]);
        asset.replaceWith(fallback);
      }, { once: true });
      stage.appendChild(asset);
      asset.setAttribute('src', item.src);
      if (isVideo) {
        var playback = asset.play();
        if (playback && playback.catch) playback.catch(function () {});
      }
    }

    function move(step) {
      index = (index + step + items.length) % items.length;
      render();
    }

    previous.addEventListener('click', function () { move(-1); });
    next.addEventListener('click', function () { move(1); });
    function onKey(event) {
      if (items.length < 2 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target.closest('video')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }

    stage.addEventListener('pointerdown', function (event) {
      if (items.length < 2 || event.pointerType !== 'touch' || !event.isPrimary || event.target.tagName !== 'IMG') return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    stage.addEventListener('pointercancel', function () { pointer = null; });
    stage.addEventListener('pointerup', function (event) {
      if (!pointer || pointer.id !== event.pointerId) return;
      var x = event.clientX - pointer.x;
      var y = event.clientY - pointer.y;
      pointer = null;
      if (Math.abs(x) > 46 && Math.abs(x) > Math.abs(y) * 1.4) move(x < 0 ? 1 : -1);
    });

    releaseModal = PD.modal.open({
      content: content,
      label: 'Просмотр фотографий и видео',
      className: 'work-lightbox',
      onClose: function () {
        clear();
        if (current === releaseModal) current = null;
      }
    });
    current = releaseModal;
    releaseModal.dialog.addEventListener('keydown', onKey);
    render();
    return releaseModal;
  }

  PD.lightbox = { open: open };
})();

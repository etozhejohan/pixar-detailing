(function () {
  'use strict';
  var PD = window.PD;
  if (!PD) return;

  PD.section('footer', function (section) {
    var sign = section.querySelector('.site-footer__sign');
    if (!sign) return;
    var wordmark = sign.querySelector('.fw');

    var timer = 0;
    var frame = 0;
    var pointer = 0;
    var sweep = null;

    function setLight(fraction) {
      sign.style.setProperty('--ft-light', fraction + '%');
    }

    function stopSweep() {
      cancelAnimationFrame(sweep);
      sweep = null;
      sign.classList.remove('is-lit');
    }

    function playSweep() {
      if (PD.reducedMotion || sweep !== null) return;
      var start = performance.now();
      sign.classList.add('is-lit');
      function draw(now) {
        var progress = Math.min(1, (now - start) / 760);
        setLight(-14 + 128 * progress);
        if (progress === 1) {
          stopSweep();
          setLight(46);
        } else {
          sweep = requestAnimationFrame(draw);
        }
      }
      sweep = requestAnimationFrame(draw);
    }

    sign.addEventListener('pointermove', function (event) {
      if (PD.reducedMotion || event.pointerType !== 'mouse') return;
      stopSweep();
      pointer = event.clientX;
      if (frame) return;
      frame = requestAnimationFrame(function () {
        frame = 0;
        var rect = wordmark.getBoundingClientRect();
        if (!rect.width) return;
        var fraction = PD.clamp((pointer - rect.left) * 100 / rect.width, 0, 100);
        sign.classList.add('is-lit');
        setLight(fraction);
      });
    });

    sign.addEventListener('pointerleave', function (event) {
      if (event.pointerType !== 'mouse') return;
      cancelAnimationFrame(frame);
      frame = 0;
      stopSweep();
      setLight(46);
    });

    sign.addEventListener('pointerup', function (event) {
      if (event.pointerType !== 'mouse') playSweep();
    });

    PD.inView(sign, function (visible) {
      if (visible && !PD.reducedMotion) {
        timer = setTimeout(playSweep, 150);
      }
    }, { threshold: .35, once: true });

    PD.listen('motion', function (detail) {
      if (!detail.reduced) return;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      stopSweep();
      setLight(46);
    });
  });
})();

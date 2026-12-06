(() => {
  const hero = document.querySelector(".hero");
  const controls = hero.querySelector(".reel");
  const play = controls.querySelector("[data-play]");
  const tracks = [...controls.querySelectorAll(".reel-tracks button")];
  const shots = [...hero.querySelectorAll(".hero-shot")];
  const titles = hero.querySelectorAll(".hero-heading");
  const descriptions = hero.querySelectorAll(".hero-lead");
  const primary = hero.querySelector(".hero-actions .button--primary");
  const actions = [
    ["#services", "Смотреть услуги"],
    ["#beforeafter", "Сравнить лак"],
    ["#works", "Примерить цвет"]
  ];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let playing = !reduce.matches;
  let visible = true;
  let index = 0;
  let clock;

  // Both exposures share the same responsive image and camera transform.
  for (const shot of shots) {
    const light = shot.querySelector("picture").cloneNode(true);
    light.className = "hero-exposure";
    shot.append(light);
  }

  function syncPlayback() {
    const running = playing && visible && !document.hidden;
    hero.classList.toggle("is-still", !running);
    play.classList.toggle("is-paused", !playing);
    play.setAttribute("aria-label", playing ? "Приостановить смену кадров" : "Включить смену кадров");
    if (running) clock.play();
    else clock.pause();
  }

  function show(next) {
    index = (next + shots.length) % shots.length;
    clock?.cancel();
    shots.forEach((shot, i) => {
      const current = i === index;
      shot.classList.toggle("is-current", current);
      titles[i].hidden = !current;
      descriptions[i].hidden = !current;
      if (current) tracks[i].setAttribute("aria-current", "true");
      else tracks[i].removeAttribute("aria-current");
    });
    const [href, label] = actions[index];
    primary.setAttribute("href", href);
    primary.querySelector("span").textContent = label;
    const bar = tracks[index].querySelector("span");
    clock = bar.animate(
      [{ transform: "scaleX(.08)" }, { transform: "scaleX(1)" }],
      { duration: 8500, fill: "both" }
    );
    clock.onfinish = () => show(index + 1);
    syncPlayback();
  }

  function select(next) {
    playing = false;
    hero.classList.add("is-manual");
    show(next);
  }

  tracks.forEach((track, i) => track.addEventListener("click", () => select(i)));
  for (const button of controls.querySelectorAll("[data-step]")) {
    button.addEventListener("click", () => select(index + Number(button.dataset.step)));
  }
  controls.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    select(index + (event.key === "ArrowRight" ? 1 : -1));
    tracks[index].focus();
  });
  play.addEventListener("click", () => {
    hero.classList.remove("is-manual");
    playing = !playing;
    syncPlayback();
  });
  // Keep a focused call to action stable while someone reads or activates it.
  primary.addEventListener("focus", () => {
    playing = false;
    syncPlayback();
  });
  let swipe;
  hero.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" || !event.isPrimary || event.target.closest("a, button")) return;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
    hero.setPointerCapture(event.pointerId);
  });
  hero.addEventListener("pointerup", (event) => {
    if (!swipe || swipe.id !== event.pointerId) return;
    const x = event.clientX - swipe.x;
    const y = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(x) > 52 && Math.abs(x) > Math.abs(y) * 1.5) select(index + (x < 0 ? 1 : -1));
  });
  hero.addEventListener("pointercancel", () => { swipe = null; });
  document.addEventListener("visibilitychange", syncPlayback);
  reduce.addEventListener("change", () => {
    playing = !reduce.matches;
    syncPlayback();
  });
  controls.hidden = false;
  show(0);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncPlayback();
  }).observe(hero);
})();

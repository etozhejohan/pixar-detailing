const toggle = document.querySelector(".menu-toggle");
const menu = document.getElementById("site-nav");
const narrow = matchMedia("(max-width: 820px)");

function setMenu(open) {
  toggle.setAttribute("aria-expanded", String(open));
  menu.hidden = narrow.matches && !open;
}

toggle.hidden = false;
setMenu(false);
toggle.addEventListener("click", () => {
  setMenu(toggle.getAttribute("aria-expanded") !== "true");
});

narrow.addEventListener("change", () => {
  const menuHadFocus = menu.contains(document.activeElement);
  setMenu(false);
  if (narrow.matches && menuHadFocus) toggle.focus();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && narrow.matches && !menu.hidden) {
    setMenu(false);
    toggle.focus();
  }
});

menu.addEventListener("click", (event) => {
  const link = event.target.closest("a[href^='#']");
  if (!link || !narrow.matches) return;
  setMenu(false);
  const target = document.querySelector(link.hash);
  if (target) {
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
});

// Reveal each heading as it enters. Content stays readable if scripting is off.
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const entrances = new Set();
  const reveal = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      reveal.unobserve(el);
      if (reduce.matches || el.contains(document.activeElement)) continue;
      const motion = el.animate(
        [
          { opacity: .12, transform: "translateY(24px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: 680, easing: "cubic-bezier(.17,.78,.25,1)" }
      );
      entrances.add(motion);
      motion.onfinish = () => entrances.delete(motion);
    }
  }, { rootMargin: "0px 0px -4% 0px" });
  document.querySelectorAll(
    ".section-kicker:not(.hero .section-kicker), .section-title, .section-lead, .process-list li, .faq-list details, .visit address, .visit .button"
  ).forEach((el) => reveal.observe(el));
  reduce.addEventListener("change", () => {
    for (const motion of entrances) motion.cancel();
    entrances.clear();
  });

  const links = [...menu.querySelectorAll("a")];
  const sections = links.map((link) => document.querySelector(link.hash));
  let pending = false;
  function updateNavigation() {
    pending = false;
    const current = sections.filter((section) => section.getBoundingClientRect().top <= innerHeight * .42).pop();
    for (const link of links) {
      if (link.hash === "#" + current?.id) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }
  function scheduleNavigation() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(updateNavigation);
  }
  addEventListener("scroll", scheduleNavigation, { passive: true });
  addEventListener("resize", scheduleNavigation);
  updateNavigation();
})();

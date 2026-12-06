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

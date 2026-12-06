(() => {
  const section = document.querySelector("[data-pricing]");
  if (!section) return;

  const money = new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0
  });
  const plurals = new Intl.PluralRules("ru-RU");
  const serviceWord = { one: "услуга", few: "услуги", many: "услуг", other: "услуг" };
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const emptyLabel = "Выберите услуги";
  const classes = Array.from(section.querySelectorAll("[data-price-class]"));
  const services = Array.from(section.querySelectorAll("[data-price-service]")).map((input) => ({
    input,
    cost: input.closest(".price-option").querySelector("[data-price-row]")
  }));
  const wrap = section.querySelector("[data-price-wrap]");
  const wrapOptions = Array.from(wrap.querySelectorAll("[data-price-label]"));
  const result = section.querySelector("[data-price-result]");
  const display = section.querySelector("[data-price-display]");
  const meter = section.querySelectorAll(".price-meter span");
  const countLabel = section.querySelector("[data-price-count]");
  const clear = section.querySelector("[data-price-clear]");
  const defaultClass = classes.find((input) => input.defaultChecked);

  let timer = 0;
  let visibleTotal = 0;
  let targetTotal = 0;

  function displayTotal(total, empty = total === 0) {
    visibleTotal = total;
    display.toggleAttribute("data-price-empty", empty);
    display.textContent = empty ? emptyLabel : money.format(total);
  }

  function animateTotal(total, animate) {
    cancelAnimationFrame(timer);
    targetTotal = total;

    if (!animate || motion.matches || total === visibleTotal) {
      displayTotal(total);
      return;
    }

    const startTotal = visibleTotal;
    const start = performance.now();

    function glide(now) {
      const progress = Math.min(1, (now - start) / 420);
      const ease = 1 - (1 - progress) ** 3;
      const amount = Math.round((startTotal + (total - startTotal) * ease) / 10) * 10;
      displayTotal(amount, progress === 1 && total === 0);

      if (progress < 1) timer = requestAnimationFrame(glide);
    }

    timer = requestAnimationFrame(glide);
  }

  function update(animate = false) {
    const rate = Number(classes.find((input) => input.checked).value);
    const roundPrice = (base) => Math.round(base * rate / 1000) * 10;
    let total = roundPrice(Number(wrap.value));
    let count = Number(wrap.value !== "0");

    for (const { input, cost } of services) {
      const rowPrice = roundPrice(Number(input.value));
      const nextCost = money.format(rowPrice);
      if (cost.textContent !== nextCost) {
        cost.textContent = nextCost;
        if (animate && !motion.matches) {
          cost.getAnimations().forEach((animation) => animation.cancel());
          cost.animate([{ opacity: 0.3, transform: "translateY(4px)" }, { opacity: 1, transform: "translateY(0)" }], {
            duration: 300,
            easing: "cubic-bezier(.18,.75,.3,1)"
          });
        }
      }
      if (input.checked) {
        total += rowPrice;
        count += 1;
      }
    }

    for (const option of wrapOptions) {
      const nextOption = option.dataset.priceLabel + " · " + money.format(roundPrice(Number(option.value)));
      if (option.textContent !== nextOption) option.textContent = nextOption;
    }

    const nextResult = total ? money.format(total) : emptyLabel;
    if (result.textContent !== nextResult) result.textContent = nextResult;
    if (!animate || total !== targetTotal) animateTotal(total, animate);
    meter.forEach((element, index) => element.classList.toggle("is-lit", index < count));
    countLabel.textContent = count + " " + serviceWord[plurals.select(count)] + " в расчёте";
  }

  section.addEventListener("change", () => update(true));
  clear.addEventListener("click", () => {
    defaultClass.checked = true;
    for (const { input } of services) input.checked = false;
    wrap.value = "0";
    update(true);
    if (!motion.matches) {
      const icon = clear.querySelector(".price-clear-icon");
      icon.getAnimations().forEach((animation) => animation.cancel());
      icon.animate([{ transform: "rotate(0)" }, { transform: "rotate(-270deg)" }, { transform: "rotate(-360deg)" }], {
        duration: 390,
        easing: "cubic-bezier(.2,.8,.2,1)"
      });
    }
  });

  motion.addEventListener("change", (event) => {
    if (!event.matches) return;
    cancelAnimationFrame(timer);
    displayTotal(targetTotal);
  });
  update();
  for (const controls of section.querySelectorAll("[data-price-controls]")) controls.disabled = false;
  clear.hidden = false;
  countLabel.hidden = false;
  window.addEventListener("pageshow", () => update());
})();

(() => {
  const section = document.querySelector("[data-pricing]");
  if (!section) return;

  const money = new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0
  });
  const classes = Array.from(section.querySelectorAll("[data-price-class]"));
  const services = Array.from(section.querySelectorAll("[data-price-service]")).map((input) => ({
    input,
    cost: input.closest(".price-option").querySelector("[data-price-row]")
  }));
  const wrap = section.querySelector("[data-price-wrap]");
  const wrapOptions = Array.from(wrap.querySelectorAll("[data-price-label]"));
  const result = section.querySelector("[data-price-result]");
  const clear = section.querySelector("[data-price-clear]");
  const defaultClass = classes.find((input) => input.defaultChecked);

  function update() {
    const rate = Number(classes.find((input) => input.checked).value);
    const roundPrice = (base) => Math.round(base * rate / 1000) * 10;
    let total = roundPrice(Number(wrap.value));

    for (const { input, cost } of services) {
      const rowPrice = roundPrice(Number(input.value));
      cost.textContent = money.format(rowPrice);
      if (input.checked) total += rowPrice;
    }

    for (const option of wrapOptions) {
      option.textContent = option.dataset.priceLabel + " · " + money.format(roundPrice(Number(option.value)));
    }

    const nextResult = total ? money.format(total) : "Выберите услуги";
    result.toggleAttribute("data-price-empty", total === 0);
    if (result.textContent !== nextResult) result.textContent = nextResult;
  }

  section.addEventListener("change", update);
  clear.addEventListener("click", () => {
    defaultClass.checked = true;
    for (const { input } of services) input.checked = false;
    wrap.value = "0";
    update();
  });
  update();
  for (const controls of section.querySelectorAll("[data-price-controls]")) controls.disabled = false;
  clear.hidden = false;
  window.addEventListener("pageshow", update);
})();

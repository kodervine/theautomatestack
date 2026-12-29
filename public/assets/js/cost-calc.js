// The "what the chasing costs you" calculator and the naira/dollar switch. No libraries.
// The visitor's own numbers only: nothing is assumed and nothing is sent anywhere from here.
// Currency: a saved choice wins, then ?currency=usd|ngn, then the visitor's country (Nigeria = naira, elsewhere = dollars).
// A page whose calculator has no switch (/apply) uses the country only.
import { costOf, hourlyRate, WEEKS_PER_MONTH } from "./cost-math.js";

const KEY = "tas_currency";
const store = {
  get() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(v) { try { localStorage.setItem(KEY, v); } catch { /* private mode: carry on */ } },
};
const SYM = { NGN: "\u20a6", USD: "$" };
const fmt = (n, cur) => SYM[cur] + Math.round(n).toLocaleString("en-US");

export function initCalc(root) {
  let currency = "NGN";
  const num = (name) => Number(root.querySelector(`[name="${name}"]`)?.value) || 0;
  const share = () => Number(root.querySelector('[name="calc_share"]:checked')?.value) || 0;
  const out = (k) => root.querySelector(`[data-out="${k}"]`) || {}; // a result line the page leaves out is skipped
  const compare = root.querySelector(".calc-compare");

  function render() {
    // /apply asks for monthly income instead of an hourly rate, and counts admin hours as well.
    const rate = root.querySelector('[name="calc_rate"]') ? num("calc_rate") : hourlyRate(num("calc_income"));
    const base = costOf({ hours: num("calc_hours"), rate, payroll: num("calc_payroll"), share: share() });
    const admin = costOf({ hours: num("calc_admin"), rate }).chasing;
    const c = { chasing: base.chasing + admin, payroll: base.payroll, yearly: base.yearly + admin * 12 };
    const hours = Math.round(num("calc_hours") * WEEKS_PER_MONTH);
    out("hours").textContent = hours > 0 ? `${hours.toLocaleString("en-US")} hours` : "\u2014";
    const any = c.yearly > 0;
    out("chasing").textContent = any ? fmt(c.chasing, currency) : "\u2014";
    out("payroll").textContent = any ? fmt(c.payroll, currency) : "\u2014";
    out("yearly").textContent = any ? fmt(c.yearly, currency) : "\u2014";
    // "Every month you wait... losing X": shown anywhere on the page once they have calculated, with their own monthly figure.
    const lossPerMonth = any ? c.chasing + c.payroll : 0;
    document.querySelectorAll("[data-wait-loss]").forEach((el) => {
      el.hidden = !lossPerMonth;
      const amount = el.querySelector("[data-wait-amount]");
      if (amount) amount.textContent = fmt(lossPerMonth, currency);
    });
    root.dataset.monthly = String(Math.round(c.chasing + c.payroll));
    root.dataset.yearly = String(Math.round(c.yearly));
    root.dataset.currency = currency;
    if (compare) {
      // Only compare with a price that exists in the chosen currency.
      const price = currency === "USD" ? compare.dataset.compareUsd : compare.dataset.compareNgn;
      compare.hidden = !price;
      if (price) out("kitprice").textContent = price;
      // "That is N times the price of the kit", from the visitor's own numbers and the price in the chosen currency.
      const p = Number(String(price || "").replace(/[^0-9.]/g, "")) || 0;
      const times = p && any ? Math.floor(c.yearly / p) : 0;
      out("times").textContent = times >= 2 ? ` Your yearly cost is ${times.toLocaleString("en-US")} times the price of the kit.` : "";
    }
  }

  // The "Not sure?" accordion: what they earn in a month becomes the hourly rate, filled into the box above.
  const income = root.querySelector('[name="calc_income"]');
  const rateInput = root.querySelector('[name="calc_rate"]');
  function showRate() {
    const out = root.querySelector('[data-out="rate"]');
    if (!income || !out) return;
    const rate = hourlyRate(income.value);
    out.textContent = rate ? fmt(rate, currency) : "—";
  }
  income?.addEventListener("input", () => {
    const rate = hourlyRate(income.value);
    if (rate && rateInput) rateInput.value = String(rate);
    showRate();
  });

  function setCurrency(cur, save) {
    currency = cur === "USD" ? "USD" : "NGN";
    if (save) store.set(currency);
    root.querySelectorAll(".cur-sym").forEach((el) => { el.textContent = SYM[currency]; });
    // Example figures in the page copy have a naira and a dollar version (not a conversion).
    document.querySelectorAll(".money[data-ngn]").forEach((el) => { el.textContent = currency === "USD" ? el.dataset.usd : el.dataset.ngn; });
    root.querySelectorAll("[data-currency]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.currency === currency)));
    showRate();
    render();
  }

  const buttons = root.querySelectorAll("[data-currency]");
  buttons.forEach((b) => b.addEventListener("click", () => setCurrency(b.dataset.currency, true)));
  // /apply keeps the results closed until the button is pressed.
  const result = root.querySelector(".calc-result");
  root.querySelector("[data-calc-go]")?.addEventListener("click", () => { render(); result.hidden = false; result.scrollIntoView({ block: "nearest" }); });

  root.addEventListener("input", render);
  root.addEventListener("change", render);

  // A calculator with no switch (/apply) goes by the country alone: no saved choice, no ?currency=.
  const saved = buttons.length ? store.get() : null;
  const param = buttons.length ? new URLSearchParams(location.search).get("currency") : null;
  if (saved) setCurrency(saved, false);
  else if (param) setCurrency(param.toUpperCase(), false);
  else {
    setCurrency("NGN", false);
    fetch("/api/geo").then((r) => r.json()).then((d) => {
      if (buttons.length && store.get()) return; // they pressed a switch while we were asking
      if (d.country && d.country !== "NG") setCurrency("USD", false);
    }).catch(() => { /* unknown location: stay on naira */ });
  }

  /** What the application sends along, when the visitor filled the calculator in. */
  return () => (Number(root.dataset.yearly) > 0 ? { currency: root.dataset.currency, monthly: Number(root.dataset.monthly), yearly: Number(root.dataset.yearly) } : null);
}

const calcRoot = document.querySelector("[data-calc]");
export const readCost = calcRoot ? initCalc(calcRoot) : () => null;

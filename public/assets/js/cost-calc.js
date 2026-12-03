// The "what the chasing costs you" calculator and the naira/dollar switch. No libraries.
// The visitor's own numbers only: nothing is assumed and nothing is sent anywhere from here.
// Currency: a saved choice wins, then ?currency=usd|ngn, then the visitor's country (Nigeria = naira, elsewhere = dollars).
import { costOf } from "./cost-math.js";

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
    const c = costOf({ hours: num("calc_hours"), rate: num("calc_rate"), payroll: num("calc_payroll"), share: share() });
    const any = c.yearly > 0;
    out("chasing").textContent = any ? fmt(c.chasing, currency) : "\u2014";
    out("payroll").textContent = any ? fmt(c.payroll, currency) : "\u2014";
    out("yearly").textContent = any ? fmt(c.yearly, currency) : "\u2014";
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

  function setCurrency(cur, save) {
    currency = cur === "USD" ? "USD" : "NGN";
    if (save) store.set(currency);
    root.querySelectorAll(".cur-sym").forEach((el) => { el.textContent = SYM[currency]; });
    // Example figures in the page copy have a naira and a dollar version (not a conversion).
    document.querySelectorAll(".money[data-ngn]").forEach((el) => { el.textContent = currency === "USD" ? el.dataset.usd : el.dataset.ngn; });
    root.querySelectorAll("[data-currency]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.currency === currency)));
    render();
  }

  root.querySelectorAll("[data-currency]").forEach((b) => b.addEventListener("click", () => setCurrency(b.dataset.currency, true)));
  root.addEventListener("input", render);
  root.addEventListener("change", render);

  const saved = store.get();
  const param = new URLSearchParams(location.search).get("currency");
  if (saved) setCurrency(saved, false);
  else if (param) setCurrency(param.toUpperCase(), false);
  else {
    setCurrency("NGN", false);
    fetch("/api/geo").then((r) => r.json()).then((d) => {
      if (!store.get() && d.country && d.country !== "NG") setCurrency("USD", false);
    }).catch(() => { /* unknown location: stay on naira */ });
  }

  /** What the application sends along, when the visitor filled the calculator in. */
  return () => (Number(root.dataset.yearly) > 0 ? { currency: root.dataset.currency, monthly: Number(root.dataset.monthly), yearly: Number(root.dataset.yearly) } : null);
}

const calcRoot = document.querySelector("[data-calc]");
export const readCost = calcRoot ? initCalc(calcRoot) : () => null;

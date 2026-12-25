// Shared logic for the /apply form. Files starting with _ are not routes.
// Pure functions, so tests can check validation and routing without Notion.
import { createHmac } from "node:crypto";
import applyCfg from "../config/apply.json" with { type: "json" };
import site from "../config/site.json" with { type: "json" };
import kit from "../config/starter-kit.json" with { type: "json" };

/**
 * The random-looking code in the before-your-call link, made from the email and PREPARE_SECRET (set in Vercel).
 * It keeps the email out of the link. With no secret set it is empty and the link has no code.
 */
export function prepKey(email, secret = process.env.PREPARE_SECRET) {
  if (!secret || !email) return "";
  return createHmac("sha256", secret).update(String(email).trim().toLowerCase()).digest("hex").slice(0, 24);
}
export const PREP_KEY_LABEL = "Prep key: ";
/** The /apply/prepare/ link for one person. */
export function prepareUrl(email) {
  const key = prepKey(email);
  return `${site.site_url}/apply/prepare/${key ? `?k=${key}` : ""}`;
}
const keyLine = (email) => (prepKey(email) ? `\n${PREP_KEY_LABEL}${prepKey(email)}` : "");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const STAFF = { none: "None, works alone", "1": "1", "2": "2", "3-4": "3 to 4", "5+": "5 or more" };
export const TASKS = { money: "Tracking money and bank alerts", reports: "Getting updates and reports from staff", instructions: "Repeating the same instructions", replies: "Client replies and follow-ups", invoices: "Chasing unpaid invoices", content: "Content and posting", video: "Video editing", ads: "Running ads and tracking the results", other: "Something else" };
export const BUDGETS = { ready: "Can start now at the minimum", no: "Interested, but no budget yet, sent to the Starter Kit" };

// Dollar figures use the site's own rate: the Starter Kit's two prices (for example ₦50,000 and $50 give ₦1,000 per dollar).
const digits = (x) => Number(String(x ?? "").replace(/[^0-9.]/g, "")) || 0;
export function nairaPerDollar(k = kit) {
  const usd = digits(k.price_usd);
  return usd ? digits(k.price_now) / usd : 0;
}
const naira = (n) => "₦" + Math.round(n).toLocaleString("en-US");
const nairaShort = (n) => (n >= 1e6 ? "₦" + +(n / 1e6).toFixed(1) + "m" : naira(n));
const dollars = (n, rate) => "$" + Math.round(n / rate).toLocaleString("en-US");

// One amount that shows in naira or dollars to match the visitor's currency (the calculator's switch and their country change it on the page).
const moneySpan = (n, rate, short, usd) => {
  const ngn = short ? nairaShort(n) : naira(n);
  const usdText = usd ? "$" + Math.round(usd).toLocaleString("en-US") : rate ? dollars(n, rate) : "";
  return usdText ? `<span class="money" data-ngn="${ngn}" data-usd="${usdText}">${ngn}</span>` : ngn;
};

/** The setup minimum in dollars. min_setup_usd in config/apply.json wins; otherwise it is worked out from the naira price and the site rate. */
export const minSetupUsd = (cfg = applyCfg) => Number(cfg.min_setup_usd) || 0;

/**
 * The monthly revenue choices: [{ id, label, html }].
 * label is plain text with both currencies, for the Notion note. html shows one currency at a time on the page.
 */
export function revenueOptions(cfg = applyCfg, rate = nairaPerDollar()) {
  return (cfg.revenue_ranges || []).map(({ id, from, to, from_usd, to_usd }) => {
    const up = to == null;
    const ngn = !from ? `Less than ${nairaShort(to)}` : up ? `${nairaShort(from)} and above` : `${nairaShort(from)} to ${nairaShort(to)}`;
    // Dollar figures: from_usd and to_usd in the config win, otherwise they are worked out from the site rate.
    const hasUsd = from_usd != null || to_usd != null;
    const d = (n, u) => (u != null ? "$" + Number(u).toLocaleString("en-US") : dollars(n, rate));
    const usd = !rate && !hasUsd ? "" : !from ? ` (about ${d(to, to_usd)})` : up ? ` (about ${d(from, from_usd)} and above)` : ` (about ${d(from, from_usd)} to ${d(to, to_usd)})`;
    const m = (n, u) => moneySpan(n, rate || (hasUsd ? 1 : 0), true, u);
    const html = !from ? `Less than ${m(to, to_usd)} a month` : up ? `${m(from, from_usd)} and above a month` : `${m(from, from_usd)} to ${m(to, to_usd)} a month`;
    return { id, label: `${ngn} a month${usd}`, html };
  });
}
export const REVENUES = Object.fromEntries(revenueOptions().map((o) => [o.id, o.label]));

/** "₦200,000 (about $200)": the minimum a setup starts from. */
export function minSetupLabel(cfg = applyCfg, rate = nairaPerDollar()) {
  const n = Number(cfg.min_setup_ngn) || 0;
  const usd = minSetupUsd(cfg);
  if (usd) return `${naira(n)} (about $${usd.toLocaleString("en-US")})`;
  return rate ? `${naira(n)} (about ${dollars(n, rate)})` : naira(n);
}

/** The same minimum for the page: shows in naira or dollars to match the visitor's currency. */
export function minSetupHtml(cfg = applyCfg, rate = nairaPerDollar()) {
  return moneySpan(Number(cfg.min_setup_ngn) || 0, rate, false, minSetupUsd(cfg));
}

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, max);

/** Checks and tidies one application. Returns { ok, errors, value }. */
export function validateApplication(body = {}) {
  const errors = {};
  const name = clean(body.name, 100);
  const email = clean(body.email, 200).toLowerCase();
  const whatsapp = clean(body.whatsapp, 30);
  const staff = String(body.staff || "");
  const tasks = (Array.isArray(body.tasks) ? body.tasks : [body.tasks]).filter((t) => Object.hasOwn(TASKS, t));
  const tasksOther = clean(body.tasks_other, 200);
  const today = Number(body.today);
  const revenue = String(body.revenue || "");
  const budget = String(body.budget || "");
  const watched = Math.max(0, Math.round(Number(body.watched_seconds) || 0));
  const cost = body.cost && typeof body.cost === "object" ? {
    currency: body.cost.currency === "USD" ? "USD" : "NGN",
    monthly: Math.max(0, Math.round(Number(body.cost.monthly) || 0)),
    yearly: Math.max(0, Math.round(Number(body.cost.yearly) || 0)),
  } : null;

  if (!name) errors.name = "Please add your first name.";
  if (!EMAIL_RE.test(email)) errors.email = "Please check your email address.";
  if (!/^\+?[0-9 ()-]{7,30}$/.test(whatsapp)) errors.whatsapp = "Please add your WhatsApp number, starting with + and your country code.";
  if (!Object.hasOwn(STAFF, staff)) errors.staff = "Please pick how many staff you have.";
  // The tasks and the 1 to 5 scale are asked after booking, on /apply/prepare/, so they are optional here.
  if (body.today != null && body.today !== "" && ![1, 2, 3, 4, 5].includes(today)) errors.today = "Please pick where your business is today.";
  if (!Object.hasOwn(REVENUES, revenue)) errors.revenue = "Please pick your monthly revenue.";
  if (!Object.hasOwn(BUDGETS, budget)) errors.budget = "Please pick one answer.";

  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, email, whatsapp, staff, tasks, tasksOther, today: today || 0, revenue, budget, watched, cost } : null };
}

/** The before-your-call page (/apply/prepare/): the questions that used to sit before the calendar. Returns { ok, errors, value }. */
export function validateDetails(body = {}) {
  const errors = {};
  const name = clean(body.name, 100);
  const email = clean(body.email, 200).toLowerCase();
  const tasks = (Array.isArray(body.tasks) ? body.tasks : [body.tasks]).filter((t) => Object.hasOwn(TASKS, t));
  const tasksOther = clean(body.tasks_other, 200);
  const today = Number(body.today);
  const key = /^[a-f0-9]{24}$/.test(String(body.key || "")) ? String(body.key) : "";
  if (!key && !EMAIL_RE.test(email)) errors.email = "Please check your email address.";
  if (!tasks.length) errors.tasks = "Please pick at least one task.";
  if (![1, 2, 3, 4, 5].includes(today)) errors.today = "Please pick where your business is today.";
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, email, key, tasks, tasksOther, today } : null };
}

/** The Notion text added to the person's row when they answer the before-your-call questions. */
export function detailsNotes(v) {
  const level = (n) => `${n}. ${applyCfg.levels[n - 1]}`;
  return [
    "Before-your-call answers:",
    `Slowing them down: ${v.tasks.map((t) => (t === "other" && v.tasksOther ? `Something else (${v.tasksOther})` : TASKS[t])).join(", ")}`,
    `Today: ${level(v.today)}`,
  ].join("\n");
}

/** Step 1 of the form: just name, email and WhatsApp. Returns { ok, errors, value }. */
export function validateContact(body = {}) {
  const errors = {};
  const name = clean(body.name, 100);
  const email = clean(body.email, 200).toLowerCase();
  const whatsapp = clean(body.whatsapp, 30);
  if (!name) errors.name = "Please add your first name.";
  if (!EMAIL_RE.test(email)) errors.email = "Please check your email address.";
  if (!/^\+?[0-9 ()-]{7,30}$/.test(whatsapp)) errors.whatsapp = "Please add your WhatsApp number, starting with + and your country code.";
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, email, whatsapp } : null };
}

/**
 * Where an application goes next. The last question decides it.
 * kit: not willing to start at the minimum right now. Owners who work alone are welcome on the call too.
 * call: willing to start, book the 15-minute call. waitlist: willing, but the month is full.
 * Revenue is saved for the owner to read and never blocks anyone.
 */
export function routeApplication({ budget }, { spotsOpen = applyCfg.spots_open } = {}) {
  if (budget !== "ready") return { route: "kit", tag: "Starter Kit" };
  if (!spotsOpen) return { route: "waitlist", tag: "Waitlist" };
  return { route: "call", tag: "Ready" };
}

/** Plain-text summary for the Notion row. */
export function applicationNotes(v, { tag }) {
  const level = (n) => `${n}. ${applyCfg.levels[n - 1]}`;
  const money = (n, c) => (c === "USD" ? "$" : "₦") + n.toLocaleString("en-US");
  return [
    `Done-for-you application. Route: ${tag}.`,
    `WhatsApp: ${v.whatsapp}`,
    `Staff or VAs: ${STAFF[v.staff]}`,
    v.tasks.length ? `Slowing them down: ${v.tasks.map((t) => (t === "other" && v.tasksOther ? `Something else (${v.tasksOther})` : TASKS[t])).join(", ")}` : "Slowing them down: not answered yet, asked on /apply/prepare/ after booking",
    v.today ? `Today: ${level(v.today)}` : "Today: not answered yet",
    `Monthly revenue: ${REVENUES[v.revenue]}`,
    `Setup minimum (${minSetupLabel()}): ${BUDGETS[v.budget]}`,
    v.cost && v.cost.yearly ? `Their calculator: ${money(v.cost.monthly, v.cost.currency)} a month, ${money(v.cost.yearly, v.cost.currency)} a year` : "Calculator: not used",
    `Video watched: ${v.watched} seconds`,
  ].join("\n") + keyLine(v.email);
}

/**
 * The payload for the Resend event "apply.submitted". The three Resend automations branch on `tag`.
 * Every link comes from config, never from the browser. costLine is a whole sentence: their own number
 * when they used the calculator, or a line about working the number out together when they did not.
 */
export function applyEventPayload(v, { tag, month, nextMonth }) {
  const money = (n, c) => (c === "USD" ? "$" : "₦") + n.toLocaleString("en-US");
  const costLine = v.cost && v.cost.yearly
    ? `You worked it out on the page: the manual work is costing you about ${money(v.cost.monthly, v.cost.currency)} a month. That is ${money(v.cost.yearly, v.cost.currency)} a year.`
    : "We will also put a rough number on what those hours cost you each month.";
  return {
    firstName: v.name.split(" ")[0],
    tag,
    costLine,
    callUrl: applyCfg.call_url || "",
    kitUrl: site.site_url + applyCfg.kit_path,
    prepareUrl: prepareUrl(v.email),
    whatsappUrl: site.whatsapp_url || "",
    guaranteeDays: String(kit.guarantee_days || ""),
    month,
    nextMonth,
  };
}

/** The payload for the Resend event "apply.started" (step 1 done, questions not yet answered). Links come from config. */
export function applyStartedPayload(v) {
  return {
    firstName: v.name.split(" ")[0],
    applyUrl: `${site.site_url}/apply/#application`,
    priceLine: `Done-for-you setups start at ${minSetupLabel()}.`,
    prepareUrl: prepareUrl(v.email),
    kitUrl: site.site_url + applyCfg.kit_path,
    whatsappUrl: site.whatsapp_url || "",
  };
}

export { applyCfg };

// Shared logic for the /apply form. Files starting with _ are not routes.
// Pure functions, so tests can check validation and routing without Notion.
import applyCfg from "../config/apply.json" with { type: "json" };
import site from "../config/site.json" with { type: "json" };
import kit from "../config/starter-kit.json" with { type: "json" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const TOOLS = ["Gmail", "Google Drive", "Google Sheets", "Notion", "WhatsApp", "Meta Ads", "Stripe", "Metricool or Buffer", "CRM", "Email marketing", "Shopify", "Other"];
export const STAFF = { none: "None, works alone", "1": "1", "2": "2", "3-4": "3 to 4", "5+": "5 or more" };
export const TASKS = { money: "Tracking money and bank alerts", reports: "Getting updates and reports from staff", instructions: "Repeating the same instructions", replies: "Client replies and follow-ups", invoices: "Chasing unpaid invoices", content: "Content and posting", video: "Video editing", ads: "Running ads and tracking the results", other: "Something else" };
export const TIMELINES = { now: "Immediately", soon: "Within 30 to 60 days", research: "Just researching for later" };
export const BUDGETS = { ready: "Budget set aside, ready to start", later: "Budget set aside, starting a bit later", no: "Not right now, wants the Starter Kit" };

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
  const goal = Number(body.goal);
  const timeline = String(body.timeline || "");
  const budget = String(body.budget || "");
  const tools = (Array.isArray(body.tools) ? body.tools : [body.tools]).filter((t) => TOOLS.includes(t));
  const toolsOther = clean(body.tools_other, 200);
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
  if (!tasks.length) errors.tasks = "Please pick at least one task.";
  if (![1, 2, 3, 4, 5].includes(today)) errors.today = "Please pick where your business is today.";
  if (![1, 2, 3, 4, 5].includes(goal)) errors.goal = "Please pick where you want it to be.";
  if (!Object.hasOwn(TIMELINES, timeline)) errors.timeline = "Please pick when you want this set up.";
  if (!tools.length) errors.tools = "Please pick at least one tool.";
  if (!Object.hasOwn(BUDGETS, budget)) errors.budget = "Please pick one answer.";

  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, email, whatsapp, staff, tasks, tasksOther, today, goal, timeline, budget, tools, toolsOther, watched, cost } : null };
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
 * Where an application goes next.
 * kit: just researching or not ready to invest. Owners who work alone are welcome on the call too. call: book the 15-minute call. waitlist: the month is full.
 * later: has the budget and starts later. Still gets the call, tagged Later.
 */
export function routeApplication({ timeline, budget }, { spotsOpen = applyCfg.spots_open } = {}) {
  if (timeline === "research" || budget === "no") return { route: "kit", tag: "Starter Kit" };
  if (!spotsOpen) return { route: "waitlist", tag: "Waitlist" };
  return { route: "call", tag: budget === "later" || timeline === "soon" ? "Later" : "Ready" };
}

/** Plain-text summary for the Notion row. */
export function applicationNotes(v, { tag }) {
  const level = (n) => `${n}. ${applyCfg.levels[n - 1]}`;
  const tools = v.tools.map((t) => (t === "Other" && v.toolsOther ? `Other (${v.toolsOther})` : t)).join(", ");
  const money = (n, c) => (c === "USD" ? "$" : "₦") + n.toLocaleString("en-US");
  return [
    `Done-for-you application. Route: ${tag}.`,
    `WhatsApp: ${v.whatsapp}`,
    `Staff or VAs: ${STAFF[v.staff]}`,
    `Slowing them down: ${v.tasks.map((t) => (t === "other" && v.tasksOther ? `Something else (${v.tasksOther})` : TASKS[t])).join(", ")}`,
    `Today: ${level(v.today)}`,
    `In 3 months: ${level(v.goal)}`,
    `Timeline: ${TIMELINES[v.timeline]}`,
    `Tools: ${tools}`,
    `Budget: ${BUDGETS[v.budget]}`,
    v.cost && v.cost.yearly ? `Their calculator: ${money(v.cost.monthly, v.cost.currency)} a month, ${money(v.cost.yearly, v.cost.currency)} a year` : "Calculator: not used",
    `Video watched: ${v.watched} seconds`,
  ].join("\n");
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
    kitUrl: site.site_url + applyCfg.kit_path,
    whatsappUrl: site.whatsapp_url || "",
  };
}

export { applyCfg };

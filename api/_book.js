// Shared logic for the /book form. Files starting with _ are not routes.
// Pure functions, so tests can check validation without Notion.
import bookCfg from "../config/book.json" with { type: "json" };
import applyCfg from "../config/apply.json" with { type: "json" };
import { validateContact, BUDGETS, minSetupLabel } from "./_apply.js";

/** Step 1: name, email and WhatsApp, checked the same way as on /apply. */
export const validateBookContact = validateContact;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const TASKS = Object.fromEntries(bookCfg.tasks.map((t) => [t.id, t.label]));
export const SETUPS = Object.fromEntries(bookCfg.setups.map((s) => [s.id, s]));
export const callUrl = () => applyCfg.call_url || "";
export const kitPath = () => bookCfg.kit_path || "/starter-kit/";

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, max);

/** Checks and tidies one booking. Returns { ok, errors, value }. */
export function validateBooking(body = {}) {
  const errors = {};
  const name = clean(body.name, 100);
  const email = clean(body.email, 200).toLowerCase();
  const whatsapp = clean(body.whatsapp, 30);
  const role = clean(body.role, 100);
  const tasks = [...new Set((Array.isArray(body.tasks) ? body.tasks : [body.tasks]).filter((t) => Object.hasOwn(TASKS, t)))];
  const tasksOther = clean(body.tasks_other, 200);
  const setup = String(body.setup || "");
  const budget = String(body.budget || "");

  if (!name) errors.name = "Please add your first name.";
  if (!EMAIL_RE.test(email)) errors.email = "Please check your email address.";
  if (!/^\+?[0-9 ()-]{7,30}$/.test(whatsapp)) errors.whatsapp = "Please add your WhatsApp number, starting with + and your country code.";
  if (!role) errors.role = "Please tell me what you do.";
  if (!tasks.length) errors.tasks = "Please pick at least one task.";
  else if (tasks.includes("other") && !tasksOther) errors.tasks = "Please tell me what else is eating your week.";
  if (!Object.hasOwn(SETUPS, setup)) errors.setup = "Please pick how you want to set this up.";
  if (!Object.hasOwn(BUDGETS, budget)) errors.budget = "Please pick one answer.";

  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, email, whatsapp, role, tasks, tasksOther, setup, budget } : null };
}

/**
 * Where a booking goes next. Only people who can start at the setup minimum and want it built (or are still looking) see the calendar.
 * Templates, or no budget yet: the Starter Kit page.
 */
export function routeBooking({ setup, budget }) {
  if (setup === "diy" || budget !== "ready") return { route: "kit", tag: "Starter Kit" };
  return { route: "call", tag: "Ready" };
}

/** Plain-text summary for the Notion row. */
export function bookingNotes(v, { tag } = routeBooking(v)) {
  return [
    `Book page (ManyChat BOOK). Route: ${tag}.`,
    `WhatsApp: ${v.whatsapp}`,
    `What they do: ${v.role}`,
    `How they want to set it up: ${SETUPS[v.setup].label}`,
    `Setup minimum (${minSetupLabel()}): ${v.budget === "ready" ? "Can start now" : "Interested, but no budget yet"}`,
    `Tasks eating their week: ${v.tasks.map((t) => (t === "other" ? `Something else (${v.tasksOther})` : TASKS[t])).join(", ")}`,
  ].join("\n");
}

export const interestedIn = (v) => SETUPS[v.setup].interested_in || "Not sure";
export { bookCfg };

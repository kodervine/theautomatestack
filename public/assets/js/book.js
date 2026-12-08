// /book: the short call-booking form. Saves the answers, then opens the calendar in the same tab. No libraries.
// ?debug=1 logs events to the console. Analytics never see what people type, only which step they reached.
const DEBUG = new URLSearchParams(location.search).get("debug") === "1";
const log = (...a) => { if (DEBUG) console.log("[book]", ...a); };
const track = (name, props) => { log("posthog", name, props || ""); try { if (window.posthog && window.posthog.capture) window.posthog.capture(name, props); } catch { /* analytics must never break the form */ } };
const pixel = (name, custom = false) => { log("pixel", name); try { if (typeof window.fbq === "function") window.fbq(custom ? "trackCustom" : "track", name, { content_name: "Book a call" }); } catch { /* ads must never break the form */ } };
const tiktok = (name) => { log("tiktok", name); try { if (window.ttq && window.ttq.track) window.ttq.track(name, { content_name: "Book a call" }); } catch { /* ads must never break the form */ } };

const CURRENCY_KEY = "tas_currency"; // the same key the /apply calculator saves to
// The setup price shows in naira or dollars, like /apply: a saved choice or ?currency= first, then the visitor's country.
(function setCurrency() {
  const show = (cur) => document.querySelectorAll(".money[data-ngn]").forEach((el) => { el.textContent = cur === "USD" ? el.dataset.usd : el.dataset.ngn; });
  let saved = null;
  try { saved = localStorage.getItem(CURRENCY_KEY); } catch { /* private mode */ }
  const pick = saved || (new URLSearchParams(location.search).get("currency") || "").toUpperCase();
  if (pick) return show(pick);
  fetch("/api/geo").then((r) => r.json()).then((d) => { if (d.country && d.country !== "NG") show("USD"); }).catch(() => { /* unknown location: stay on naira */ });
})();

const form = document.getElementById("book-form");
const status = document.getElementById("book-status");
const button = form.querySelector('button[type="submit"]');
const tasksOtherBox = form.querySelector(".tasks-other");
let busy = false;

form.addEventListener("change", (e) => {
  if (e.target.name === "tasks" && e.target.value === "other") tasksOtherBox.hidden = !e.target.checked;
});

// "Select all" ticks every task except "Something else", which needs a typed answer. It has no name, so it is never sent.
form.querySelectorAll("[data-select-all]").forEach((all) => {
  const group = all.dataset.selectAll;
  const boxes = () => Array.from(form.querySelectorAll(`input[name="${group}"]`)).filter((b) => b.value !== "other");
  all.addEventListener("change", () => {
    boxes().forEach((b) => { b.checked = all.checked; });
    const first = boxes()[0];
    if (first) first.dispatchEvent(new Event("change", { bubbles: true })); // clears a "pick at least one" message
  });
  form.addEventListener("change", (e) => { if (e.target.name === group) all.checked = boxes().every((b) => b.checked); });
});

/** Marks each answer the server sent back. Returns the messages that have no place on the form. */
function showErrors(errors) {
  const placed = new Set();
  form.querySelectorAll("[data-error]").forEach((el) => {
    const msg = errors[el.dataset.error] || "";
    el.textContent = msg;
    el.hidden = !msg;
    if (msg) placed.add(el.dataset.error);
  });
  const first = Object.keys(errors).find((k) => placed.has(k));
  if (first) form.querySelector(`[name="${first}"]`)?.focus();
  return Object.keys(errors).filter((k) => !placed.has(k)).map((k) => errors[k]);
}

// An error clears as soon as that answer is changed.
function clearError(e) {
  const name = e.target.name === "tasks_other" ? "tasks" : e.target.name;
  const el = name && form.querySelector(`[data-error="${name}"]`);
  if (el && !el.hidden) { el.hidden = true; el.textContent = ""; }
  if (!form.querySelector("[data-error]:not([hidden])") && !busy) status.textContent = "";
}
form.addEventListener("input", clearError);
form.addEventListener("change", clearError);

let started = false;
form.addEventListener("focusin", () => { if (!started) { started = true; track("book_form_started"); } });

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  // Enter pressed in step 1 means "Continue", not "send".
  if (step2.hidden) return void continueBtn.click();
  if (busy) return;
  busy = true;
  button.disabled = true;
  status.textContent = "Sending...";
  const fd = new FormData(form);
  const v = Object.fromEntries(["name", "email", "whatsapp", "role", "tasks_other", "setup", "budget", "website"].map((k) => [k, fd.get(k)]));
  v.tasks = fd.getAll("tasks");
  try {
    const res = await fetch(form.action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 400 && data.errors) {
      track("book_form_errors", { fields: Object.keys(data.errors) });
      const unplaced = showErrors(data.errors);
      throw new Error(unplaced.length ? unplaced.join(" ") : "Please check the answers marked above.");
    }
    if (!res.ok || !data.ok) throw new Error(data.error || "Please try again.");
    showErrors({});
    status.textContent = "";
    pixel("BookFormSent", true);
    tiktok("CompleteRegistration");
    track("book_submitted", { route: data.route, setup: v.setup, budget: v.budget, tasks: v.tasks });
    // Templates or no budget yet: straight to the Starter Kit page.
    if (data.route === "kit") return void setTimeout(() => location.assign(data.next || "/starter-kit/"), 250);
    const box = document.getElementById("book-call");
    const btn = document.getElementById("book-call-btn");
    if (data.next) btn.href = data.next;
    box.querySelectorAll("[data-name]").forEach((el) => { el.textContent = String(v.name || "").trim(); });
    form.hidden = true;
    box.hidden = false;
    box.focus();
    // Give the pixels a moment to send, then open the calendar.
    setTimeout(() => location.assign(btn.href), 600);
  } catch (err) {
    status.textContent = `${err.message} What you typed is still here.`;
    busy = false;
    button.disabled = false;
  }
});

// ---------------------------------------------------------------- step 1 to step 2
// Step 1 saves name, email and WhatsApp as soon as they are valid, so someone who stops here is still in Notion.
const step1 = form.querySelector('[data-step="1"]');
const step2 = document.getElementById("book-step2");
const continueBtn = document.getElementById("book-continue");
continueBtn.addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  continueBtn.disabled = true;
  status.textContent = "One moment...";
  const fd = new FormData(form);
  try {
    const res = await fetch("/api/book-start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: fd.get("name"), email: fd.get("email"), whatsapp: fd.get("whatsapp"), website: fd.get("website") }) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 400 && data.errors) {
      track("book_form_errors", { fields: Object.keys(data.errors), step: 1 });
      const unplaced = showErrors(data.errors);
      throw new Error(unplaced.length ? unplaced.join(" ") : "Please check the answers marked above.");
    }
    if (!res.ok || !data.ok) throw new Error(data.error || "Please try again.");
    showErrors({});
    status.textContent = "";
    pixel("Lead");
    tiktok("SubmitForm");
    track("book_step1_done");
    step1.querySelectorAll("input").forEach((i) => { i.readOnly = true; });
    continueBtn.hidden = true;
    step1.querySelector(".apply-consent").hidden = true;
    step2.hidden = false;
    step2.querySelector(".apply-step-title").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  } catch (err) {
    status.textContent = `${err.message} What you typed is still here.`;
  } finally {
    busy = false;
    continueBtn.disabled = false;
  }
});

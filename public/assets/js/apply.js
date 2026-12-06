// /apply: video watch tracking and the application form. No libraries.
// The form is always open. ?debug=1 logs events to the console.
import { tick, allowedStep } from "./qc-progress.js";
import { readCost } from "./cost-calc.js";

const params = new URLSearchParams(location.search);
const DEBUG = params.get("debug") === "1";
const cfg = (() => { try { return JSON.parse(document.getElementById("apply-data").textContent); } catch { return {}; } })();
const log = (...a) => { if (DEBUG) console.log("[apply]", ...a); };
// PostHog funnel steps. Never sends what people type: only which step they reached.
const track = (name, props) => { log("posthog", name, props || ""); try { if (window.posthog && window.posthog.capture) window.posthog.capture(name, props); } catch { /* analytics must never break the form */ } };
const pixel = (name, custom = false) => {
  log("pixel", name);
  if (typeof window.fbq === "function") window.fbq(custom ? "trackCustom" : "track", name, { content_name: "Done-for-you application" });
};
// TikTok events. They see nothing the visitor typed. SubmitForm = step 1 (contact details), CompleteRegistration = the full application.
const tiktok = (name) => {
  log("tiktok", name);
  try { if (window.ttq && window.ttq.track) window.ttq.track(name, { content_name: "Done-for-you application" }); } catch { /* ads must never break the form */ }
};

// The month follows the calendar in Lagos, so the page never shows last month's name.
(function setMonths() {
  try {
    const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit" }).format(new Date()).split("-").map(Number);
    const name = (offset) => new Date(Date.UTC(y, m - 1 + offset, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
    document.querySelectorAll("[data-month]").forEach((el) => { el.textContent = name(el.dataset.month === "next" ? 1 : 0); });
  } catch { /* keep the month from the build */ }
})();

const form = document.getElementById("apply-form");
let state = { maxWatched: 0, last: null };

// ---------------------------------------------------------------- the video
// The form is always open. The video autoplays muted (see vsl.js). Here we only count real watching:
// how many seconds were actually played goes with the application, and a full watch tells Meta and PostHog.
function initFileVideo(v) {
  let lastAt = 0;
  let heard = false;
  let finished = false;
  function poll() {
    const now = performance.now();
    const playing = !v.paused && !v.ended;
    const allowed = playing && lastAt ? allowedStep((now - lastAt) / 1000, v.playbackRate || 1) : allowedStep(0);
    lastAt = playing ? now : 0;
    state = tick(state, v.currentTime, allowed);
    if (!finished && v.duration > 10 && state.maxWatched >= v.duration - 5) {
      finished = true;
      pixel("ApplyVideoWatched", true);
      track("apply_video_finished", { watched_seconds: Math.floor(state.maxWatched) });
    }
  }
  // "Play" counts once someone hears it: the muted autoplay alone does not.
  const heardCheck = () => { if (!heard && !v.muted && !v.paused) { heard = true; track("apply_video_play"); } };
  v.addEventListener("play", () => { lastAt = performance.now(); heardCheck(); });
  v.addEventListener("volumechange", heardCheck);
  v.addEventListener("timeupdate", poll);
  v.addEventListener("pause", poll);
  v.addEventListener("seeking", () => { lastAt = 0; });
  v.addEventListener("ended", poll);
}

const fileVideo = document.getElementById("apply-video");
if (fileVideo) initFileVideo(fileVideo);

// ---------------------------------------------------------------- the form
const status = document.getElementById("apply-status");
const button = form.querySelector('button[type="submit"]');
const otherBox = form.querySelector(".tools-other");
form.querySelector('input[name="tools"][value="Other"]').addEventListener("change", (e) => { otherBox.hidden = !e.target.checked; });
const tasksOtherBox = form.querySelector(".tasks-other");
form.querySelector('input[name="tasks"][value="other"]').addEventListener("change", (e) => { tasksOtherBox.hidden = !e.target.checked; });

/** Marks each answer the server sent back. Returns the messages that have no place on the form, so they can be shown in the status line. */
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
  const name = e.target.name === "tasks_other" ? "tasks" : e.target.name === "tools_other" ? "tools" : e.target.name;
  const el = name && form.querySelector(`[data-error="${name}"]`);
  if (el && !el.hidden) { el.hidden = true; el.textContent = ""; }
  if (!form.querySelector("[data-error]:not([hidden])") && !busy) status.textContent = "";
}
form.addEventListener("input", clearError);

// "Select all" on the multi-select questions. It skips "Something else" and "Other", which need a typed answer.
// It has no name, so it is never sent with the application.
form.querySelectorAll("[data-select-all]").forEach((all) => {
  const group = all.dataset.selectAll;
  const boxes = () => Array.from(form.querySelectorAll(`input[name="${group}"]`)).filter((b) => !/^other$/i.test(b.value));
  all.addEventListener("change", () => {
    boxes().forEach((b) => { b.checked = all.checked; });
    const first = boxes()[0];
    if (first) first.dispatchEvent(new Event("change", { bubbles: true })); // clears a "pick at least one" message
  });
  form.addEventListener("change", (e) => {
    if (e.target.name !== group) return;
    all.checked = boxes().every((b) => b.checked);
  });
});
let started = false;
form.addEventListener("focusin", () => { if (!started) { started = true; track("apply_form_started"); } });
form.addEventListener("change", clearError);

function values() {
  const fd = new FormData(form);
  return {
    name: fd.get("name"), email: fd.get("email"), whatsapp: fd.get("whatsapp"), staff: fd.get("staff"), tasks: fd.getAll("tasks"), tasks_other: fd.get("tasks_other"),
    today: fd.get("today"), goal: fd.get("goal"), timeline: fd.get("timeline"), budget: fd.get("budget"),
    tools: fd.getAll("tools"), tools_other: fd.get("tools_other"), website: fd.get("website"),
    watched_seconds: Math.floor(state.maxWatched), cost: readCost(),
  };
}

function done(id, name) {
  form.hidden = true;
  const box = document.getElementById(id);
  box.querySelectorAll("[data-name]").forEach((el) => { el.textContent = name; });
  box.hidden = false;
  box.focus();
}

let busy = false;
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  // Enter pressed in step 1 means "Continue", not "send".
  if (step2.hidden) return void continueBtn.click();
  if (busy) return;
  busy = true;
  button.disabled = true;
  status.textContent = "Sending your application...";
  const v = values();
  try {
    const res = await fetch(form.action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 400 && data.errors) {
      track("apply_form_errors", { fields: Object.keys(data.errors) });
      const unplaced = showErrors(data.errors);
      throw new Error(unplaced.length ? unplaced.join(" ") : "Please check the answers marked above.");
    }
    if (!res.ok || !data.ok) throw new Error(data.error || "Please try again.");
    showErrors({});
    status.textContent = "";
    pixel("ApplicationSent", true);
    tiktok("CompleteRegistration");
    track("apply_submitted", { route: data.route, budget: v.budget, timeline: v.timeline, staff: v.staff });
    log("routed", data.route);
    if (data.route === "kit") return void setTimeout(() => location.assign(data.next || cfg.kitPath), 250);
    if (data.route === "waitlist") return done("apply-waitlist", String(v.name || "").trim());
    if (data.next) document.getElementById("apply-call-btn").href = data.next;
    done("apply-call", String(v.name || "").trim());
  } catch (err) {
    status.textContent = `${err.message} What you typed is still here.`;
    busy = false;
    button.disabled = false;
  }
});

// ---------------------------------------------------------------- step 1 to step 2
// Step 1 saves name, email and WhatsApp as soon as they are valid, so someone who stops here still gets the reminder emails.
const step1 = form.querySelector('[data-step="1"]');
const step2 = document.getElementById("apply-step2");
const continueBtn = document.getElementById("apply-continue");
continueBtn.addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  continueBtn.disabled = true;
  status.textContent = "One moment...";
  const v = values();
  try {
    const res = await fetch("/api/apply-start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: v.name, email: v.email, whatsapp: v.whatsapp, website: v.website }) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 400 && data.errors) {
      track("apply_form_errors", { fields: Object.keys(data.errors), step: 1 });
      const unplaced = showErrors(data.errors);
      throw new Error(unplaced.length ? unplaced.join(" ") : "Please check the answers marked above.");
    }
    if (!res.ok || !data.ok) throw new Error(data.error || "Please try again.");
    showErrors({});
    status.textContent = "";
    pixel("Lead");
    tiktok("SubmitForm");
    track("apply_step1_done");
    log("step 1 done");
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

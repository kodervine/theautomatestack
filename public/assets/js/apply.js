// /apply: the video gate and the application form. No libraries.
// The form only appears after real viewing (scrubbing ahead does not count, same rule as the Quick Class watch page).
// ?debug=1 logs events to the console and adds a button that unlocks the form for testing.
import { tick, allowedStep } from "./qc-progress.js";
import { readCost } from "./cost-calc.js";

const params = new URLSearchParams(location.search);
const DEBUG = params.get("debug") === "1";
const cfg = (() => { try { return JSON.parse(document.getElementById("apply-data").textContent); } catch { return {}; } })();
const K = { max: "apply_max_time", unlocked: "apply_unlocked" };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, String(v)); } catch { /* private mode: carry on */ } },
};
const log = (...a) => { if (DEBUG) console.log("[apply]", ...a); };
// PostHog funnel steps. Never sends what people type: only which step they reached.
const track = (name, props) => { log("posthog", name, props || ""); try { if (window.posthog && window.posthog.capture) window.posthog.capture(name, props); } catch { /* analytics must never break the form */ } };
const pixel = (name, custom = false) => {
  log("pixel", name);
  if (typeof window.fbq === "function") window.fbq(custom ? "trackCustom" : "track", name, { content_name: "Done-for-you application" });
};

const form = document.getElementById("apply-form");
let state = { maxWatched: Math.max(0, Number(store.get(K.max)) || 0), last: null };
let unlocked = false;

function unlock({ first }) {
  if (unlocked) return;
  unlocked = true;
  form.hidden = false;
  document.getElementById("apply-locked").hidden = true;
  document.getElementById("apply-note").textContent = "Thank you for watching. Your application is open below.";
  if (first) {
    store.set(K.unlocked, "1");
    pixel("ApplyVideoWatched", true);
  }
  track("apply_form_unlocked", { first, watched_seconds: Math.floor(state.maxWatched) });
  log("form unlocked", { first, watched: Math.floor(state.maxWatched) });
}

// ---------------------------------------------------------------- the video gate
function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  return new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(window.YT); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  });
}

function initVideo() {
  let player = null;
  let timer = null;
  let lastPollAt = 0;
  let wasPlaying = false;
  let played = false;
  const unlockAt = () => {
    const d = player && player.getDuration ? player.getDuration() : 0;
    return cfg.unlockSeconds > 0 ? cfg.unlockSeconds : d > 10 ? d - 5 : Infinity;
  };
  function poll() {
    if (!player || !player.getCurrentTime) return;
    const now = performance.now();
    const allowed = wasPlaying && lastPollAt ? allowedStep((now - lastPollAt) / 1000, player.getPlaybackRate ? player.getPlaybackRate() : 1) : allowedStep(0);
    lastPollAt = now;
    wasPlaying = player.getPlayerState && player.getPlayerState() === window.YT.PlayerState.PLAYING;
    const before = state.maxWatched;
    state = tick(state, player.getCurrentTime(), allowed);
    if (state.maxWatched !== before) store.set(K.max, state.maxWatched.toFixed(1));
    if (!unlocked && state.maxWatched >= unlockAt()) unlock({ first: true });
  }
  loadYouTubeApi().then((YT) => {
    player = new YT.Player("apply-player", {
      host: "https://www.youtube-nocookie.com",
      videoId: cfg.videoId,
      width: "100%",
      height: "100%",
      playerVars: { rel: 0, modestbranding: 1, playsinline: 1, origin: location.origin },
      events: {
        onReady: () => { const f = player.getIframe && player.getIframe(); if (f) f.title = "Why you still chase your team, video"; },
        onStateChange: (e) => {
          poll();
          if (e.data === YT.PlayerState.PLAYING) { if (!played) { played = true; track("apply_video_play"); } if (!timer) timer = setInterval(poll, 1000); }
          else { clearInterval(timer); timer = null; }
          if (e.data === YT.PlayerState.ENDED && state.maxWatched >= unlockAt() - 3) unlock({ first: !unlocked });
        },
      },
    });
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && timer) poll(); });
}

if (store.get(K.unlocked) === "1") unlock({ first: false });
// The same gate for a plain video file: time only counts while it really plays, so seeking ahead does not.
function initFileVideo(v) {
  let lastAt = 0;
  let played = false;
  const unlockAt = () => (cfg.unlockSeconds > 0 ? cfg.unlockSeconds : v.duration > 10 ? v.duration - 5 : Infinity);
  function poll() {
    const now = performance.now();
    const playing = !v.paused && !v.ended;
    const allowed = playing && lastAt ? allowedStep((now - lastAt) / 1000, v.playbackRate || 1) : allowedStep(0);
    lastAt = playing ? now : 0;
    const before = state.maxWatched;
    state = tick(state, v.currentTime, allowed);
    if (state.maxWatched !== before) store.set(K.max, state.maxWatched.toFixed(1));
    if (!unlocked && state.maxWatched >= unlockAt()) unlock({ first: true });
  }
  v.addEventListener("play", () => { lastAt = performance.now(); if (!played) { played = true; track("apply_video_play"); } });
  v.addEventListener("timeupdate", poll);
  v.addEventListener("pause", poll);
  v.addEventListener("seeking", () => { lastAt = 0; });
  v.addEventListener("ended", () => { poll(); if (state.maxWatched >= unlockAt() - 3) unlock({ first: !unlocked }); });
}

const fileVideo = document.getElementById("apply-video");
if (fileVideo) initFileVideo(fileVideo);
else if (cfg.videoId) initVideo();
else if (cfg.draft) unlock({ first: false }); // Draft preview with no video yet: show the form so it can be checked.

if (DEBUG) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn btn--ghost";
  b.textContent = "Debug: unlock the form";
  b.addEventListener("click", () => unlock({ first: true }));
  document.getElementById("apply-note").after(b);
}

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
    pixel("Lead");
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

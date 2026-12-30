// Builds the template-driven pages: home, Starter Kit, Freebies, one lesson page per AutoStack Setup, and the shared before-you-go community upsell page (draft preview only).
// The other pages (dm-automation, services, blueprint) are hand-written HTML in public/.
import fs from "node:fs";
import path from "node:path";
import { ROOT, PUBLIC, writeFile, esc } from "./util.js";
import { renderPage, renderPartial } from "./template.js";

/** Escapes copy and turns each "[₦50,000|$100]" into a figure that shows in naira or dollars by the visitor's country. */
export function moneyHtml(text = "") {
  return esc(text).replace(/\[([^|\]]+)\|([^\]]+)\]/g, (_, ngn, usd) => `<span class="money" data-ngn="${ngn}" data-usd="${usd}">${ngn}</span>`);
}

const digits = (s) => Number(String(s ?? "").replace(/[^0-9.]/g, "")) || 0;

/** Naira per dollar, taken from the kit's own two prices (₦50,000 and $50 gives 1,000). 0 while there is no dollar price. */
export function kitRate(kit) {
  const usd = digits(kit.price_usd);
  return usd ? digits(kit.price_now) / usd : 0;
}

/** A naira amount that shows in dollars outside Nigeria, at the kit's own rate. Plain naira when there is no rate. */
/**
 * The "what the kit costs in your own hours" maths, from the example hour in config/starter-kit.json (value_maths).
 * Every figure is worked out from the price, so it stays true when the price changes.
 */
export function valueLineHtml(kit) {
  const v = kit.value_maths || {};
  const hourNgn = digits(v.hour_ngn), hourUsd = digits(v.hour_usd), back = digits(v.hours_back_per_week);
  const priceNgn = digits(kit.price_now), priceUsd = digits(kit.price_usd);
  if (!hourNgn || !priceNgn || !back) return "";
  const hours = (h) => (h <= 0.5 ? "half an hour" : h === 1 ? "one hour" : `${+h.toFixed(1)} hours`);
  const pair = (ngn, usd) => (usd ? `<span class="money" data-ngn="${esc(ngn)}" data-usd="${esc(usd)}">${esc(ngn)}</span>` : esc(ngn));
  const n = (x) => x.toLocaleString("en-US");
  return `<p class="value-line">Here is the maths. Say one hour of your time is worth ${pair("₦" + n(hourNgn), hourUsd && "$" + n(hourUsd))}. ` +
    `The whole kit costs ${pair("₦" + n(priceNgn), priceUsd && "$" + n(priceUsd))}, one time. That is ${pair(hours(priceNgn / hourNgn), hourUsd && priceUsd ? hours(priceUsd / hourUsd) : "")} of your time. ` +
    `Now say these setups give you back just ${back === 2 ? "two" : back} hours a week. That is ${pair("₦" + n(back * hourNgn * 52), hourUsd && "$" + n(back * hourUsd * 52))} a year, from one payment.</p>`;
}

export function dualMoney(naira, rate) {
  const ngn = "₦" + Math.round(digits(naira)).toLocaleString("en-US");
  if (!rate) return ngn;
  const usd = "$" + Math.round(digits(naira) / rate).toLocaleString("en-US");
  return `<span class="money" data-ngn="${ngn}" data-usd="${usd}">${ngn}</span>`;
}
import { ctaItems, navMarkup, headerCta, setSetupNav, socialLinks, jsonLdScripts } from "./render.js";
import { revenueOptions, minSetupHtml, TASKS } from "../../api/_apply.js";

export function readFreebies() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "config", "freebies.json"), "utf8")).freebies;
}

export function readReplays() {
  const replays = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "freebies.json"), "utf8")).replays || [];
  for (const r of replays) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(r.youtube_id)) throw new Error(`config/freebies.json: youtube_id for replay "${r.id}" is not a valid YouTube ID.`);
  }
  return replays;
}

/** The written version of each replay: search engines cannot read the video. */
function replayNotesHtml({ intro, learn = [], notes = [] }) {
  const parts = [];
  if (intro) parts.push(`<p>${esc(intro)}</p>`);
  if (learn.length) parts.push(`<h4>What you will learn</h4>\n<ul>${learn.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`);
  if (notes.length) parts.push(`<details><summary>Read the session notes</summary>\n${notes.map(([h, t]) => `<h4>${esc(h)}</h4>\n<p>${esc(t)}</p>`).join("\n")}\n</details>`);
  return parts.length ? `<div class="replay-notes">\n${parts.join("\n")}\n</div>` : "";
}

export function readStarterKit() {
  const kit = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "starter-kit.json"), "utf8"));
  // Double your money back: the extra is the price itself, so it changes with the price.
  if (kit.guarantee_double) kit.guarantee_bonus = kit.price_now;
  // FAQ answers can use {price_now}, {price_was}, {guarantee_bonus}, {guarantee_days}, {partner_per} and {founding_cap}.
  const num = (s) => Number(String(s).replace(/[^0-9]/g, "")) || 0;
  const naira = (n) => "\u20a6" + Number(n).toLocaleString("en-US");
  const tokens = {
    price_now: kit.price_now,
    price_was: kit.price_was,
    guarantee_bonus: kit.guarantee_bonus,
    guarantee_days: kit.guarantee_days,
    founding_cap: kit.founding_cap,
    community_yearly: naira((kit.stack.bonuses.find((b) => b.community) || {}).value || 0),
    partner_per: naira(Math.round((num(kit.price_now) * (Number(kit.partner_pct) || 0)) / 100)),
  };
  const fill = (s) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in tokens ? tokens[k] : m));
  // The same answers as HTML, with every amount shown in naira or dollars by country.
  const rate = kitRate(kit);
  const moneyTokens = new Set(["price_now", "price_was", "guarantee_bonus", "community_yearly", "partner_per"]);
  const fillHtml = (s) => String(s).split(/(\{\w+\})/).map((part) => {
    const k = (part.match(/^\{(\w+)\}$/) || [])[1];
    if (!k || !(k in tokens)) return esc(part);
    return moneyTokens.has(k) ? dualMoney(tokens[k], rate) : esc(tokens[k]);
  }).join("");
  kit.faqs = (kit.faqs || []).map((f) => ({ question: fill(f.question), answer: fill(f.answer), answer_html: fillHtml(f.answer) }));
  return kit;
}

/** The Organization JSON-LD block, put on every page so each one names the same entity. */
export function orgSchema(site) {
  const pos = readPositioning();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${site.site_url}/#organization`,
    name: site.publisher_name,
    url: `${site.site_url}/`,
    logo: `${site.site_url}${site.logo_path}`,
    description: pos.entity_statement,
    knowsAbout: pos.knows_about,
    founder: { "@type": "Person", name: site.founder_name || site.author_full_name },
    areaServed: ["Nigeria", "Africa", "Worldwide"],
    sameAs: socialLinks(site),
  };
}

/** Entity statement, the four service pillars and the buyer FAQs for the home page and the Organization schema. */
export function readPositioning() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "config", "positioning.json"), "utf8"));
}

export function readSetupsConfig() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "config", "setups.json"), "utf8"));
}

/** ready = live (needs a video and a Selar link). draft = built only in the draft preview. */
function visibleSetups(cfg, drafts) {
  const setups = cfg.setups;
  for (const s of setups) {
    if (s.status === "ready") {
      const missing = ["video_url", "buy_url"].filter((k) => !s[k]);
      if (missing.length) throw new Error(`Setup "${s.slug}" is marked ready but has no ${missing.join(" or ")} in config/setups.json, so it will not build.`);
    }
  }
  return setups.filter((s) => s.status === "ready" || (drafts && s.status === "draft"));
}

/** Real messages and voice notes from class attendees (names blurred). Config lives in config/reviews.json. */
export function readReviews() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "config", "reviews.json"), "utf8"));
}

function reviewsHtml(cfg, ids) {
  const figs = (ids || []).map((id) => {
    const r = cfg.items[id];
    if (!r) throw new Error(`reviews.json has no item "${id}".`);
    const media = r.type === "video"
      ? `<video controls playsinline preload="none" poster="${esc(r.poster)}" width="${r.width}" height="${r.height}" aria-label="${esc(r.label)}"><source src="${esc(r.src)}" type="video/mp4"></video>`
      : `<img src="${esc(r.src)}" width="${r.width}" height="${r.height}" alt="${esc(r.alt)}" loading="lazy">`;
    const quote = r.quote ? `<q>${esc(r.quote)}</q>` : "";
    return `<figure class="proof-item${r.layout === "card" ? " proof-item--card" : ""}">${media}<figcaption>${quote}${r.note ? `<p class="proof-note">${esc(r.note)}</p>` : ""}${r.who ? `<span>${esc(r.who)}</span>` : ""}</figcaption></figure>`;
  });
  if (!figs.length) return "";
  // A run of cards sits two across. If the run is odd, the last card is centred on its own.
  let run = 0;
  figs.forEach((f, i) => {
    if (f.includes("proof-item--card")) run++;
    else run = 0;
    const last = i === figs.length - 1 || !figs[i + 1].includes("proof-item--card");
    if (f.includes("proof-item--card") && last && run % 2 === 1) figs[i] = f.replace("proof-item--card", "proof-item--card proof-item--solo");
  });
  return `<div class="proof-list">${figs.join("")}</div>`;
}

/** The offer: what the kit is, then each bonus in its own block with its worth. Numbers and text come from config/starter-kit.json. */
function stackHtml(kit, spotsLeft, taken, cap, founding = true) {
  const money = (n) => dualMoney(n, kitRate(kit));
  const bonuses = (kit.stack.bonuses || []).filter((b) => !b.only_while_spots || spotsLeft > 0);
  const total = bonuses.reduce((sum, b) => sum + (typeof b.value === "number" ? b.value : 0), 0);
  const blocks = bonuses.map((b0, i) => {
    // After the founding offer ends, a bonus can show its open_* wording instead.
    const b = !founding && b0.open_title ? { ...b0, title: b0.open_title, text: b0.open_text || b0.text, short: b0.open_short || b0.short } : b0;
    const scarcity = b.only_while_spots ? " Only for founding members. " + spotsLeft + " founding member spots left." : "";
    const value = typeof b.value === "number" ? money(b.value) : esc(b.value);
    const per = Math.round((Number(String(kit.price_now).replace(/[^0-9]/g, "")) * (Number(kit.partner_pct) || 0)) / 100);
    const n = per ? Math.ceil(Number(String(kit.price_now).replace(/[^0-9]/g, "")) / per) : 0;
    // Built from our own numbers and money() spans, so it is not escaped again.
    const partner = b.partner_math && per ? " At today's price, each person you introduce earns you " + money(per) + ". Say you introduce " + n + " business owners. That is " + money(per * n) + " back, more than you paid for the kit." : "";
    return `<div class="bonus-card"><p class="bonus-label">Bonus ${i + 1}</p><h3>${esc(b.title)}</h3><p>${esc(b.text)}${partner}${esc(scarcity)}</p><p class="bonus-value">${typeof b.value === "number" ? "Worth " : ""}${value}${b.value_note ? " " + esc(b.value_note) : ""}. Yours free.</p></div>`;
  }).join("");
  return `<p class="core-line"><strong>The AutoStack Starter Kit.</strong> ${esc(kit.core)}</p><h3 class="bonus-heading">${founding ? "You are getting in early, so you get these on top. Free." : "You also get these on top. Free."}</h3>${blocks}<div class="bonus-total"><p>Add it up. The bonuses alone are worth <strong>${money(total)}</strong>.</p>${founding ? `<p>You are not paying ${money(total)}. You are not even paying the regular ${money(kit.price_was)} for the kit.</p><p>Today, as a founding member, you pay just <strong>${money(kit.price_now)}</strong>. The kit and every bonus.</p>` : `<p>You pay <strong>${money(kit.price_now)}</strong>, one time. The kit and every bonus.</p>`}</div>`;
}

/** The closing recap: the kit and every bonus again, with its worth, right before the buy button. */
function recapHtml(kit, spotsLeft, cap) {
  const founding = kit.founding_price_active !== false;
  const money = (n) => dualMoney(n, kitRate(kit));
  const bonuses = (kit.stack.bonuses || []).filter((b) => !b.only_while_spots || spotsLeft > 0);
  const total = bonuses.reduce((sum, b) => sum + (typeof b.value === "number" ? b.value : 0), 0);
  const li = bonuses.map((b0, i) => {
    const b = !founding && b0.open_title ? { ...b0, title: b0.open_title, short: b0.open_short || b0.short } : b0;
    const worth = typeof b.value === "number" ? money(b.value) : esc(b.value);
    const only = b.only_while_spots ? `, first ${cap} founding members only` : "";
    return `<li><strong>Bonus ${i + 1}:</strong> ${esc(b.short || b.title)} <span>(${typeof b.value === "number" ? "worth " + worth : worth.toLowerCase()}${b.value_note ? " " + esc(b.value_note) : ""}${only})</span></li>`;
  }).join("");
  return `<div class="recap"><p class="recap-title">Here is what you get today:</p><ul class="tick-list"><li><strong>The AutoStack Starter Kit</strong> with every ready-made setup</li>${li}</ul><p class="recap-total">${money(total)} in bonuses. Yours free.</p></div>`;
}

function videoHtml(s) {
  if (s.video_url) {
    return `<div class="video-single"><video controls playsinline preload="metadata" aria-label="${esc(s.short_name)}: the setup working, start to finish"><source src="${esc(s.video_url)}" type="video/mp4"></video></div>`;
  }
  // Only reachable in the draft preview: a ready setup cannot build without a video.
  return `<div class="video-placeholder">Demo video goes here. Add video_url in config/setups.json.</div>`;
}

/**
 * The cold-traffic masterclass replay: a sales page and a thank-you page (config/replay.json).
 * ready = live (needs the Selar link, the replay, the refund text and the result media). draft = built only in the draft preview.
 */
function replayEntries({ site, drafts }) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "replay.json"), "utf8"));
  if (cfg.status !== "ready" && !drafts) return [];
  if (cfg.status === "ready") {
    const missing = [["buy_url", cfg.buy_url], ["replay_url", cfg.replay_url || cfg.replay_embed_url], ["refund", cfg.refund], ["result_media.src", cfg.result_media && cfg.result_media.src]].filter(([, v]) => !v).map(([k]) => k);
    if (missing.length) throw new Error(`The replay pages are marked ready but config/replay.json has no ${missing.join(", ")}, so they will not build.`);
  }
  const hole = (what) => `[CHINENYE: add ${what}]`;
  const m = cfg.result_media || {};
  const price = Number(String(cfg.price).replace(/[^0-9]/g, "")) || 0;
  const priceLine = cfg.price + (cfg.price_usd ? ` (about ${cfg.price_usd})` : "") + ", one time";
  const result_html = m.src
    ? (m.type === "video"
      ? `<div class="result-media"><video controls playsinline preload="metadata"${m.poster ? ` poster="${esc(m.poster)}"` : ""} aria-label="${esc(m.alt)}"><source src="${esc(m.src)}" type="video/mp4"></video></div>`
      : `<div class="result-media"><img src="${esc(m.src)}" alt="${esc(m.alt)}" loading="lazy"></div>`)
    : `<div class="video-placeholder result-media">${esc(hole("a screenshot or short recording of the sheet filling from bank alerts in config/replay.json"))}</div>`;
  let replay_html;
  if (/\.(mp4|webm)(\?|$)/i.test(cfg.replay_url || "")) {
    replay_html = `<div class="replay-player"><video controls playsinline preload="metadata" aria-label="${esc(cfg.class_name)}, masterclass replay"><source src="${esc(cfg.replay_url)}"></video></div>`;
  } else if (cfg.replay_embed_url) {
    replay_html = `<div class="replay-player"><iframe src="${esc(cfg.replay_embed_url)}" title="${esc(cfg.class_name)}, masterclass replay" allow="fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
  } else if (cfg.replay_url) {
    replay_html = `<p class="actions"><a class="btn btn--big" href="${esc(cfg.replay_url)}" rel="noopener">Open the replay</a></p>`;
  } else {
    replay_html = `<div class="video-placeholder">${esc(hole("the replay link in config/replay.json"))}</div>`;
  }
  const common = {
    class_name: cfg.class_name,
    class_date: cfg.class_date,
    pixel_json: JSON.stringify({ content_ids: [cfg.slug], content_name: cfg.class_name, content_type: "product", value: price, currency: "NGN" }).replace(/</g, "\\u003c"),
  };
  const withPage = (page) => ({ ...common, pixel_json: JSON.stringify({ page, ...JSON.parse(common.pixel_json) }).replace(/</g, "\\u003c") });
  return [
    {
      path: `/${cfg.slug}/`,
      template: "pages/replay.html",
      layout: "base-replay.html",
      title: `${cfg.class_name} | ${site.publisher_name}`,
      description: "The replay of my live masterclass. See Claude read your bank alert emails and fill your sheet with money in and money out.",
      noindex: true,
      extra: {
        ...withPage("sales"),
        cta_label: `${cfg.cta}, ${cfg.price}`,
        price_line: priceLine,
        buy_href: cfg.buy_url || "#",
        result_html,
        refund_text: cfg.refund || hole("refund policy in config/replay.json"),
      },
    },
    {
      path: `/${cfg.slug}/thank-you/`,
      template: "pages/replay-thanks.html",
      layout: "base-replay.html",
      title: `Your replay | ${site.publisher_name}`,
      description: "Your masterclass replay from The Automate Stack.",
      noindex: true,
      extra: { ...withPage("thanks"), replay_html },
    },
  ];
}

/**
 * /masterclass/ (config/masterclass.json). Ad clicks land here.
 * draft: the quick bridge page. It records the click with the Meta Pixel, then sends the visitor on to Luma (masterclass_url in config/site.json).
 * ready: a landing page that shows the offer and the starting price (min_setup_ngn in config/apply.json), with a register button to Luma.
 * The landing page also shows in the draft preview. Not indexed, no Markdown copy.
 */
function masterclassEntries({ site, drafts }) {
  if (!site.masterclass_url) return [];
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "masterclass.json"), "utf8"));
  const applyCfg = readApplyConfig();
  if (cfg.status === "ready" && !(Number(applyCfg.min_setup_ngn) > 0)) {
    throw new Error("The /masterclass page is marked ready but config/apply.json has no min_setup_ngn, so it will not build.");
  }
  if (cfg.status !== "ready" && !drafts) {
    return [
      {
        path: "/masterclass/",
        template: "pages/masterclass-bridge.html",
        layout: "base-bridge.html",
        title: `Live masterclass | ${site.publisher_name}`,
        description: "Taking you to the live masterclass page.",
        noindex: true,
      },
    ];
  }
  return [
    {
      path: "/masterclass/",
      template: "pages/masterclass-landing.html",
      layout: "base-sales.html",
      title: `${cfg.class_name} | ${site.publisher_name}`,
      description: "A free live class on claiming and verifying your business profile in ChatGPT Business Hub. Step by step, no coding.",
      noindex: true,
      extra: {
        header_note: "Free live masterclass",
        class_name: cfg.class_name,
        class_date: cfg.class_date,
        class_time: cfg.class_time,
        class_when: `${cfg.class_date}, ${cfg.class_time}`,
        min_setup_price_html: minSetupHtml(applyCfg, kitRate(readStarterKit())),
        pixel_json: JSON.stringify({ custom_event: "MasterclassPageView", content_name: cfg.class_name, content_category: "masterclass" }).replace(/</g, "\\u003c"),
      },
    },
  ];
}

/** The done-for-you application page (config/apply.json). */
function readApplyConfig() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "config", "apply.json"), "utf8"));
}

/** Links to /apply/ only show where the page exists: live when ready, and in the draft preview. */
function applyIsBuilt(drafts) {
  return readApplyConfig().status === "ready" || Boolean(drafts);
}

/**
 * /apply/: video, then the application form. No price on this page.
 * ready = live (needs video_src or video_id, and call_url). draft = built only in the draft preview.
 * video_src (an mp4 link) wins over video_id (YouTube).
 */
// Wording for the cost calculator: one set for owners with staff, one for people who work alone.
const CALC_TEAM = { calc_team: true, calc_title: "Calculate what the chasing costs you every year", calc_hours_q: "How many hours a week do you spend checking, chasing, or redoing your staff's work?", calc_hours_out: "Your time spent chasing:" };
const CALC_SOLO = { calc_team: false, calc_title: "Calculate what these jobs cost you every year", calc_hours_q: "How many hours a week do you spend on captions, video edits, DMs and typing in bank alerts?", calc_hours_out: "Your hours on these jobs:" };

// The month on /apply follows the calendar in Lagos. apply.js updates it again in the browser, so it rolls over on the 1st without a new build.
function lagosMonth(offset, now = new Date()) {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit" }).format(now).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
}

/** /apply shows one GIF under each matching heading, so each is its own token: dash_income, dash_ads, dash_social, dash_setup. */
function dashboardFigures() {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "dashboards.json"), "utf8"));
  return Object.fromEntries(cfg.shots.map((x) => [`dash_${x.id}`, `<figure class="dash"><img src="/assets/img/dashboards/${esc(x.file)}" alt="${esc(x.alt)}" width="760" loading="lazy" decoding="async"></figure>`]));
}

/** Real screenshots from the community. /services/ uses the "apply" list, /apply its own "apply_page" list. */
function applyProofHtml(list = "apply") {
  const rc = readReviews();
  const labels = rc.apply_labels || {};
  const items = Object.fromEntries(Object.entries(rc.items).map(([k, v]) => [k, k in labels ? { ...v, who: labels[k] } : v]));
  return reviewsHtml({ ...rc, items }, rc[list] || []);
}

/** What the home and services pages need to show the application button, the spots and the consultation link. */
function applyCtaCtx(site) {
  const cfg = readApplyConfig();
  const open = cfg.spots_open !== false;
  return {
    apply_cta_label: open ? site.apply_cta : site.apply_cta_waitlist,
    spots_per_month: cfg.spots_per_month,
    spots_open: open,
    month_full: !open,
    month: lagosMonth(0),
    next_month: lagosMonth(1),
    kit_path: cfg.kit_path,
    levels: cfg.levels.map((text, i) => ({ n: i + 1, text })),
  };
}

/** /book/: the short call-booking form for the BOOK keyword (config/book.json). Uses the /apply calendar link. Hidden from search. */
function bookEntries({ site, drafts }) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "book.json"), "utf8"));
  if (cfg.status !== "ready" && !drafts) return [];
  const call_url = readApplyConfig().call_url;
  if (cfg.status === "ready" && !call_url) throw new Error("/book is marked ready but config/apply.json has no call_url, so it will not build.");
  return [{
    path: "/book/",
    template: "pages/book.html",
    layout: "base-sales.html",
    title: `Book a call | ${site.publisher_name}`,
    description: "Tell me how your business runs today and the one task eating your week, then pick a time for a free 15-minute call.",
    noindex: true,
    extra: {
      header_note: "Free 15-minute call",
      book_tasks: cfg.tasks,
      min_setup_html: minSetupHtml(readApplyConfig()),
      book_setups: cfg.setups,
      call_url: call_url || "#",
      pixel_json: JSON.stringify({ custom_event: "BookPageView", content_name: "Book a call", content_type: "service" }),
    },
  }];
}

/** The dashboard pictures on the home page: scrolling GIFs cut from real screen recordings (config/dashboards.json). */
function dashboardsHtml() {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "dashboards.json"), "utf8"));
  const slides = cfg.shots.filter((x) => x.home_caption).map((x) => `<li class="card dash" data-label="${esc(x.tab)}"><figure><img src="/assets/img/dashboards/${esc(x.file)}" alt="${esc(x.alt)}" width="760" loading="lazy" decoding="async" style="display:block;width:100%;height:auto"><figcaption><strong>${esc(x.home_heading)}</strong> ${esc(x.home_caption)}</figcaption></figure></li>`).join("\n");
  return `<div class="carousel" data-carousel>\n<ul class="carousel-track">\n${slides}\n</ul>\n</div>`;
}

/** /apply/prepare/: the two questions asked after booking (weekly tasks and the 1 to 5 scale). Built when /apply is built. Hidden from search. */
function applyPrepareEntries({ site, drafts }) {
  const cfg = readApplyConfig();
  if (cfg.status !== "ready" && !drafts) return [];
  return [{
    path: "/apply/prepare/",
    template: "pages/apply-prepare.html",
    layout: "base-sales.html",
    title: `Before your call | ${site.publisher_name}`,
    description: "Two quick questions so the call goes straight to your business.",
    noindex: true,
    extra: {
      header_note: "Before your call",
      prepare_tasks: Object.entries(TASKS).map(([id, label]) => ({ id, label })),
      levels_today: cfg.levels.map((text, i) => ({ n: i + 1, text })),
      call_url: cfg.call_url || "#",
    },
  }];
}

function applyEntries({ site, drafts }) {
  const cfg = readApplyConfig();
  if (cfg.status !== "ready" && !drafts) return [];
  if (cfg.status === "ready") {
    const missing = [["video_src or video_id", cfg.video_src || cfg.video_id], ["call_url", cfg.call_url]].filter(([, v]) => !v).map(([k]) => k);
    if (missing.length) throw new Error(`/apply is marked ready but config/apply.json has no ${missing.join(", ")}, so it will not build.`);
  }
  const levels = cfg.levels.map((text, i) => ({ n: i + 1, text }));
  const attr = (v) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const video_html = cfg.video_src
    ? `<div class="apply-vsl" data-vsl><video id="apply-video" src="${attr(cfg.video_src)}"${cfg.video_poster ? ` poster="${attr(cfg.video_poster)}"` : ""} controls playsinline muted autoplay preload="auto" controlslist="nodownload" disablepictureinpicture aria-label="Why you still chase your team, video"></video><button type="button" class="vsl-sound">&#128264; Tap for sound</button></div><script src="/assets/js/vsl.js" defer></script>`
    : cfg.video_id
    ? `<div class="qc-player-frame"><iframe src="https://www.youtube-nocookie.com/embed/${attr(cfg.video_id)}?rel=0&amp;playsinline=1" title="Why you still chase your team, video" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`
    : `<div class="video-placeholder">Video goes here. Add video_src in config/apply.json.</div>`;
  const apply_json = JSON.stringify({ videoSrc: cfg.video_src || "", videoId: cfg.video_src ? "" : cfg.video_id, kitPath: cfg.kit_path, draft: cfg.status !== "ready" }).replace(/</g, "\\u003c");
  return [{
    path: "/apply/",
    template: "pages/apply.html",
    layout: "base-sales.html",
    title: `Request a spot for a done-for-you setup | ${site.publisher_name}`,
    description: "For business owners who pay staff and still chase every task. I build the systems inside the apps you already use and train your staff to run them. 3 new clients a month.",
    extra: {
      header_note: "Done-for-you setup, Limited Spots available",
      proof_html: applyProofHtml("apply_page"),
      video_html,
      ...dashboardFigures(),
      calc_cta: site.calc_cta,
      apply_json,
      revenue_options: revenueOptions(cfg),
      min_setup_html: minSetupHtml(cfg),
      levels_today: levels,
      month: lagosMonth(0),
      next_month: lagosMonth(1),
      spots_per_month: cfg.spots_per_month,
      spots_open: cfg.spots_open,
      month_full: !cfg.spots_open,
      call_url: cfg.call_url || "#",
      kit_path: cfg.kit_path,
      pixel_json: JSON.stringify({ custom_event: "ApplyPageView", content_name: "Done-for-you application", content_type: "service" }),
    },
  }];
}

/**
 * AutoStack Quick Class (config/classes.json): one registration page per class at /class/<classId>/,
 * and one shared watch page at /watch/ that reads ?class=<classId>.
 * ready = live (needs youtubeVideoId and ctaUrl). draft = built only in the draft preview.
 */
function quickClassEntries({ site, drafts }) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "classes.json"), "utf8"));
  const kit = readStarterKit();
  const fill = (s) => String(s || "").replace(/\{(price_now|guarantee_days)\}/g, (_, k) => kit[k]);
  const resolve = (u) => (String(u || "").startsWith("site:") ? site[String(u).slice(5)] || "" : String(u || ""));
  const classes = [];
  for (const [classId, c] of Object.entries(cfg.classes)) {
    if (!/^[a-z0-9-]+$/.test(classId)) throw new Error(`config/classes.json: "${classId}" is not a valid classId. Use lowercase letters, numbers and dashes.`);
    if (c.status === "ready") {
      const missing = [["youtubeVideoId", c.youtubeVideoId], ["ctaUrl", resolve(c.ctaUrl)], ["pitchSeconds", Number(c.pitchSeconds) > 0]].filter(([, v]) => !v).map(([k]) => k);
      if (missing.length) throw new Error(`Quick Class "${classId}" is marked ready but config/classes.json has no ${missing.join(", ")}, so it will not build.`);
    }
    if (c.status === "ready" || (drafts && c.status === "draft")) classes.push({ classId, ...c });
  }

  const ctaHref = (c) => {
    const raw = resolve(c.ctaUrl);
    if (!raw) return "#";
    const u = new URL(raw, site.site_url);
    u.searchParams.set("utm_source", "quickclass");
    u.searchParams.set("utm_medium", "watchpage");
    u.searchParams.set("utm_campaign", c.classId);
    return u.toString();
  };
  const reviewsCfg = readReviews();
  const offerHtml = (c) => {
    const o = c.offer || {};
    // Community wins, shared by every class (watch_page in config/reviews.json).
    const proof = (reviewsCfg.watch_page || []).length ? reviewsHtml(reviewsCfg, reviewsCfg.watch_page) : "";
    const faq = (o.faq || []).map((f) => `<details><summary>${esc(f.question)}</summary><p>${esc(fill(f.answer))}</p></details>`).join("");
    return `<template id="qc-offer-${c.classId}"><section class="qc-offer" aria-labelledby="qc-offer-h-${c.classId}">
  <h2 id="qc-offer-h-${c.classId}">${esc(o.heading || "The AutoStack Starter Kit")}</h2>
  <ul class="tick-list">${(o.kitSummary || []).map((l) => `<li>${esc(fill(l))}</li>`).join("")}</ul>
  <p class="qc-price"><strong>${esc(fill(o.priceText))}</strong></p>
  ${o.foundingLine ? `<p>${esc(fill(o.foundingLine))}</p>` : ""}
  ${o.refundNote ? `<p>${esc(fill(o.refundNote))}${o.refundUrl ? ` <a href="${esc(o.refundUrl)}">${esc(o.refundLinkText || "How the guarantee works")}</a>` : ""}</p>` : ""}
  ${proof ? `<h3>${esc(reviewsCfg.watch_title || "Inside the community")}</h3>${proof}` : ""}
  ${faq ? `<h3>Questions</h3><div class="faq-list">${faq}</div>` : ""}
</section></template>`;
  };
  const testimonialsHtml = (c) => {
    // Slot for real testimonials only. Leave "testimonials" empty in config/classes.json until you have them.
    const list = (c.testimonials || []).filter((t) => t && t.quote && t.name);
    if (!list.length) return "<!-- testimonials slot: add real ones to config/classes.json -->";
    return `<section class="section"><div class="wrap read-wide"><h2>What people said</h2>${list.map((t) => `<blockquote class="qc-quote"><p>${esc(t.quote)}</p><footer>${esc(t.name)}</footer></blockquote>`).join("")}</div></section>`;
  };

  // Plain text with optional [text](https://...) links. Everything else is escaped.
  const inline = (t) => esc(String(t || "")).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  // Headline markup: **words** get the accent colour, __words__ get an underline. Everything else is escaped.
  const headlineHtml = (t) => esc(String(t || "")).replace(/\*\*(.+?)\*\*/g, '<span class="qc-hl">$1</span>').replace(/__(.+?)__/g, '<span class="qc-ul">$1</span>');
  const plainHeadline = (t) => String(t || "").replace(/\*\*|__/g, "");
  const introHtml = (c) => {
    // Optional short "register" video in her own voice. Leave introVideoId empty to hide it. Autoplays muted (browsers block sound until a tap); the button restarts it with sound.
    const id = String(c.introVideoId || "");
    if (!id) return "";
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) throw new Error(`config/classes.json: introVideoId for "${c.classId}" is not a valid YouTube ID.`);
    const src = `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1&autoplay=1`;
    return `<div class="qc-intro"><iframe src="${src}&mute=1" title="A quick note before you register" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe><button type="button" class="qc-sound" data-qc-sound="${src}&mute=0">Tap for sound</button></div>`;
  };
  const proofHtml = (c) => {
    // Real community messages from config/reviews.json. Each class lists which ones to show.
    const pr = c.proof || {};
    const ids = pr.reviews || reviewsCfg.watch_page || [];
    if (!ids.length) return "";
    return `<section class="section section--tint qc-proof"><div class="wrap"><h2>${esc(pr.heading || reviewsCfg.watch_title || "Inside the community")}</h2>${pr.intro ? `<p>${esc(pr.intro)}</p>` : ""}${reviewsHtml(reviewsCfg, ids)}${pr.caption ? `<p class="qc-proof-note">${esc(pr.caption)}</p>` : ""}${pr.close ? `<p class="qc-proof-close">${esc(pr.close)}</p>` : ""}</div></section>`;
  };
  const faqHtml = (c) => {
    const list = (c.faq || []).filter((f) => f && f.question && f.answer);
    if (!list.length) return "";
    return `<section class="section"><div class="wrap read-wide"><h2>${esc(c.faqTitle || "Questions")}</h2><div class="faq-list">${list.map((f) => `<details><summary>${esc(f.question)}</summary><p>${esc(fill(f.answer))}</p></details>`).join("")}</div></div></section>`;
  };

  const previewHtml = (c) => {
    const v = c.preview || {};
    if (v.video) {
      // A short phone recording: silent, looping, narrow. The poster shows first and when motion is switched off.
      return `<figure class="qc-preview qc-preview--phone"><video src="${esc(v.video)}" poster="${esc(v.src || "")}" width="${Number(v.width) || 432}" height="${Number(v.height) || 960}" muted loop playsinline autoplay preload="metadata" aria-label="${esc(v.alt || "")}"></video>${v.caption ? `<figcaption>${esc(v.caption)}</figcaption>` : ""}</figure>`;
    }
    if (!v.src) return "";
    return `<figure class="qc-preview"><img src="${esc(v.src)}" width="${Number(v.width) || 720}" height="${Number(v.height) || 438}" alt="${esc(v.alt || "")}" loading="lazy">${v.caption ? `<figcaption>${esc(v.caption)}</figcaption>` : ""}</figure>`;
  };

  // Only what the watch page script needs. "<" is escaped so the JSON can sit safely inside a script tag.
  const classesJson = JSON.stringify(Object.fromEntries(classes.map((c) => [c.classId, {
    title: c.title, videoId: c.youtubeVideoId || "", pitchSeconds: Number(c.pitchSeconds) || 0,
    ctaText: c.ctaText || "Get the Starter Kit", ctaHref: ctaHref(c),
  }]))).replace(/</g, "\\u003c");

  return [
    ...classes.map((c) => ({
      path: `/class/${c.classId}/`,
      template: "pages/class.html",
      layout: "base-quickclass.html",
      title: `${c.title}: free AutoStack Quick Class | ${site.publisher_name}`,
      description: `${plainHeadline(c.headline)} A free AutoStack Quick Class.`,
      noindex: c.status !== "ready",
      extra: {
        class_id: c.classId, title: c.title, headline: plainHeadline(c.headline), headline_html: headlineHtml(c.headline), subhead: c.subhead, for_whom: c.forWhom,
        learn: (c.learn || []).map((l) => (typeof l === "string" ? { text: l } : { title: l.title || "", text: l.text || "" })),
        subhead2: c.subhead2 || "", urgent_text: c.urgent || "",
        why_eyebrow: (c.why || {}).eyebrow || "", why_heading: (c.why || {}).heading || "",
        why_paragraphs: ((c.why || {}).paragraphs || []).map((t) => ({ text: inline(t) })),
        why_changes_intro: (c.why || {}).changesIntro || "", why_changes: ((c.why || {}).changes || []).map((text) => ({ text })),
        learn_eyebrow: c.learnEyebrow || "", learn_heading: c.learnHeading || "What you will see", learn_intro: c.learnIntro || "",
        final_heading: c.finalHeading || `${c.title}, free`, final_text: c.finalText || "", testimonials_html: testimonialsHtml(c), preview_html: previewHtml(c), proof_html: proofHtml(c), intro_html: introHtml(c), faq_html: faqHtml(c),
      },
    })),
    {
      path: "/watch/",
      template: "pages/watch.html",
      layout: "base-quickclass.html",
      title: `AutoStack Quick Class | ${site.publisher_name}`,
      description: "Watch your free AutoStack Quick Class.",
      noindex: true,
      extra: { classes_json: classesJson, offer_templates: classes.map(offerHtml).join("\n") },
    },
  ];
}

export function buildPages({ out, site, posts, drafts }) {
  const freebies = readFreebies();
  const replays = readReplays();
  const ogImage = `${site.site_url}${site.default_og_image}`;
  const base = {
    ...site,
    year: new Date().getFullYear(),
    cta_items: ctaItems(site),
    draft_banner: false,
    has_blog: posts.length > 0,
    og_type: "website",
    og_image: ogImage,
    prev_next_links: "",
    article_meta: "",
    jsonld: "",
    robots: drafts ? "noindex, nofollow" : "",
  };

  const latest = posts.slice(0, 3).map((p) => ({ url: `/blog/${p.slug}/`, title: p.title, summary: p.summary }));
  const pos = readPositioning();
  const org = orgSchema(site);
  const resolveHref = (h) => (String(h).startsWith("site:") ? site[String(h).slice(5)] : h);
  const linkHtml = (l) => {
    if (!l) return "";
    const href = resolveHref(l.href);
    return `<a href="${esc(href)}"${/^https?:/.test(href) ? ' rel="noopener"' : ""}>${esc(l.label)}</a>`;
  };
  const homeFaqs = pos.faqs.map((f, i) => ({
    question: f.question,
    answer: f.answer,
    open: i === 0 ? " open" : "",
    link_html: f.link ? ` ${linkHtml(f.link)}` : "",
  }));
  const homeFaqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: pos.faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
  };

  const kit = readStarterKit();
  const reviewsCfg = readReviews();
  // Founding member spots. Update founding_taken in config/starter-kit.json whenever someone joins.
  const foundingCap = Number(kit.founding_cap) || 0;
  const foundingTaken = Number(kit.founding_taken) || 0;
  // founding_price_active: false ends the founding offer (no strike-through price, no founding-only bonuses).
  const foundingActive = kit.founding_price_active !== false;
  const spotsLeft = foundingActive ? Math.max(0, foundingCap - foundingTaken) : 0;
  // Partner share maths, worked out from the price so it stays true when the price changes.
  const priceNum = Number(String(kit.price_now).replace(/[^0-9]/g, "")) || 0;
  const partnerPer = Math.round((priceNum * (Number(kit.partner_pct) || 0)) / 100);
  const partnerN = partnerPer ? Math.ceil(priceNum / partnerPer) : 0;
  const naira = (n) => "\u20a6" + Number(n).toLocaleString("en-US");
  const scarcityLine = foundingCap && spotsLeft > 0 ? `${spotsLeft} founding member spots left` : "";
  const onboardingLine = !foundingCap || !foundingActive ? "" : spotsLeft > 0
    ? `The first ${foundingCap} founding members also get a one-on-one onboarding call with me, so I understand your use case. ${spotsLeft} founding member spots left.`
    : `The first ${foundingCap} founding members got a one-on-one onboarding call with me. Those spots are full.`;
  const kitFaqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: kit.faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
  };
  const setupCfg = readSetupsConfig();
  const setups = visibleSetups(setupCfg, drafts);
  const setupPurchaseValue = Number(String(setupCfg.price).replace(/[^0-9]/g, "")) || 0;
  setSetupNav(setups.filter((s) => s.status === "ready").map((s) => ({ url: `/setups/${s.slug}/`, label: s.short_name, note: "One job done for " + setupCfg.price })));
  // "<" is escaped so the JSON can sit safely inside a script tag.
  const setupNamesJson = JSON.stringify(Object.fromEntries(setups.map((s) => [s.slug, s.name]))).replace(/</g, "\\u003c");
  const setupNotionJson = JSON.stringify(Object.fromEntries(setups.filter((s) => /^https:\/\//.test(s.notion_url || "")).map((s) => [s.slug, s.notion_url]))).replace(/</g, "\\u003c");
  // The founding-member FAQ only makes sense while the founding price runs.
  const kitFaqs = kit.faqs.filter((f) => foundingActive || !/^What does founding member mean/.test(f.question));
  const communityYearly = naira((kit.stack.bonuses.find((b) => b.community) || {}).value || 0);
  // Every amount on the kit pages shows in naira in Nigeria and in dollars elsewhere.
  const rate = kitRate(kit);
  const dual = (n) => dualMoney(n, rate);
  const faqItems = (list) => list.map((f, i) => ({ ...f, answer_html: f.answer_html || esc(f.answer), open: i === 0 ? " open" : "" }));
  const kitExtra = { faqs: faqItems(kitFaqs), founding_active: foundingActive, founding_inactive: !foundingActive,
    value_line_html: valueLineHtml(kit), price_now_html: dual(kit.price_now), price_was_html: dual(kit.price_was), guarantee_bonus_html: dual(kit.guarantee_bonus), community_yearly_html: dual((kit.stack.bonuses.find((b) => b.community) || {}).value || 0),
    community_line_html: foundingActive ? `Everything above, one time. The community alone becomes ${dual((kit.stack.bonuses.find((b) => b.community) || {}).value || 0)} a year later, and it is free for life for founding members.` : "You pay once and get every setup on this page, plus the community. The community is included for a limited time only. Buy now and it comes with your kit. Buy later and you get the kit on its own.",
    community_line: foundingActive ? `Everything above, one time. The community alone becomes ${communityYearly} a year later, and it is free for life for founding members.` : "You pay once and get every setup on this page, plus the community. The community is included for a limited time only. Buy now and it comes with your kit. Buy later and you get the kit on its own.",
    nocode_answer: "No coding needed. If you can follow a 5-minute video, you can set this up.",
    apply_hero_html: "", apply_skip_html: "", apply_built_html: "", calc_slot: "", calc_top: "", header_note: "The AutoStack Starter Kit", guarantee_bonus: kit.guarantee_bonus, guarantee_days: kit.guarantee_days, price_was: kit.price_was, price_now: kit.price_now, scarcity_line: scarcityLine, community_yearly: naira((kit.stack.bonuses.find((b) => b.community) || {}).value || 0), partner_per: naira(partnerPer), partner_n: partnerN, partner_back: naira(partnerPer * partnerN), onboarding_line: onboardingLine, stack_html: stackHtml(kit, spotsLeft, foundingTaken, foundingCap, foundingActive), recap_html: recapHtml(kit, spotsLeft, foundingCap), trust: [], buy_href: site.starter_kit_url, pixel_json: JSON.stringify({ content_ids: ["starter-kit"], content_name: "AutoStack Starter Kit", content_type: "product", value: Number(String(kit.price_now).replace(/[^0-9]/g, "")) || 0, currency: "NGN" }).replace(/</g, "\u003c"), reviews_title: reviewsCfg.title, reviews_intro: reviewsCfg.intro, reviews_html: reviewsHtml(reviewsCfg, reviewsCfg.starter_kit_top), reviews_more_title: reviewsCfg.more_title, reviews_buy_title: reviewsCfg.buy_title, reviews_buy_html: reviewsHtml(reviewsCfg, reviewsCfg.starter_kit_buy), reviews_more_html: reviewsHtml(reviewsCfg, reviewsCfg.starter_kit_more), reviews_community_html: reviewsHtml(reviewsCfg, reviewsCfg.starter_kit_community) };
  // Links to /apply/ and the cost calculator: the team page only, and the links only where /apply/ exists.
  const applyCfg = readApplyConfig();
  const applyLinks = applyIsBuilt(drafts);
  const teamExtras = () => ({
    nocode_answer: kit.pages.team.nocode || "",
    calc_top: renderPartial("cost-calc", { ...CALC_TEAM, calc_class: "", calc_note: "Use your own numbers below.", calc_close: "", calc_compare: true, price_now: kit.price_now, price_usd: kit.price_usd || "" }),
    calc_link: "Work out what this costs your business in naira or dollars",
    ...(applyLinks ? {
      apply_hero_html: `<p class="apply-bridge">Want me to build this for your business and train your staff directly? I take ${applyCfg.spots_per_month} clients a month. <a href="/apply/">Request a spot here</a>.</p>`,
      apply_skip_html: `<p>Skip the DIY kit if you want me to set everything up and train your team for you. I take ${applyCfg.spots_per_month} done-for-you clients a month. <a href="/apply/">Request a spot here</a>.</p>`,
      apply_built_html: `<p>For businesses with staff, I also build these systems myself and train the team, ${applyCfg.spots_per_month} clients a month. <a href="/apply/">Request a spot here</a>.</p>`,
    } : {}),
  });
  // The solo pages get the calculator too, without the payroll questions.
  const soloCalc = () => ({
    calc_top: renderPartial("cost-calc", { ...CALC_SOLO, calc_class: "", calc_note: "Use your own numbers below.", calc_close: "", calc_compare: true, price_now: kit.price_now, price_usd: kit.price_usd || "" }),
    calc_link: "Work out what this costs you in naira or dollars",
  });
  const kitPage = (v) => {
    const c = kit.pages[v];
    return {
      ...(v === "team" ? teamExtras() : soloCalc()),
      pains_intro: moneyHtml(c.pains_intro || ""),
      hero_eyebrow: c.eyebrow || "", hero_callout: moneyHtml(c.callout || ""), hero_title: c.title, hero_video: c.hero_video && c.hero_video.src ? "1" : "", hero_video_src: (c.hero_video && c.hero_video.src) || "", hero_video_poster: (c.hero_video && c.hero_video.poster) || "", hero_video_label: (c.hero_video && c.hero_video.label) || "", hero_clips: c.hero_video && c.hero_video.src ? "" : (c.hero_clips || kit.hero_clips || []).length ? (c.hero_clips || kit.hero_clips) : "", hero_tap: kit.hero_tap, hero_cta: c.hero_cta, h1_class: c.title.length > 85 ? "h1-long" : "", hero_sub: moneyHtml(c.sub), cta_label: c.cta, pains: c.pains || [], skip: (c.skip || []).map((text) => ({ text })), skip_class: v === "team" ? "" : " section--tint",
      groups_title: kit.groups_title, groups_intro: kit.groups_intro, groups: kit.groups.map((g) => ({ ...g, media_html: (c.group_videos === false ? [] : [[g.video, g.poster], [g.video2, g.poster2]]).filter((m) => m[0]).map((m) => `<video class="pillar-video" controls playsinline preload="none" poster="${m[1]}"><source src="${m[0]}" type="video/mp4"></video>`).join("") })), price_title: kit.price_title,
      pixel_json: JSON.stringify({ content_ids: ["starter-kit"], content_name: "AutoStack Starter Kit", content_type: "product", page_variant: v, value: Number(String(kit.price_now).replace(/[^0-9]/g, "")) || 0, currency: "NGN" }).replace(/</g, "\\u003c"),
    };
  };
  const replayPages = replayEntries({ site, drafts });
  const pages = [
    ...replayPages,
    ...masterclassEntries({ site, drafts }),
    ...applyEntries({ site, drafts }),
    ...applyPrepareEntries({ site, drafts }),
    ...bookEntries({ site, drafts }),
    ...quickClassEntries({ site, drafts }),
    {
      path: "/",
      template: "pages/home.html",
      title: "AI Automation Agency | Done-for-you AI Automation + Staff Training",
      description: pos.meta_description,
      jsonld: jsonLdScripts(org, { "@context": "https://schema.org", "@type": "WebSite", name: site.publisher_name, url: `${site.site_url}/` }, homeFaqSchema),
      extra: { latest, ...applyCtaCtx(site), home_reviews_title: reviewsCfg.home_title, home_reviews_intro: reviewsCfg.home_intro, home_reviews_html: reviewsHtml(reviewsCfg, reviewsCfg.home), entity_statement: pos.entity_statement, faq_title: pos.faq_title, home_faqs: homeFaqs, dashboards_html: dashboardsHtml(), min_setup_html: minSetupHtml(readApplyConfig()) },
    },
    {
      path: "/services/",
      template: "pages/services.html",
      title: `Done-for-you AI automation for businesses with staff | ${site.publisher_name}`,
      description: "For business owners who pay staff and still chase every task. I build the systems inside the apps you already use, add a dashboard, and train your staff to run them. 3 new clients a month.",
      extra: { ...applyCtaCtx(site), proof_title: readReviews().apply_title || "", proof_html: applyProofHtml() },
    },
    {
      path: "/freebies/",
      template: "pages/freebies.html",
      title: `Free resources | ${site.publisher_name}`,
      description: "Free resources from The Automate Stack. Start with the AutoStack Checklist and get your lost hours back.",
      extra: { freebies, replays: replays.map((r) => ({ ...r, notes_html: replayNotesHtml(r) })), has_replays: replays.length > 0, bridge_html: applyLinks ? `<p class="replay-bridge">Want these set up inside your business? I build them and train your staff to run them. <a href="/apply/">${esc(applyCtaCtx(site).apply_cta_label)}</a></p>` : "" },
    },
    {
      path: "/starter-kit/",
      template: "pages/starter-kit.html",
      layout: "base-sales.html",
      title: `The AutoStack Starter Kit | ${site.publisher_name}`,
      description: "Ready-made templates that connect AI to the tools you already use: Notion, Gmail, your spreadsheets, Canva and Trello. Claude skills built in, a test checklist on each one.",
      jsonld: jsonLdScripts(kitFaqSchema),
      extra: { ...kitExtra, ...kitPage("solution") },
    },
    // For visitors who feel the pain but have not yet thought of AI as the fix. Hidden from search, reached from ads.
    {
      path: "/reclaim-your-time/",
      template: "pages/starter-kit-problem.html",
      layout: "base-sales.html",
      title: `Let AI plan your content, edit your videos and track your money | ${site.publisher_name}`,
      description: "Connect simple templates to the apps you already use so your reports, money tracking and posts get done in one sitting. No coding needed.",
      noindex: true,
      canonicalPath: "/starter-kit/",
      jsonld: jsonLdScripts(kitFaqSchema),
      extra: { ...kitExtra, ...kitPage("problem") },
    },
    // For owners who already pay a VA or staff and still chase and redo the work. Hidden from search, reached from ads.
    {
      path: "/team-starter-kit/",
      template: "pages/starter-kit-team.html",
      layout: "base-sales.html",
      title: `Stop chasing the team you already pay | ${site.publisher_name}`,
      description: "Give your VA, admin or social media manager ready-made AI setups inside the Google Drive, Gmail and Notion you already use. Your team runs the system.",
      noindex: true,
      canonicalPath: "/starter-kit/",
      jsonld: jsonLdScripts(kitFaqSchema),
      extra: { ...kitExtra, ...kitPage("team"), faqs: faqItems([...(kit.pages.team.faqs || []), ...kitFaqs]) },
    },
    ...setups.map((s) => ({
      path: `/setups/${s.slug}/`,
      template: "pages/setup.html",
      layout: "base-sales.html",
      title: `${s.name} | ${site.publisher_name}`,
      description: s.lead,
      jsonld: jsonLdScripts({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: s.faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
      }),
      extra: {
        ...s,
        trust: s.trust.map((label) => ({ label })),
        price: setupCfg.price,
        header_note: `${s.short_name} \u00b7 ${setupCfg.price} one time`,
        buy_href: s.buy_url || "#",
        video_html: videoHtml(s),
        faqs: s.faqs.map((f, i) => ({ ...f, open: i === 0 ? " open" : "" })),
        reviews_title: reviewsCfg.title,
        reviews_intro: reviewsCfg.intro,
        reviews_html: reviewsHtml(reviewsCfg, s.review_ids),
        purchase_value: Number(String(setupCfg.price).replace(/[^0-9]/g, "")) || 0,
        pixel_json: JSON.stringify({ content_ids: [s.slug], content_name: s.short_name, content_type: "product", value: Number(String(setupCfg.price).replace(/[^0-9]/g, "")) || 0, currency: "NGN" }).replace(/</g, "\\u003c"),
      },
    })),
    // Draft for now: the Club upsell is built only in the draft preview until the founding buyers are in.
    ...(drafts ? [{
      path: "/before-you-go/",
      template: "pages/before-you-go.html",
      layout: "base-sales.html",
      title: `Before you go | ${site.publisher_name}`,
      description: "One more step: join the AutoStack community, from The Automate Stack.",
      noindex: true,
      extra: {
        ...setupCfg.club,
        trust: ["Secure payment", "Instant access"].map((label) => ({ label })),
        header_note: `${setupCfg.club.name} · ${setupCfg.club.price} ${setupCfg.club.price_note}`,
        buy_href: setupCfg.club.buy_url || "#",
        annual_buy_href: setupCfg.club.annual_buy_url || "#",
        setup_names_json: setupNamesJson,
        purchase_value: Number(String(setupCfg.price).replace(/[^0-9]/g, "")) || 0,
        pixel_json: "{}",
        setup_notion_json: setupNotionJson,
      },
    }] : []),
    {
      path: "/privacy/",
      template: "pages/privacy.html",
      title: `Privacy note | ${site.publisher_name}`,
      description: "What The Automate Stack collects, why, and how to ask for it to be deleted. Short and plain.",
    },
    {
      path: "/404/",
      file: "404.html",
      template: "pages/404.html",
      title: `Page not found | ${site.publisher_name}`,
      description: "This page could not be found.",
      noindex: true,
      canonicalPath: "/",
    },
  ];

  return pages.map((pg) => {
    const html = renderPage(pg.template, {
      ...base,
      pixel_json: "{}",
      purchase_value: setupPurchaseValue,
      ...(pg.extra || {}),
      header_cta: headerCta(site, readApplyConfig()),
      nav_desktop: navMarkup(pg.path === "/" ? "/__home__" : pg.path, posts.length > 0, headerCta(site, readApplyConfig())).desktop,
      nav_mobile: navMarkup(pg.path === "/" ? "/__home__" : pg.path, posts.length > 0, headerCta(site, readApplyConfig())).mobile,
      page_title: pg.title,
      og_title: pg.title,
      description: pg.description,
      canonical: `${site.site_url}${pg.canonicalPath || pg.path}`,
      jsonld: pg.noindex || pg.path === "/" ? pg.jsonld || "" : jsonLdScripts(org) + (pg.jsonld ? "\n  " + pg.jsonld : ""),
      robots: pg.noindex ? "noindex, nofollow" : base.robots,
    }, pg.layout);
    writeFile(pg.file ? path.join(out, pg.file) : path.join(out, pg.path.slice(1), "index.html"), html);
    return { path: pg.path, title: pg.title, description: pg.description, indexable: !pg.noindex };
  });
}

const PIXEL_BLOCK = /\n?<!-- meta-pixel:start -->[\s\S]*?<!-- meta-pixel:end -->\n?/g;
const ORG_BLOCK = /\n?<!-- org-schema:start -->[\s\S]*?<!-- org-schema:end -->\n?/g;
const NOTICE_BLOCK = /\n?<!-- meta-notice:start -->[\s\S]*?<!-- meta-notice:end -->\n?/g;

/**
 * The pages written by hand (no shared template) get the same Pixel and tracking notice, between markers,
 * so the one Pixel ID in config/site.json is the only place to change. Runs only for the real build.
 * With no ID set it removes the blocks again.
 */
export function injectIntoHandWrittenPages(site) {
  const on = Boolean(site.meta_pixel_id);
  const pixel = on ? renderPartial("meta-pixel", { meta_pixel_id: site.meta_pixel_id, pixel_json: "{}", purchase_value: 0 }).trim() : "";
  const loc = site.location_line ? '<p class="text-center text-[11px] text-muted-stone pt-4 px-6">' + site.location_line + "</p>" : "";
  const reg = site.registration_line ? '<p class="text-center text-[11px] text-muted-stone pt-4 px-6">' + site.registration_line + "</p>" : "";
  const pix = on ? '<p class="text-center text-[11px] text-muted-stone py-4 px-6">This site uses the Meta Pixel to measure my ads. It saves cookies on your device. See the <a href="/privacy/" class="underline">privacy note</a> for what it records and how to opt out.</p>' : "";
  const notice = [loc, reg, pix].filter(Boolean).join("\n");
  const changed = [];
  for (const d of fs.readdirSync(PUBLIC, { withFileTypes: true })) {
    if (!d.isDirectory() || ["blog", "assets", "api"].includes(d.name) || d.name.startsWith(".")) continue;
    const file = path.join(PUBLIC, d.name, "index.html");
    if (!fs.existsSync(file)) continue;
    const before = fs.readFileSync(file, "utf8");
    if (before.includes('class="skip-link"')) continue; // generated page, already handled by the layout
    let h = before.replace(PIXEL_BLOCK, "").replace(NOTICE_BLOCK, "").replace(ORG_BLOCK, "");
    h = h.replace("</head>", () => "<!-- org-schema:start -->\n" + jsonLdScripts(orgSchema(site)) + "\n<!-- org-schema:end -->\n</head>");
    if (on) h = h.replace("</head>", () => "<!-- meta-pixel:start -->\n" + pixel + "\n<!-- meta-pixel:end -->\n</head>");
    if (notice) {
      const i = h.lastIndexOf("</footer>");
      if (i > -1) h = h.slice(0, i) + "<!-- meta-notice:start -->\n" + notice + "\n<!-- meta-notice:end -->\n" + h.slice(i);
    }
    if (h !== before) { fs.writeFileSync(file, h); changed.push("/" + d.name + "/"); }
  }
  return changed;
}

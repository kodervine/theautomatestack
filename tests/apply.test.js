// /apply: validation, routing and the cost calculator maths.
import test from "node:test";
import assert from "node:assert/strict";
import { validateApplication, routeApplication, applicationNotes, applyEventPayload, validateContact, applyStartedPayload } from "../api/_apply.js";
import { sendResendEvent } from "../api/_resend.js";
import { costOf, WEEKS_PER_MONTH, hourlyRate } from "../public/assets/js/cost-math.js";
import geo from "../api/geo.js";
import { moneyHtml, kitRate, dualMoney, valueLineHtml } from "../scripts/lib/pages.js";

const good = {
  name: "Ada", email: "Ada@Example.com", whatsapp: "+234 801 234 5678", staff: "2", tasks: ["money", "reports"],
  today: "1", goal: "4", timeline: "now", budget: "ready", tools: ["Gmail", "WhatsApp"], watched_seconds: 312.7,
};

test("a complete application passes and is tidied", () => {
  const { ok, value } = validateApplication(good);
  assert.equal(ok, true);
  assert.equal(value.email, "ada@example.com");
  assert.equal(value.today, 1);
  assert.equal(value.watched, 313);
  assert.deepEqual(value.tools, ["Gmail", "WhatsApp"]);
});

test("missing answers come back as field errors", () => {
  const { ok, errors } = validateApplication({ ...good, email: "nope", today: "9", tools: [], budget: "" });
  assert.equal(ok, false);
  assert.deepEqual(Object.keys(errors).sort(), ["budget", "email", "today", "tools"]);
});

test("ads, payments and analytics tools are accepted", () => {
  const { value } = validateApplication({ ...good, tools: ["Meta Ads", "Stripe", "Metricool or Buffer"] });
  assert.deepEqual(value.tools, ["Meta Ads", "Stripe", "Metricool or Buffer"]);
});

test("unknown tools are dropped", () => {
  const { value } = validateApplication({ ...good, tools: ["Gmail", "<script>"] });
  assert.deepEqual(value.tools, ["Gmail"]);
});

test("routing: researching or not ready goes to the kit", () => {
  assert.equal(routeApplication({ timeline: "research", budget: "ready" }, { spotsOpen: true }).route, "kit");
  assert.equal(routeApplication({ timeline: "now", budget: "no" }, { spotsOpen: true }).route, "kit");
  assert.equal(routeApplication({ timeline: "research", budget: "no" }, { spotsOpen: false }).route, "kit");
});

test("routing: someone who works alone can still book the call", () => {
  assert.equal(routeApplication({ timeline: "now", budget: "ready", staff: "none" }, { spotsOpen: true }).route, "call");
});

test("unknown tasks are dropped and at least one is needed", () => {
  assert.deepEqual(validateApplication({ ...good, tasks: ["money", "hack"] }).value.tasks, ["money"]);
  assert.ok(validateApplication({ ...good, tasks: [] }).errors.tasks);
});

test("routing: budget and a spot gets the call, tagged Ready or Later", () => {
  assert.deepEqual(routeApplication({ timeline: "now", budget: "ready" }, { spotsOpen: true }), { route: "call", tag: "Ready" });
  assert.deepEqual(routeApplication({ timeline: "now", budget: "later" }, { spotsOpen: true }), { route: "call", tag: "Later" });
  assert.deepEqual(routeApplication({ timeline: "soon", budget: "ready" }, { spotsOpen: true }), { route: "call", tag: "Later" });
});

test("routing: a full month goes to the waitlist", () => {
  assert.equal(routeApplication({ timeline: "now", budget: "ready" }, { spotsOpen: false }).route, "waitlist");
});

test("the Notion note carries the answers and no price", () => {
  const { value } = validateApplication({ ...good, cost: { currency: "USD", monthly: 500, yearly: 6000 } });
  const notes = applicationNotes(value, { tag: "Ready" });
  assert.match(notes, /Route: Ready/);
  assert.match(notes, /Staff or VAs: 2/);
  assert.match(notes, /Tracking money and bank alerts, Getting updates and reports from staff/);
  assert.match(notes, /\$6,000 a year/);
  assert.ok(notes.length < 1900, "fits the Notes field");
  assert.doesNotMatch(notes, /1\.5M|1,500,000/);
});

test("calculator: hours and payroll become a monthly and yearly cost", () => {
  const c = costOf({ hours: 5, rate: 10000, payroll: 300000, share: 0.25 });
  assert.equal(Math.round(c.chasing), Math.round(5 * 10000 * WEEKS_PER_MONTH));
  assert.equal(c.payroll, 75000);
  assert.equal(Math.round(c.yearly), Math.round((c.chasing + c.payroll) * 12));
});

test("calculator: empty or bad numbers count as zero", () => {
  assert.deepEqual(costOf({ hours: -3, rate: NaN, payroll: undefined, share: 2 }), { chasing: 0, payroll: 0, yearly: 0 });
});

test("geo: reads Vercel's country header and nothing else", () => {
  const out = {};
  const res = { setHeader: (k, v) => { out[k] = v; }, end: (b) => { out.body = b; } };
  geo({ headers: { "x-vercel-ip-country": "gb" } }, res);
  assert.deepEqual(JSON.parse(out.body), { country: "GB" });
  geo({ headers: {} }, res);
  assert.deepEqual(JSON.parse(out.body), { country: "" });
});

test("example figures carry a naira and a dollar version, and the copy stays escaped", () => {
  assert.equal(moneyHtml("Worth [₦50,000|$100] & more"), 'Worth <span class="money" data-ngn="₦50,000" data-usd="$100">₦50,000</span> &amp; more');
  assert.equal(moneyHtml("No figures here"), "No figures here");
});

test("kit amounts show in dollars at the kit's own rate", () => {
  const rate = kitRate({ price_now: "₦50,000", price_usd: "$50" });
  assert.equal(rate, 1000);
  assert.equal(dualMoney(15000, rate), '<span class="money" data-ngn="₦15,000" data-usd="$15">₦15,000</span>');
  assert.equal(dualMoney("₦5,000", rate), '<span class="money" data-ngn="₦5,000" data-usd="$5">₦5,000</span>');
  assert.equal(dualMoney(25000, kitRate({ price_now: "₦50,000", price_usd: "" })), "₦25,000", "no dollar price yet: naira only");
});

test("the value maths is worked out from the price and the example hour", () => {
  const html = valueLineHtml({ price_now: "₦50,000", price_usd: "$50", value_maths: { hour_ngn: 50000, hour_usd: 100, hours_back_per_week: 2 } });
  assert.match(html, /data-ngn="one hour" data-usd="half an hour"/);
  assert.match(html, /data-ngn="₦5,200,000" data-usd="\$10,400"/);
  assert.doesNotMatch(html, /—|!/);
});

test("WhatsApp numbers from any country pass", () => {
  for (const whatsapp of ["+234 801 234 5678", "08012345678", "+44 7700 900123", "+1 (713) 555-0142", "+971 50 123 4567"]) {
    assert.equal(validateApplication({ ...good, whatsapp }).ok, true, whatsapp);
  }
  assert.match(validateApplication({ ...good, whatsapp: "call me" }).errors.whatsapp, /country code/);
});

test("ads is one of the tasks and shows in the Notion note", () => {
  const { value } = validateApplication({ ...good, tasks: ["ads"] });
  assert.deepEqual(value.tasks, ["ads"]);
  assert.match(applicationNotes(value, { tag: "Ready" }), /Running ads and tracking the results/);
});

test("email event: links come from config and the cost line repeats their number", () => {
  const { value } = validateApplication({ ...good, name: "Ada Obi", cost: { currency: "NGN", monthly: 250000, yearly: 3000000 } });
  const p = applyEventPayload(value, { tag: "Ready", month: "December", nextMonth: "January" });
  assert.equal(p.firstName, "Ada");
  assert.equal(p.tag, "Ready");
  assert.match(p.costLine, /₦250,000 a month/);
  assert.match(p.costLine, /₦3,000,000 a year/);
  assert.match(p.callUrl, /^https:\/\//);
  assert.match(p.kitUrl, /^https:\/\/.+\/team-starter-kit\/$/);
  assert.ok(Object.values(p).every((x) => typeof x === "string"), "Resend payload is all strings");
});

test("email event: no calculator gets its own sentence", () => {
  const { value } = validateApplication(good);
  assert.equal(applyEventPayload(value, { tag: "Starter Kit", month: "December", nextMonth: "January" }).costLine, "We will also put a rough number on what those hours cost you each month.");
});

test("email event: without RESEND_API_KEY nothing is sent", async () => {
  const saved = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  assert.deepEqual(await sendResendEvent("apply.submitted", "a@b.co", {}), { sent: false, reason: "no RESEND_API_KEY" });
  if (saved) process.env.RESEND_API_KEY = saved;
});

test("CRM, email marketing and Shopify are accepted as options", () => {
  const picked = ["CRM", "Email marketing", "Shopify"];
  assert.deepEqual(validateApplication({ ...good, tools: picked }).value.tools, picked);
});

test("step 1: only name, email and WhatsApp are checked", () => {
  const ok = validateContact({ name: " Ada Obi ", email: "Ada@Example.com", whatsapp: "+234 801 234 5678" });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, { name: "Ada Obi", email: "ada@example.com", whatsapp: "+234 801 234 5678" });
  const bad = validateContact({ name: "", email: "nope", whatsapp: "12" });
  assert.deepEqual(Object.keys(bad.errors).sort(), ["email", "name", "whatsapp"]);
});

test("step 1: the reminder email payload has config links and strings only", () => {
  const p = applyStartedPayload({ name: "Ada Obi", email: "ada@example.com", whatsapp: "+2348012345678" });
  assert.equal(p.firstName, "Ada");
  assert.match(p.applyUrl, /^https:\/\/.+\/apply\/#application$/);
  assert.match(p.kitUrl, /\/team-starter-kit\/$/);
  assert.ok(Object.values(p).every((x) => typeof x === "string"));
});

test("calculator: the hour rate is monthly income over 160, and bad input is zero", () => {
  assert.equal(hourlyRate(800000), 5000);
  assert.equal(hourlyRate("320000"), 2000);
  assert.equal(hourlyRate(0), 0);
  assert.equal(hourlyRate(-5), 0);
  assert.equal(hourlyRate("abc"), 0);
});

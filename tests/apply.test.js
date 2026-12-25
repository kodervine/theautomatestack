// /apply: validation, routing and the cost calculator maths.
import test from "node:test";
import assert from "node:assert/strict";
import { validateApplication, routeApplication, applicationNotes, applyEventPayload, validateContact, applyStartedPayload, validateDetails, detailsNotes, prepKey, prepareUrl, revenueOptions, minSetupLabel, minSetupHtml, REVENUES } from "../api/_apply.js";
import { sendResendEvent } from "../api/_resend.js";
import { costOf, WEEKS_PER_MONTH, hourlyRate } from "../public/assets/js/cost-math.js";
import geo from "../api/geo.js";
import { moneyHtml, kitRate, dualMoney, valueLineHtml } from "../scripts/lib/pages.js";

const good = {
  name: "Ada", email: "Ada@Example.com", whatsapp: "+234 801 234 5678", staff: "2", tasks: ["money", "reports"],
  today: "1", revenue: "1to3m", budget: "ready", watched_seconds: 312.7,
};

test("a complete application passes and is tidied", () => {
  const { ok, value } = validateApplication(good);
  assert.equal(ok, true);
  assert.equal(value.email, "ada@example.com");
  assert.equal(value.today, 1);
  assert.equal(value.watched, 313);
  assert.equal(value.revenue, "1to3m");
});

test("missing answers come back as field errors", () => {
  const { ok, errors } = validateApplication({ ...good, email: "nope", today: "9", revenue: "", budget: "" });
  assert.equal(ok, false);
  assert.deepEqual(Object.keys(errors).sort(), ["budget", "email", "revenue", "today"]);
});

test("an unknown revenue answer is refused, a known one is kept", () => {
  assert.ok(validateApplication({ ...good, revenue: "a lot" }).errors.revenue);
  assert.equal(validateApplication({ ...good, revenue: "10m" }).value.revenue, "10m");
});

test("routing: not willing to start at the minimum goes to the kit, even when the month is full", () => {
  assert.equal(routeApplication({ budget: "no" }, { spotsOpen: true }).route, "kit");
  assert.equal(routeApplication({ budget: "no" }, { spotsOpen: false }).route, "kit");
});

test("routing: someone who works alone can still book the call", () => {
  assert.equal(routeApplication({ budget: "ready", staff: "none" }, { spotsOpen: true }).route, "call");
});

test("unknown tasks are dropped, and the tasks and the 1 to 5 scale are not needed before booking", () => {
  assert.deepEqual(validateApplication({ ...good, tasks: ["money", "hack"] }).value.tasks, ["money"]);
  const { ok, value } = validateApplication({ ...good, tasks: [], today: undefined });
  assert.equal(ok, true);
  assert.deepEqual(value.tasks, []);
  assert.equal(value.today, 0);
  assert.match(applicationNotes(value, { tag: "Ready" }), /not answered yet/);
});

test("before-your-call answers: email, at least one task and a 1 to 5 pick are needed", () => {
  const ok = validateDetails({ email: "Ada@Example.com", tasks: ["money", "hack"], today: "3" });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value.tasks, ["money"]);
  assert.equal(ok.value.email, "ada@example.com");
  assert.deepEqual(Object.keys(validateDetails({ email: "x", tasks: [], today: "9" }).errors).sort(), ["email", "tasks", "today"]);
  assert.match(detailsNotes(ok.value), /Before-your-call answers/);
});

test("email events carry the before-your-call link from config", () => {
  const { value } = validateApplication(good);
  assert.match(applyEventPayload(value, { tag: "Ready", month: "December", nextMonth: "January" }).prepareUrl, /\/apply\/prepare\/$/);
  assert.match(applyStartedPayload(value).prepareUrl, /\/apply\/prepare\/$/);
  assert.equal(applyStartedPayload(value).priceLine, `Done-for-you setups start at ${minSetupLabel()}.`);
});

test("routing: willing to start and a spot gets the call, tagged Ready, whatever the revenue", () => {
  assert.deepEqual(routeApplication({ budget: "ready", revenue: "lt1m" }, { spotsOpen: true }), { route: "call", tag: "Ready" });
  assert.deepEqual(routeApplication({ budget: "ready", revenue: "10m" }, { spotsOpen: true }), { route: "call", tag: "Ready" });
});

test("routing: a full month goes to the waitlist", () => {
  assert.equal(routeApplication({ budget: "ready" }, { spotsOpen: false }).route, "waitlist");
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

test("revenue choices carry naira and a dollar equivalent, worked out from the site's own rate", () => {
  const opts = revenueOptions({ revenue_ranges: [{ id: "a", from: 0, to: 1000000 }, { id: "b", from: 1000000, to: 3000000 }, { id: "c", from: 10000000, to: null }] }, 1000);
  assert.deepEqual(opts.map((o) => o.label), [
    "Less than ₦1m a month (about $1,000)",
    "₦1m to ₦3m a month (about $1,000 to $3,000)",
    "₦10m and above a month (about $10,000 and above)",
  ]);
  assert.equal(minSetupLabel({ min_setup_ngn: 200000 }, 1000), "₦200,000 (about $200)");
});

test("with no dollar rate the labels stay in naira", () => {
  assert.equal(minSetupLabel({ min_setup_ngn: 200000 }, 0), "₦200,000");
  assert.equal(revenueOptions({ revenue_ranges: [{ id: "a", from: 0, to: 1000000 }] }, 0)[0].label, "Less than ₦1m a month");
});

test("the live config has every revenue choice and the notes show revenue and the minimum", () => {
  assert.deepEqual(Object.keys(REVENUES), ["lt1m", "1to3m", "3to10m", "10m"]);
  const { value } = validateApplication(good);
  const notes = applicationNotes(value, { tag: "Ready" });
  assert.match(notes, /Monthly revenue: ₦1m to ₦3m/);
  assert.match(notes, /Setup minimum \(₦200,000/);
  assert.doesNotMatch(notes, /Tools:|Timeline:/);
});

test("on the page the amounts switch between naira and dollars with the visitor's currency", () => {
  const [first] = revenueOptions({ revenue_ranges: [{ id: "a", from: 0, to: 1000000 }] }, 1000);
  assert.match(first.html, /<span class="money" data-ngn="₦1m" data-usd="\$1,000">₦1m<\/span>/);
  assert.equal(minSetupHtml({ min_setup_ngn: 200000 }, 1000), '<span class="money" data-ngn="₦200,000" data-usd="$200">₦200,000</span>');
  assert.equal(minSetupHtml({ min_setup_ngn: 200000 }, 0), "₦200,000");
});

test("the before-your-call link carries a code, not the email, and only when PREPARE_SECRET is set", () => {
  assert.equal(prepKey("ada@example.com", ""), "");
  const a = prepKey("Ada@Example.com", "s3cret");
  assert.match(a, /^[a-f0-9]{24}$/);
  assert.equal(a, prepKey("ada@example.com", "s3cret"), "same person, same code");
  assert.notEqual(a, prepKey("bo@example.com", "s3cret"));
  const saved = process.env.PREPARE_SECRET;
  process.env.PREPARE_SECRET = "s3cret";
  try {
    const url = prepareUrl("ada@example.com");
    assert.match(url, /\/apply\/prepare\/\?k=[a-f0-9]{24}$/);
    assert.ok(!url.includes("ada"), "the email is not in the link");
    assert.equal(validateDetails({ key: a, tasks: ["money"], today: "2" }).ok, true, "a code stands in for the email");
    assert.ok(validateDetails({ key: "nope", tasks: ["money"], today: "2" }).errors.email, "a bad code needs the email");
  } finally {
    if (saved === undefined) delete process.env.PREPARE_SECRET; else process.env.PREPARE_SECRET = saved;
  }
});

test("the /apply endpoints load and refuse an empty form", async () => {
  for (const f of ["apply-start", "apply", "apply-details"]) {
    const handler = (await import(`../api/${f}.js`)).default;
    let status = 0;
    let body = "";
    const res = { setHeader() {}, end(b) { body = String(b || ""); }, set statusCode(c) { status = c; }, get statusCode() { return status; } };
    await handler({ method: "POST", headers: {}, body: { name: "", email: "x" }, socket: {} }, res);
    assert.equal(status, 400, f);
    assert.match(body, /"ok":false/, f);
  }
});

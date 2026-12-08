// /book: validation and the Notion note.
import test from "node:test";
import assert from "node:assert/strict";
import { validateBooking, validateBookContact, routeBooking, bookingNotes, interestedIn, callUrl, kitPath } from "../api/_book.js";

const good = { name: "Ada", email: "Ada@Example.com", whatsapp: "+234 801 234 5678", role: "Event planner", tasks: ["quotes", "updates"], setup: "dfy", budget: "ready" };

test("a complete booking passes and is tidied", () => {
  const { ok, value } = validateBooking(good);
  assert.equal(ok, true);
  assert.equal(value.email, "ada@example.com");
});

test("missing answers come back as field errors", () => {
  const { ok, errors } = validateBooking({ ...good, email: "nope", whatsapp: "call me", role: " ", tasks: [], setup: "", budget: "" });
  assert.equal(ok, false);
  assert.deepEqual(Object.keys(errors).sort(), ["budget", "email", "role", "setup", "tasks", "whatsapp"]);
});

test("the Notion note carries the answers and maps the setup choice", () => {
  const { value } = validateBooking({ ...good, setup: "diy" });
  const notes = bookingNotes(value);
  assert.match(notes, /What they do: Event planner/);
  assert.match(notes, /Route: Starter Kit/);
  assert.match(notes, /Setup minimum \(₦[0-9,]+.*\): Can start now/);
  assert.match(notes, /WhatsApp: \+234 801 234 5678/);
  assert.match(notes, /Sending quotes, proposals and rate cards, Sending updates and reports to clients/);
  assert.equal(interestedIn(value), "Starter Kit");
});

test("tasks: unknown ones are dropped, 'something else' needs a typed answer", () => {
  assert.deepEqual(validateBooking({ ...good, tasks: ["quotes", "hack", "quotes"] }).value.tasks, ["quotes"]);
  assert.ok(validateBooking({ ...good, tasks: ["other"] }).errors.tasks);
  const { value } = validateBooking({ ...good, tasks: ["video", "other"], tasks_other: "Designing flyers" });
  assert.match(bookingNotes(value), /Editing videos, Something else \(Designing flyers\)/);
});

test("the calendar link comes from config", () => {
  assert.match(callUrl(), /^https:\/\//);
});

test("step 1 needs only name, email and WhatsApp", () => {
  assert.equal(validateBookContact({ name: "Ada", email: "ada@example.com", whatsapp: "+2348012345678" }).ok, true);
  assert.deepEqual(Object.keys(validateBookContact({ name: "", email: "x", whatsapp: "" }).errors).sort(), ["email", "name", "whatsapp"]);
});

test("routing: only 'can start now' and not templates gets the call", () => {
  assert.deepEqual(routeBooking({ setup: "dfy", budget: "ready" }), { route: "call", tag: "Ready" });
  assert.deepEqual(routeBooking({ setup: "exploring", budget: "ready" }), { route: "call", tag: "Ready" });
  assert.equal(routeBooking({ setup: "dfy", budget: "no" }).route, "kit");
  assert.equal(routeBooking({ setup: "diy", budget: "ready" }).route, "kit");
  assert.equal(kitPath(), "/starter-kit/");
});

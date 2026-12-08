// Vercel serverless function: POST /api/book
// Saves a /book form to the Notion "Leads" database, then sends the visitor to the calendar (call_url in config/apply.json)
// or, for templates or no budget yet, to the Starter Kit page.
import { upsertApplyLead, BOOK_STARTED_PREFIX } from "./_notion.js";
import { rateLimited, sendJson, readBody } from "./_quickclass.js";
import { validateBooking, routeBooking, bookingNotes, interestedIn, callUrl, kitPath } from "./_book.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST");
    return res.end("Method not allowed");
  }
  const body = readBody(req);
  // Hidden field only bots fill in. Act like it worked and save nothing.
  if (String(body.website || "").trim()) return sendJson(res, 200, { ok: true, route: "kit", next: kitPath() });

  const { ok, errors, value } = validateBooking(body);
  if (!ok) return sendJson(res, 400, { ok: false, errors });
  if (rateLimited(req, { bucket: "book", email: value.email, emailLimit: 5 })) return sendJson(res, 429, { ok: false, error: "Too many tries. Please wait a few minutes." });

  const { route, tag } = routeBooking(value);
  try {
    // Fills in the step 1 row when there is one, so nobody gets two rows.
    await upsertApplyLead({ name: value.name, email: value.email, source: "Book page", interestedIn: interestedIn(value), notes: bookingNotes(value, { tag }), startedPrefix: BOOK_STARTED_PREFIX });
  } catch (err) {
    // The visitor still gets the calendar. The error shows in Vercel's function logs.
    console.error("book save failed:", err.message);
  }
  return sendJson(res, 200, { ok: true, route, next: route === "call" ? callUrl() : kitPath() });
}

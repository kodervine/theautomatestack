// Vercel serverless function: POST /api/apply-details
// The before-your-call questions from /apply/prepare/: weekly tasks and where the business is today (1 to 5).
// They are added to the person's Notion Leads row, found by email.
import { appendLeadNotes, appendLeadNotesByKey } from "./_notion.js";
import { rateLimited, sendJson, readBody } from "./_quickclass.js";
import { validateDetails, detailsNotes } from "./_apply.js";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST");
    return res.end("Method not allowed");
  }
  const body = readBody(req);
  // Hidden field only bots fill in. Act like it worked and save nothing.
  if (String(body.website || "").trim()) return sendJson(res, 200, { ok: true });

  const { ok, errors, value } = validateDetails(body);
  if (!ok) return sendJson(res, 400, { ok: false, errors });
  if (rateLimited(req, { bucket: "apply-details", email: value.email, emailLimit: 5 })) return sendJson(res, 429, { ok: false, error: "Too many tries. Please wait a few minutes." });

  try {
    const text = detailsNotes(value);
    // The code in the emailed link finds the person's row. If it matches nothing, fall back to the email they type.
    const found = value.key ? await appendLeadNotesByKey({ key: value.key, text }) : "missing";
    if (found === "missing") {
      if (!EMAIL_RE.test(value.email)) return sendJson(res, 400, { ok: false, errors: { email: "Please add the email address you booked with." } });
      await appendLeadNotes({ name: value.name, email: value.email, text });
    }
  } catch (err) {
    // The visitor still sees the thank-you. The error shows in Vercel's function logs.
    console.error("apply-details save failed:", err.message);
  }
  return sendJson(res, 200, { ok: true });
}

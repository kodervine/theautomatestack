// Vercel serverless function: POST /api/book-start
// Step 1 of the /book form: name, email and WhatsApp. Saves a "started" row in the Notion Leads database,
// so someone who stops here is still on your list. Step 2 (/api/book) finds that row and fills it in.
import { upsertApplyLead, BOOK_STARTED_PREFIX } from "./_notion.js";
import { rateLimited, sendJson, readBody } from "./_quickclass.js";
import { validateBookContact } from "./_book.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST");
    return res.end("Method not allowed");
  }
  const body = readBody(req);
  // Hidden field only bots fill in. Act like it worked and save nothing.
  if (String(body.website || "").trim()) return sendJson(res, 200, { ok: true });

  const { ok, errors, value } = validateBookContact(body);
  if (!ok) return sendJson(res, 400, { ok: false, errors });
  if (rateLimited(req, { bucket: "book-start", email: value.email, emailLimit: 5 })) return sendJson(res, 429, { ok: false, error: "Too many tries. Please wait a few minutes." });

  try {
    await upsertApplyLead({
      name: value.name,
      email: value.email,
      source: "Book page",
      interestedIn: "Not sure",
      notes: `${BOOK_STARTED_PREFIX}. Step 1 only, the questions are not answered yet.\nWhatsApp: ${value.whatsapp}`,
      startedPrefix: BOOK_STARTED_PREFIX,
    });
  } catch (err) {
    // The visitor still moves on to step 2. The error shows in Vercel's function logs.
    console.error("book-start save failed:", err.message);
  }
  return sendJson(res, 200, { ok: true });
}

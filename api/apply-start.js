// Vercel serverless function: POST /api/apply-start
// Step 1 of the /apply form: name, email and WhatsApp. Saves a "started" row in the Notion Leads database and
// tells Resend, so someone who stops here still gets the reminder emails. The rest of the form goes to /api/apply.
import { upsertApplyLead, STARTED_PREFIX } from "./_notion.js";
import { rateLimited, sendJson, readBody } from "./_quickclass.js";
import { validateContact, applyStartedPayload, prepKey, PREP_KEY_LABEL } from "./_apply.js";
import { sendResendEvent } from "./_resend.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST");
    return res.end("Method not allowed");
  }
  const body = readBody(req);
  // Hidden field only bots fill in. Act like it worked and save nothing.
  if (String(body.website || "").trim()) return sendJson(res, 200, { ok: true });

  const { ok, errors, value } = validateContact(body);
  if (!ok) return sendJson(res, 400, { ok: false, errors });
  if (rateLimited(req, { bucket: "apply-start", email: value.email, emailLimit: 5 })) return sendJson(res, 429, { ok: false, error: "Too many tries. Please wait a few minutes." });

  try {
    await upsertApplyLead({
      name: value.name,
      email: value.email,
      source: "Apply page",
      interestedIn: "Done-for-you",
      notes: `${STARTED_PREFIX}. Step 1 only, the questions are not answered yet.
WhatsApp: ${value.whatsapp}${prepKey(value.email) ? `\n${PREP_KEY_LABEL}${prepKey(value.email)}` : ""}`,
    });
  } catch (err) {
    // The visitor still moves on to step 2. The error shows in Vercel's function logs.
    console.error("apply-start save failed:", err.message);
  }

  // Starts the "finish your application" reminders in Resend. A failure here never blocks the visitor.
  try {
    await sendResendEvent("apply.started", value.email, applyStartedPayload(value));
  } catch (err) {
    console.error("apply-start email event failed:", err.message);
  }

  return sendJson(res, 200, { ok: true });
}

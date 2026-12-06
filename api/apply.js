// Vercel serverless function: POST /api/apply
// Saves a done-for-you application to the Notion "Leads" database, then tells the page where to send the visitor.
// The Notion token comes from environment variables, see api/_notion.js. No price is stored or shown.
import { upsertApplyLead } from "./_notion.js";
import { rateLimited, sendJson, readBody } from "./_quickclass.js";
import { validateApplication, routeApplication, applicationNotes, applyEventPayload, applyCfg } from "./_apply.js";
import { sendResendEvent } from "./_resend.js";

// The current and next month in Lagos, e.g. "December" and "January".
function lagosMonth(offset, now = new Date()) {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit" }).format(now).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST");
    return res.end("Method not allowed");
  }
  const body = readBody(req);
  // Hidden field only bots fill in. Act like it worked and save nothing.
  if (String(body.website || "").trim()) return sendJson(res, 200, { ok: true, route: "kit", next: applyCfg.kit_path });

  const { ok, errors, value } = validateApplication(body);
  if (!ok) return sendJson(res, 400, { ok: false, errors });
  if (rateLimited(req, { bucket: "apply", email: value.email, emailLimit: 5 })) return sendJson(res, 429, { ok: false, error: "Too many tries. Please wait a few minutes." });

  const { route, tag } = routeApplication(value);
  try {
    await upsertApplyLead({
      name: value.name,
      email: value.email,
      source: "Apply page",
      interestedIn: "Done-for-you",
      notes: applicationNotes(value, { tag }),
    });
  } catch (err) {
    // The visitor still gets their next step. The error shows in Vercel's function logs.
    console.error("apply save failed:", err.message);
  }

  const month = lagosMonth(0);
  const nextMonth = lagosMonth(1);
  // Starts the follow-up emails in Resend. A failure here never blocks the visitor.
  try {
    await sendResendEvent("apply.submitted", value.email, applyEventPayload(value, { tag, month, nextMonth }));
  } catch (err) {
    console.error("apply email event failed:", err.message);
  }

  const next = route === "call" ? applyCfg.call_url || "" : route === "kit" ? applyCfg.kit_path : "";
  return sendJson(res, 200, { ok: true, route, next, month, nextMonth });
}

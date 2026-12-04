// Sends an event straight to Resend, which starts any automation listening for it.
// Called from the Vercel function, so it never goes through n8n or Cloudflare.
// RESEND_API_KEY lives in Vercel's environment variables. Without it, nothing is sent.
// Docs: POST https://api.resend.com/events/send with { event, email, payload }. Success is 202.

export async function sendResendEvent(event, email, payload, { timeoutMs = 4000 } = {}) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { sent: false, reason: "no RESEND_API_KEY" };
  const res = await fetch("https://api.resend.com/events/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "User-Agent": "theautomatestack-site",
    },
    body: JSON.stringify({ event, email, payload }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Resend event ${event} failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return { sent: true };
}

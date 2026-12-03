// Vercel serverless function: GET /api/geo
// Returns the visitor's country code from Vercel's own header, so pages can show naira or dollars.
// Nothing is stored. Without the header (local dev), the country is unknown and pages show naira.
export default function handler(req, res) {
  const country = String(req.headers["x-vercel-ip-country"] || "").toUpperCase().slice(0, 2);
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.end(JSON.stringify({ country: /^[A-Z]{2}$/.test(country) ? country : "" }));
}

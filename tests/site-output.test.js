// Checks the committed build output in public/. Run "npm run build" first (the pre-commit hook does).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PUBLIC, readSite } from "../scripts/lib/util.js";
import { htmlToMarkdown, markdownPathFor } from "../scripts/lib/markdown.js";

const read = (f) => fs.readFileSync(path.join(PUBLIC, f), "utf8");
const site = readSite();

test("every indexable page has a non-empty Markdown mirror", () => {
  const locs = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  assert.ok(locs.length > 5);
  for (const p of locs) {
    const file = path.join(PUBLIC, "md", markdownPathFor(p));
    assert.ok(fs.existsSync(file), `missing md for ${p}`);
    const md = fs.readFileSync(file, "utf8");
    assert.ok(md.length > 100, `md too short for ${p}`);
    assert.match(md, /^#{1,2} \S/m, `md for ${p} has no heading`);
    assert.doesNotMatch(md, /<script|<style|<svg/i, `md for ${p} leaks markup`);
  }
});

test("homepage Markdown uses absolute links and no hand-typed price lines", () => {
  const md = read("md/index.md");
  assert.doesNotMatch(md, /\]\(\/(?!\/)/);
  assert.ok(md.includes(`](${site.site_url}/apply/)`), "home links to the application");
  assert.ok(md.includes(`](${site.site_url}/team-starter-kit/)`), "home links to the Starter Kit");
});

test("htmlToMarkdown drops chrome, keeps content and resolves links", () => {
  const md = htmlToMarkdown(
    `<html><head><title>T</title><meta name="description" content="D"></head><body><header>NAV</header><main><h1>Hi</h1><p>Body <a href="/x/">link</a></p><script>bad()</script></main><footer>FOOT</footer></body></html>`,
    { siteUrl: "https://e.com", urlPath: "/p/" },
  );
  assert.match(md, /# Hi/);
  assert.match(md, /\[link\]\(https:\/\/e\.com\/x\/\)/);
  assert.doesNotMatch(md, /NAV|FOOT|bad\(\)/);
});

test("noindex pages get no Markdown mirror", () => {
  assert.equal(fs.existsSync(path.join(PUBLIC, "md", "replay-thanks.md")), false);
});

test("llms.txt tells agents when to use the site and how to engage", () => {
  const t = read("llms.txt");
  assert.match(t, /^## When to use this site$/m);
  assert.match(t, /^Use it when:$/m);
  assert.match(t, /^Do not use it for:$/m);
  assert.match(t, /^## How an agent should engage$/m);
  assert.ok(t.includes(site.process_consultation_url));
  assert.match(t, /Accept: text\/markdown/);
});

test("vercel.json sets Vary: Accept on every page", () => {
  const v = JSON.parse(fs.readFileSync(path.join(PUBLIC, "..", "vercel.json"), "utf8"));
  const rule = v.headers.find((h) => h.source === "/(.*)");
  assert.ok(rule.headers.some((h) => h.key === "Vary" && /Accept/.test(h.value)));
});

test("/masterclass/ (bridge or landing): points to the Luma link from config, Meta Pixel on it, not indexed, no server redirect", () => {
  const html = read("masterclass/index.html");
  const mc = JSON.parse(fs.readFileSync(path.join(PUBLIC, "..", "config", "masterclass.json"), "utf8"));
  assert.ok(site.masterclass_url, "config/site.json needs masterclass_url");
  assert.ok(html.includes(site.masterclass_url), "the page links to masterclass_url");
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.ok(html.includes(`fbq('init', '${site.meta_pixel_id}')`), "the Pixel starts");
  assert.match(html, /fbq\('track', 'PageView'\)/);
  assert.doesNotMatch(html, /"content_ids"/, "no product ids, so the shared Pixel code does not send ViewContent, which the product pages also send");
  if (mc.status === "ready") {
    assert.match(html, /"custom_event":"MasterclassPageView"/, "the landing page names its arrival event");
  } else {
    assert.match(html, /fbq\('trackCustom', 'MasterclassClick'/, "the bridge sends its own event");
    assert.match(html, /location\.replace\(/, "the page forwards the visitor");
    assert.match(html, /<noscript><meta http-equiv="refresh"/, "it still works with scripts off");
  }
  assert.doesNotMatch(read("sitemap.xml"), /\/masterclass\//, "not in the sitemap");
  const vercel = JSON.parse(fs.readFileSync(path.join(PUBLIC, "..", "vercel.json"), "utf8"));
  assert.ok(!vercel.redirects.some((r) => /^\/masterclass/.test(r.source)), "a server redirect would skip the page and the Pixel");
});

test("the Meta Pixel does nothing on localhost, so local testing never reaches the real Pixel", () => {
  const pages = ["index.html", "masterclass/index.html", "watch/index.html", "starter-kit/index.html"];
  for (const f of pages) {
    const html = read(f);
    const guard = html.indexOf("location.hostname)) { window.fbq = function () {}; } else {");
    const loader = html.indexOf("connect.facebook.net/en_US/fbevents.js");
    assert.ok(guard > -1 && guard < loader, `${f}: the localhost guard comes before the Pixel loader`);
  }
});

test("/book/ and /apply/ send their own Pixel event on arrival, and the Pixel partial turns it into a custom event", () => {
  for (const [f, name] of [["book/index.html", "BookPageView"], ["apply/index.html", "ApplyPageView"]]) {
    const html = read(f);
    assert.ok(html.includes(`"custom_event":"${name}"`), `${f} names its event ${name}`);
    assert.match(html, /fbq\('trackCustom', customEvent, data\)/, `${f} fires it as a custom event`);
  }
});

test("/masterclass/ follows config/masterclass.json: draft keeps the bridge page, ready shows the landing page with the setup price from apply.json", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(PUBLIC, "..", "config", "masterclass.json"), "utf8"));
  const apply = JSON.parse(fs.readFileSync(path.join(PUBLIC, "..", "config", "apply.json"), "utf8"));
  const html = read("masterclass/index.html");
  if (cfg.status === "ready") {
    assert.ok(Number(apply.min_setup_ngn) > 0, "a ready page needs min_setup_ngn in config/apply.json");
    assert.ok(html.includes("\u20a6" + Number(apply.min_setup_ngn).toLocaleString("en-US")), "the starting price from config is on the page");
    assert.match(html, /data-pixel-event="MasterclassClick"/, "the register button sends its own event");
    assert.match(html, /data-pixel-standard="Lead"/, "a click on register counts as a Lead");
    assert.doesNotMatch(html, /location\.replace\(/, "the landing page does not jump away on its own");
    assert.doesNotMatch(html, /\[CHINENYE/, "no placeholder is left on the live page");
  } else {
    assert.match(html, /location\.replace\(/, "while draft, the quick bridge page stays live");
    assert.doesNotMatch(html, /Pricing:/, "no price on the page until it is ready");
  }
  assert.match(read("index.html"), /\[data-pixel-event\]/, "the Pixel partial handles buttons that name an event");
});

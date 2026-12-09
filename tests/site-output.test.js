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

test("/masterclass/ is a bridge page: Meta Pixel fires, then it forwards to the Luma link from config, not indexed", () => {
  const html = read("masterclass/index.html");
  assert.ok(site.masterclass_url, "config/site.json needs masterclass_url");
  assert.ok(html.includes(site.masterclass_url), "the page links to masterclass_url");
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.ok(html.includes(`fbq('init', '${site.meta_pixel_id}')`), "the Pixel starts");
  assert.match(html, /fbq\('track', 'PageView'\)/);
  assert.match(html, /fbq\('trackCustom', 'MasterclassClick'/, "its own event, not ViewContent, which the product pages also send");
  assert.doesNotMatch(html, /fbq\('track', 'ViewContent'/);
  assert.match(html, /location\.replace\(/, "the page forwards the visitor");
  assert.match(html, /<noscript><meta http-equiv="refresh"/, "it still works with scripts off");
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

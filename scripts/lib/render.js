import { marked } from "marked";
import { esc, jsonForScript } from "./util.js";

marked.setOptions({ gfm: true, breaks: false });

/** Markdown to HTML. A post has one h1 (the title), so any # in the body becomes an h2. */
export function renderMarkdown(md) {
  let html = marked.parse(md);
  html = html.replace(/<h1(\s|>)/g, "<h2$1").replace(/<\/h1>/g, "</h2>");
  html = html.replace(/<img /g, '<img loading="lazy" decoding="async" ');
  html = html.replace(/<a href="(https?:\/\/[^"]+)"/g, '<a href="$1" rel="noopener"');
  return html;
}

/** The five CTA buttons. Every URL comes from config/site.json. */
export function ctaItems(site) {
  const ext = ' rel="noopener"';
  return [
    { label: "Follow on Instagram", url: site.instagram_url, class: " btn--ghost", attrs: ext },
    { label: "Follow on TikTok", url: site.tiktok_url, class: " btn--ghost", attrs: ext },
    { label: "Subscribe on YouTube", url: site.youtube_url, class: " btn--ghost", attrs: ext },
    { label: "Get the Starter Kit", url: site.starter_kit_url, class: "", attrs: ext },
    { label: "Get the free Checklist", url: "https://selar.com/t94191r128", class: " btn--ghost", attrs: ext },
    { label: "Visit the site", url: `${site.site_url}/`, class: " btn--ghost", attrs: "" },
  ];
}

export function socialLinks(site) {
  return [...new Set([site.instagram_url, site.tiktok_url, site.youtube_url, ...(site.same_as_extra || [])])].filter((u) => u && !/^TODO/i.test(u));
}

export function faqHtml(faqs) {
  if (!faqs.length) return "";
  const items = faqs.map((f) => `    <h3>${esc(f.question)}</h3>\n    <p>${esc(f.answer)}</p>`).join("\n");
  return `<section class="faqs" aria-labelledby="faq-heading">\n    <h2 id="faq-heading">Questions people ask</h2>\n${items}\n    </section>`;
}

export function articleJsonLd(post, site, canonical, image) {
  const sameAs = socialLinks(site);
  const logo = `${site.site_url}${site.logo_path}`;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${canonical}#article`,
    headline: post.title,
    description: post.summary,
    datePublished: post.date,
    dateModified: post.updated,
    inLanguage: "en",
    mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
    image: [image],
    keywords: post.tags.join(", "),
    author: { "@type": "Person", name: site.author_name, url: `${site.site_url}/`, sameAs },
    publisher: {
      "@type": "Organization",
      name: site.publisher_name,
      url: `${site.site_url}/`,
      logo: { "@type": "ImageObject", url: logo },
      sameAs,
    },
  };
}

export function faqJsonLd(post, canonical) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${canonical}#faq`,
    mainEntity: post.faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

export function jsonLdScripts(...objects) {
  return objects
    .filter(Boolean)
    .map((o) => `<script type="application/ld+json">\n${jsonForScript(o)}\n  </script>`)
    .join("\n  ");
}

// Header navigation: Start here, Done-for-you, a Products menu (Starter Kit and live setups), Blog. Built here so every generated page matches.
const MENUS = [
  { label: "Products", items: [
    { url: "/team-starter-kit/", label: "Starter Kit", note: "Your team sets up AI inside your own apps" },
  ] },
];

// Ready (live) Setups get added to the Products menu. Drafts never appear in the nav.
let setupNavItems = [];
export function setSetupNav(items) { setupNavItems = items; }

/** The header button: the application, or the waitlist when the month is full. Wording is in config/site.json. */
export function headerCta(site, applyCfg) {
  return applyCfg.spots_open === false ? site.header_apply_cta_waitlist : site.header_apply_cta;
}

export function navMarkup(activePath = "", hasBlog = true, ctaLabel = "Apply now") {
  const menus = MENUS.map((g) => (g.label === "Products" ? { ...g, items: [...g.items, ...setupNavItems] } : g));
  const on = (url) => (activePath.startsWith(url) ? ' aria-current="page"' : "");
  const groupOn = (g) => (g.items.some((i) => activePath.startsWith(i.url)) ? " is-current" : "");
  const desktop = [
    `<a href="/freebies/"${on("/freebies/")}>Start here</a>`,
    `<a href="/services/"${on("/services/")}>Done-for-you</a>`,
    ...menus.map((g) => `<div class="menu${groupOn(g)}">
        <button type="button" class="menu-btn" aria-haspopup="true">${g.label}</button>
        <ul class="menu-panel">
${g.items.map((i) => `          <li><a href="${i.url}"${on(i.url)}><strong>${i.label}</strong><span>${i.note}</span></a></li>`).join("\n")}
        </ul>
      </div>`),
    hasBlog ? `<a href="/blog/"${on("/blog/")}>Blog</a>` : "",
  ].filter(Boolean).join("\n      ");
  const mobile = [
    `<a href="/freebies/">Start here</a>`,
    `<a href="/services/">Done-for-you</a>`,
    ...menus.flatMap((g) => g.items.map((i) => `<a href="${i.url}">${i.label}</a>`)),
    hasBlog ? `<a href="/blog/">Blog</a>` : "",
    `<a href="/apply/" class="btn">${ctaLabel}</a>`,
  ].filter(Boolean).join("\n        ");
  return { desktop, mobile };
}

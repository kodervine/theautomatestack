// A swipeable row of cards with a named tab for each one and Back / Next buttons. No libraries, no autoplay.
// Without this script the cards still scroll sideways, so nothing is ever hidden from the reader.
document.querySelectorAll("[data-carousel]").forEach((root) => {
  const track = root.querySelector(".carousel-track");
  const slides = Array.from(track.children);
  const smooth = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
  const step = () => slides[1].offsetLeft - slides[0].offsetLeft;
  const current = () => Math.round(track.scrollLeft / step());
  const go = (i) => track.scrollTo({ left: Math.max(0, Math.min(i, slides.length - 1)) * step(), behavior: smooth() });
  const button = (label, cls, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  };
  const row = (cls, ...items) => {
    const d = document.createElement("div");
    d.className = cls;
    d.append(...items);
    return d;
  };

  const tabs = slides.map((s, i) => button(s.dataset.label, "carousel-tab", () => go(i)));
  const back = button("Back", "carousel-arrow", () => go(current() - 1));
  const next = button("Next", "carousel-arrow", () => go(current() + 1));
  const count = document.createElement("span");
  count.setAttribute("aria-live", "polite");
  track.before(row("carousel-tabs", ...tabs));
  track.after(row("carousel-nav", back, count, next));

  function mark() {
    const i = current();
    tabs.forEach((t, n) => t.setAttribute("aria-current", String(n === i)));
    back.disabled = i === 0;
    next.disabled = i === slides.length - 1;
    count.textContent = `${i + 1} of ${slides.length}`;
  }
  track.addEventListener("scroll", () => requestAnimationFrame(mark), { passive: true });
  mark();
});

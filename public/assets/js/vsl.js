// Sales videos: start muted on their own (browsers only allow autoplay without sound),
// with a "Tap for sound" button that turns the sound on and starts again from the top.
// People who ask for less motion get no autoplay, just the normal player.
(function () {
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.querySelectorAll("[data-vsl]").forEach(function (box) {
    var v = box.querySelector("video");
    var btn = box.querySelector(".vsl-sound");
    if (!v) return;
    var hide = function () { if (btn) btn.hidden = true; };
    if (calm) { hide(); return; }
    v.muted = true;
    v.setAttribute("muted", "");
    var p = v.play();
    if (p && p.catch) p.catch(hide); // autoplay refused (e.g. low-power mode): the normal player stays
    if (btn) btn.addEventListener("click", function () {
      v.muted = false;
      v.currentTime = 0;
      v.play();
      hide();
    });
    v.addEventListener("volumechange", function () { if (!v.muted) hide(); });
  });
})();

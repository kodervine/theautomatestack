// /apply/prepare/: the before-your-call questions. No libraries.
// The email is filled in from the /apply form (sessionStorage), so nothing personal is ever put in a link.
const form = document.getElementById("prepare-form");
const status = document.getElementById("prepare-status");
const done = document.getElementById("prepare-done");
const button = form.querySelector('button[type="submit"]');

// The emailed link carries a code (?k=) that finds the person without their email in the link. The code is not shown or kept.
const emailLabel = document.getElementById("prepare-email-label");
const key = new URLSearchParams(location.search).get("k") || "";
if (key) history.replaceState(null, "", location.pathname);
let email = "";
try { email = sessionStorage.getItem("apply_email") || ""; } catch { /* the visitor types it */ }
if (email) form.elements.email.value = email;
// With a code, or an email already known from the form, the email box stays out of the way. It comes back if the server cannot match the code.
if (key || email) { emailLabel.hidden = true; form.elements.email.required = false; }

const other = form.querySelector(".tasks-other");
form.querySelector('input[name="tasks"][value="other"]').addEventListener("change", (e) => { other.hidden = !e.target.checked; });

form.querySelectorAll("[data-select-all]").forEach((all) => {
  const group = all.dataset.selectAll;
  const boxes = () => Array.from(form.querySelectorAll(`input[name="${group}"]`)).filter((b) => !/^other$/i.test(b.value));
  all.addEventListener("change", () => { boxes().forEach((b) => { b.checked = all.checked; }); });
  form.addEventListener("change", (e) => { if (e.target.name === group) all.checked = boxes().every((b) => b.checked); });
});

function showErrors(errors) {
  form.querySelectorAll("[data-error]").forEach((el) => {
    const msg = errors[el.dataset.error] || "";
    el.textContent = msg;
    el.hidden = !msg;
  });
}
form.addEventListener("change", () => showErrors({}));

let busy = false;
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  busy = true;
  button.disabled = true;
  status.textContent = "Sending...";
  const fd = new FormData(form);
  const body = { key, email: fd.get("email"), tasks: fd.getAll("tasks"), tasks_other: fd.get("tasks_other"), today: fd.get("today"), website: fd.get("website") };
  try { body.name = sessionStorage.getItem("apply_name") || ""; } catch { /* optional */ }
  try {
    const res = await fetch(form.action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 400 && data.errors) {
      if (data.errors.email) { emailLabel.hidden = false; form.elements.email.required = true; }
      showErrors(data.errors);
      throw new Error("Please check the answers marked above.");
    }
    if (!res.ok || !data.ok) throw new Error(data.error || "Please try again.");
    status.textContent = "";
    form.hidden = true;
    if (body.name) { done.querySelector("[data-name]").textContent = body.name; done.querySelector("[data-name-wrap]").hidden = false; }
    done.hidden = false;
    done.focus();
  } catch (err) {
    status.textContent = `${err.message} What you typed is still here.`;
    busy = false;
    button.disabled = false;
  }
});

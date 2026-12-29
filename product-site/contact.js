/* The contact form. Checks fields here for quick feedback only; the server checks
   everything again and is the only check that counts (api/contact.js). Never writes
   anything a visitor typed into the page as HTML. */
(() => {
const $ = (id) => document.getElementById(id);
const form = $("contactForm"), send = $("cSend"), status = $("cStatus"), gh = $("cGh");
const name = $("cName"), email = $("cEmail"), topic = $("cTopic"), msg = $("cMsg"), trap = $("cSite"), count = $("cCount");
const opened = Date.now();
const EMAIL = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]{1,190}\.[A-Za-z]{2,24}$/;
const t = (key) => window.T(key);

function showCount() { count.textContent = t("contact.count").replace("{n}", msg.value.length); }
msg.addEventListener("input", showCount);
addEventListener("ownvoice:lang", showCount);
showCount();

function check() {
  const bad = [
    [name, $("cNameErr"), name.value.trim().length >= 1 && name.value.trim().length <= 100],
    [email, $("cEmailErr"), email.value.trim().length <= 254 && EMAIL.test(email.value.trim())],
    [msg, $("cMsgErr"), msg.value.trim().length >= 10 && msg.value.length <= 4000],
  ].filter(([field, err, ok]) => {
    field.setAttribute("aria-invalid", String(!ok));
    err.hidden = ok;
    return !ok;
  });
  if (bad.length) bad[0][0].focus();
  return bad.length === 0;
}

function say(key, tone) {
  status.dataset.i18n = key;
  status.textContent = t(key);
  status.dataset.tone = tone;
  gh.hidden = tone !== "down";
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (send.disabled) return;
  if (!check()) return say("contact.bad", "bad");
  send.disabled = true;
  send.dataset.i18n = "contact.sending";
  send.textContent = t("contact.sending");
  let key = "contact.down", tone = "down";
  try {
    const res = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      body: JSON.stringify({
        name: name.value.trim(), email: email.value.trim(), topic: topic.value,
        message: msg.value.trim(), website: trap.value, t: Date.now() - opened,
      }),
    });
    if (res.ok) { key = "contact.ok"; tone = "ok"; form.reset(); showCount(); }
    else if (res.status === 400) { key = "contact.bad"; tone = "bad"; }
    else if (res.status === 429) { key = "contact.slow"; tone = "bad"; }
  } catch (err) { /* offline or blocked: fall through to the GitHub fallback */ }
  say(key, tone);
  send.dataset.i18n = "contact.send";
  send.textContent = t("contact.send");
  // a short pause before another send, so a double click or a held Enter sends once
  setTimeout(() => { send.disabled = false; }, tone === "ok" ? 8000 : 1500);
});
})();

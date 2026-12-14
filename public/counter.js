const $ = (id) => document.getElementById(id);
let token = null;

function show(screen) {
  for (const id of ["login", "home", "create", "card"]) $(id).hidden = id !== screen;
}

function say(text) {
  $("message").textContent = text || "";
  $("message").hidden = !text;
}

// One place for every conversation with the server.
async function api(url, method = "GET", body) {
  try {
    const response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "x-staff-key": localStorage.getItem("staffKey") || "",
      },
      body: body && JSON.stringify(body),
    });
    if (response.status === 401) {
      localStorage.removeItem("staffKey");
      show("login");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      say(data.message || "Too many requests. Wait a minute.");
      return null;
    }
    say("");
    return data;
  } catch {
    say("Can't reach the server. Check the Wi-Fi.");
    return null;
  }
}

function showCard(card) {
  token = card.token;
  $("cardName").textContent = card.name;
  $("qr").src = card.qrCode;
  $("code").textContent = card.code;
  show("card");
}

// Runs the handler once, ignoring extra taps while it's still working.
function onSubmit(formId, handler) {
  $(formId).addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.target.querySelector("button");
    button.disabled = true;
    await handler();
    button.disabled = false;
  });
}

onSubmit("loginForm", async () => {
  localStorage.setItem("staffKey", $("passcode").value);
  if (await api("/api/staff/check")) {
    $("passcode").value = "";
    show("home");
  }
});

onSubmit("createForm", async () => {
  const card = await api("/api/cards", "POST", { name: $("name").value });
  if (!card) return;
  $("createForm").reset();
  $("emailForm").reset();
  showCard(card);
});

onSubmit("emailForm", async () => {
  const email = $("email").value.trim();
  if (!email || !confirm(`Is this right?\n\n${email}`)) return;
  const card = await api(`/api/cards/${token}/email`, "PATCH", { email });
  if (!card) return;
  showCard(card);
  say(card.alreadyHadCard ? "That email already has a card. Here it is." : "Email saved.");
});

$("newButton").addEventListener("click", () => { say(""); show("create"); });

for (const button of document.querySelectorAll(".back")) {
  button.addEventListener("click", () => { say(""); show("home"); });
}

// ---- Offline banner ----
async function checkConnection() {
  let ok = false;
  try {
    ok = (await fetch("/health", { cache: "no-store", signal: AbortSignal.timeout(8000) })).ok;
  } catch {}
  $("offline").hidden = ok;
  return ok;
}

setInterval(checkConnection, 15000);
window.addEventListener("online", checkConnection);
window.addEventListener("offline", checkConnection);

// Only reload once the server answers, or the phone would land on a browser error page.
$("reload").addEventListener("click", async () => {
  if (await checkConnection()) location.reload();
});

// ---- Idle logo screen ----
const IDLE_AFTER = 2 * 60 * 1000;
let idleTimer;

// Ask the phone not to switch its screen off (works on https and localhost).
async function stayAwake() {
  try { await navigator.wakeLock.request("screen"); } catch {}
}

function restartIdleTimer() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!localStorage.getItem("staffKey")) return;
    say("");
    $("createForm").reset();
    $("emailForm").reset();
    show("home"); // puts away the last customer's card
    $("idle").hidden = false;
  }, IDLE_AFTER);
}

for (const type of ["pointerdown", "keydown", "input"]) {
  document.addEventListener(type, restartIdleTimer);
}
$("idle").addEventListener("click", () => { $("idle").hidden = true; stayAwake(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) stayAwake(); });

show(localStorage.getItem("staffKey") ? "home" : "login");
checkConnection();
restartIdleTimer();
stayAwake();

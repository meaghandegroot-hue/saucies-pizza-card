const $ = (id) => document.getElementById(id);
let token = null;

function show(screen) {
  if (screen !== "scan") stopScanner();
  for (const id of ["login", "home", "create", "scan", "lookup", "stamp", "card"]) $(id).hidden = id !== screen;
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
  const saved = card.alreadyHadCard ? "That email already has a card. Here it is." : "Email saved.";
  say(card.emailSent ? `${saved} Link sent.` : `${saved} No link was emailed.`);
});

$("newButton").addEventListener("click", () => { say(""); show("create"); });

for (const button of document.querySelectorAll(".back")) {
  button.addEventListener("click", () => { say(""); show("home"); });
}

// ---- Find a card, then stamp or redeem ----
let scanner = null; // the camera, while it's on

function stopScanner() {
  if (!scanner) return;
  const old = scanner;
  scanner = null;
  old.started.then(() => old.camera.stop()).catch(() => {});
}

function startScanner() {
  say("");
  show("scan");
  const camera = new Html5Qrcode("reader");
  const current = { camera };
  scanner = current;
  current.started = camera.start(
    { facingMode: "environment" },
    { fps: 10, qrbox: 220 },
    async (text) => {
      if (scanner !== current) return; // ignore repeat reads of the same code
      stopScanner();
      let found = null;
      try { found = new URL(text).searchParams.get("t"); } catch {}
      if (!found) { show("home"); say("That isn't a Saucies card"); return; }
      const card = await api(`/api/counter/by-token/${encodeURIComponent(found)}`);
      if (card) showStamp(card, "walk-in"); else if (!$("scan").hidden) show("home");
    }
  );
  current.started.catch(() => {
    if (scanner !== current) return;
    scanner = null;
    show("home");
    say("Can't open the camera. Allow camera access, or enter the 6-digit code.");
  });
}

function showStamp(card, source) {
  token = card.token;
  $("stampName").textContent = card.name;
  const left = card.goal - card.pizzas;
  $("count").textContent = left > 0
    ? `${card.pizzas} of ${card.goal}. ${left} to go.`
    : "Free pizza earned!";
  $("addPizza").hidden = left <= 0;
  $("redeem").hidden = left > 0;
  if (source !== undefined) {
    for (const radio of document.getElementsByName("source")) radio.checked = radio.value === source;
  }
  show("stamp");
}

async function tap(action) {
  const source = document.querySelector('input[name="source"]:checked')?.value;
  if (!source) return say("Pick walk-in, phone or online");
  $("addPizza").disabled = $("redeem").disabled = true;
  const card = await api(`/api/cards/${token}/${action}`, "POST", { source });
  if (card) {
    showStamp(card);
    say(action === "stamp" ? "Pizza added." : "Free pizza redeemed. Card reset.");
  }
  // A short pause so a double tap doesn't count twice.
  setTimeout(() => { $("addPizza").disabled = $("redeem").disabled = false; }, 1000);
}

$("scanButton").addEventListener("click", startScanner);
$("codeButton").addEventListener("click", () => {
  say("");
  $("codeForm").reset();
  show("lookup");
  $("codeInput").focus();
});
onSubmit("codeForm", async () => {
  const card = await api(`/api/counter/by-code/${encodeURIComponent($("codeInput").value)}`);
  if (card) showStamp(card, null); // phone or online: staff must pick
});
$("addPizza").addEventListener("click", () => tap("stamp"));
$("redeem").addEventListener("click", () => {
  if (confirm(`Give ${$("stampName").textContent} a free pizza?`)) tap("redeem");
});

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

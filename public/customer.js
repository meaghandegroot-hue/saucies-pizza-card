const $ = (id) => document.getElementById(id);
const token = new URLSearchParams(location.search).get("t");
let timer;

function say(text) {
  $("message").textContent = text || "";
  $("message").hidden = !text;
}

// Ask for the latest count every 5 seconds while the page is on screen.
async function refresh() {
  clearTimeout(timer);
  try {
    const response = await fetch(`/api/public/cards/${encodeURIComponent(token)}`, { cache: "no-store" });
    if (response.status === 404) return say("We couldn't find that card. Ask at the counter.");
    if (!response.ok) throw new Error();
    const card = await response.json();

    $("name").textContent = card.name;
    $("qr").src = card.qrCode;
    $("code").textContent = card.code;
    $("fill").style.width = `${(card.pizzas / card.goal) * 100}%`;
    const left = card.goal - card.pizzas;
    $("count").textContent = left > 0
      ? `${left} ${left === 1 ? "pizza" : "pizzas"} to go until your free one`
      : "Your next pizza is free!";
    $("card").hidden = false;
    say("");
  } catch {
    say("Can't connect right now. Trying again...");
  }
  if (!document.hidden) timer = setTimeout(refresh, 5000);
}

document.addEventListener("visibilitychange", () => { if (!document.hidden && token) refresh(); });

if (token) refresh();
else say("Open the link from your email, or use Find my card.");

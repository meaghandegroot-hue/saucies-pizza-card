const form = document.getElementById("findForm");
const message = document.getElementById("message");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector("button");
  button.disabled = true;
  let text = "Can't connect right now. Try again shortly.";
  try {
    const response = await fetch("/api/public/find", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: document.getElementById("email").value }),
    });
    text = (await response.json()).message || text;
  } catch {}
  message.textContent = text;
  message.hidden = false;
  button.disabled = false;
});

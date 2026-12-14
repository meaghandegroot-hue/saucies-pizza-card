// Sends mail through Brevo's web API (Render's free plan blocks the usual mail ports).
const enabled = () => Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);

async function sendCardLink(to, name, link) {
  if (!enabled()) return false;
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { name: "Saucies", email: process.env.EMAIL_FROM },
        to: [{ email: to }],
        subject: "Your Saucies pizza card",
        textContent: `Hi ${name},\n\nHere is your pizza card. Buy 10 pizzas and the 11th is free:\n${link}\n`,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) console.error("Email failed:", response.status, await response.text());
    return response.ok;
  } catch (error) {
    console.error("Email failed:", error.message);
    return false;
  }
}

module.exports = { enabled, sendCardLink };

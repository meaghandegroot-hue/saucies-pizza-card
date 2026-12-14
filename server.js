require("dotenv").config();

const path = require("path");
const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const rateLimit = require("express-rate-limit");
const QRCode = require("qrcode");

const Card = require("./models/LoyaltyCard");
const email = require("./email");

const GOAL = 10; // buy this many, the next one is free
const SOURCES = ["walk-in", "phone", "online"];

const app = express();
app.set("trust proxy", 1); // Render sits in front of us; this reveals each visitor's real address

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => res.redirect("/counter.html"));

// The QR scanner library, served from our own app so no outside site is needed.
app.get("/vendor/qr-scanner.js", (req, res) => {
  res.sendFile(path.join(__dirname, "node_modules/html5-qrcode/html5-qrcode.min.js"));
});

// The counter phone asks this every 15 seconds: "are you there, and is the database?"
app.get("/health", (req, res) => {
  res.sendStatus(mongoose.connection.readyState === 1 ? 200 : 503);
});

// ---- Rate limits ----

// Only WRONG passcodes count against this limit, so a busy counter is never locked out by success.
const passcodeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode !== 401,
  message: { message: "Too many attempts. Wait a minute and try again." },
});

// Generous: a shop full of students on one Wi-Fi shares one address.
const customerLimiter = rateLimit({ windowMs: 60 * 1000, limit: 300 });

// Strict: this one sends email.
const findLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: { message: "Too many tries. Please wait a few minutes." },
});

function requireStaff(req, res, next) {
  const key = req.header("x-staff-key");
  if (!process.env.STAFF_KEY || key !== process.env.STAFF_KEY) {
    return res.status(401).json({ message: "Wrong passcode" });
  }
  next();
}

const staffOnly = [passcodeLimiter, requireStaff];

// ---- Helpers ----

// Render fills in RENDER_EXTERNAL_URL by itself; BASE_URL overrides it.
function cardLink(card) {
  const base = process.env.BASE_URL || process.env.RENDER_EXTERNAL_URL || "";
  return `${base.replace(/\/$/, "")}/customer.html?t=${card.token}`;
}

// What a screen needs to show a card. The email address is deliberately left out.
async function cardForScreen(card) {
  return {
    token: card.token,
    name: card.name,
    code: card.code,
    pizzas: card.pizzas,
    goal: GOAL,
    qrCode: await QRCode.toDataURL(cardLink(card), { width: 300 }),
  };
}

const notFound = (res) => res.status(404).json({ message: "No card found" });

// ---- Counter (staff only) ----

app.get("/api/staff/check", staffOnly, (req, res) => res.json({ ok: true }));

app.post("/api/cards", staffOnly, async (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name || name.length > 100) {
    return res.status(400).json({ message: "Enter the customer's name" });
  }

  // Pick 6 random digits; if another card already has them, pick again.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const card = await Card.create({
        name,
        code: String(crypto.randomInt(0, 1000000)).padStart(6, "0"),
        token: crypto.randomBytes(16).toString("hex"),
      });
      return res.status(201).json(await cardForScreen(card));
    } catch (error) {
      if (error.code !== 11000) throw error; // 11000 = MongoDB's "that already exists"
    }
  }
  res.status(500).json({ message: "Couldn't make a code. Try again." });
});

app.patch("/api/cards/:token/email", staffOnly, async (req, res) => {
  const address = String(req.body?.email || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(address)) {
    return res.status(400).json({ message: "That doesn't look like an email address" });
  }

  let card = await Card.findOne({ token: req.params.token });
  if (!card) return notFound(res);

  const existing = await Card.findOne({ email: address });
  const alreadyHadCard = Boolean(existing && existing.token !== card.token);

  if (alreadyHadCard) {
    // Returning customer: show their old card and throw away the blank one just made.
    if (!card.email && card.pizzas === 0 && card.history.length === 0) await card.deleteOne();
    card = existing;
  } else {
    card.email = address;
    await card.save();
  }

  const emailSent = await email.sendCardLink(address, card.name, cardLink(card));
  res.json({ ...(await cardForScreen(card)), alreadyHadCard, emailSent });
});

app.get("/api/counter/by-code/:code", staffOnly, async (req, res) => {
  const card = await Card.findOne({ code: String(req.params.code) });
  if (!card) return notFound(res);
  res.json(await cardForScreen(card));
});

app.get("/api/counter/by-token/:token", staffOnly, async (req, res) => {
  const card = await Card.findOne({ token: String(req.params.token) });
  if (!card) return notFound(res);
  res.json(await cardForScreen(card));
});

// Stamping and redeeming each check AND change the card in one database step,
// so two quick taps can't both slip through.
async function changeCard(req, res, { type, condition, change, refusal }) {
  const source = req.body?.source;
  if (!SOURCES.includes(source)) {
    return res.status(400).json({ message: "Pick walk-in, phone or online" });
  }

  const token = String(req.params.token);
  const card = await Card.findOneAndUpdate(
    { token, pizzas: condition },
    { ...change, $push: { history: { type, source, at: new Date() } } },
    { returnDocument: "after" }
  );

  if (!card) {
    if (!(await Card.findOne({ token }))) return notFound(res);
    return res.status(409).json({ message: refusal });
  }
  res.json(await cardForScreen(card));
}

app.post("/api/cards/:token/stamp", staffOnly, (req, res) => changeCard(req, res, {
  type: "stamp",
  condition: { $lt: GOAL },
  change: { $inc: { pizzas: 1 } },
  refusal: "Free pizza is ready. Redeem it first.",
}));

app.post("/api/cards/:token/redeem", staffOnly, (req, res) => changeCard(req, res, {
  type: "redeem",
  condition: { $gte: GOAL },
  change: { $set: { pizzas: 0 } },
  refusal: "No free pizza on this card yet",
}));

// ---- Customers (no passcode; the long token is the key) ----

app.get("/api/public/cards/:token", customerLimiter, async (req, res) => {
  const card = await Card.findOne({ token: String(req.params.token) });
  if (!card) return notFound(res);
  res.json(await cardForScreen(card));
});

// Same answer whether or not the address exists, so nobody can fish for customers.
app.post("/api/public/find", findLimiter, async (req, res) => {
  if (!email.enabled()) {
    return res.status(503).json({ message: "Email isn't set up yet. Ask at the counter." });
  }
  const address = String(req.body?.email || "").trim().toLowerCase();
  const card = address && (await Card.findOne({ email: address }));
  if (card) email.sendCardLink(address, card.name, cardLink(card));
  res.json({ message: "If that email has a card, the link is on its way." });
});

// Express 5 sends any crash inside the routes above to here.
app.use((error, req, res, next) => {
  console.error(error);
  res.status(error.status || 500).json({ message: "Something went wrong" });
});

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB connected"))
  .catch(err => console.log(err));

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => console.log(`Server running on http://localhost:${PORT}`));

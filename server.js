require("dotenv").config();

const path = require("path");
const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const rateLimit = require("express-rate-limit");
const QRCode = require("qrcode");

const Card = require("./models/LoyaltyCard");

const app = express();
app.set("trust proxy", 1); // Render sits in front of us; this reveals each visitor's real address

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => res.redirect("/counter.html"));

// The counter phone asks this every 15 seconds: "are you there, and is the database?"
app.get("/health", (req, res) => {
  res.sendStatus(mongoose.connection.readyState === 1 ? 200 : 503);
});

app.use("/api/", rateLimit({ windowMs: 60 * 1000, limit: 60 }));

// Only WRONG passcodes count against this limit, so a busy counter is never locked out by success.
const passcodeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode !== 401,
  message: { message: "Too many attempts. Wait a minute and try again." },
});

function requireStaff(req, res, next) {
  const key = req.header("x-staff-key");
  if (!process.env.STAFF_KEY || key !== process.env.STAFF_KEY) {
    return res.status(401).json({ message: "Wrong passcode" });
  }
  next();
}

const staffOnly = [passcodeLimiter, requireStaff];

// What the counter screen needs to show a card.
async function cardForScreen(card) {
  const base = (process.env.BASE_URL || "").replace(/\/$/, "");
  return {
    token: card.token,
    name: card.name,
    code: card.code,
    qrCode: await QRCode.toDataURL(`${base}/customer.html?t=${card.token}`, { width: 300 }),
  };
}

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
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return res.status(400).json({ message: "That doesn't look like an email address" });
  }

  const card = await Card.findOne({ token: req.params.token });
  if (!card) return res.status(404).json({ message: "Card not found" });

  const existing = await Card.findOne({ email });
  if (existing && existing.token !== card.token) {
    // Returning customer: show their old card and throw away the blank one just made.
    if (!card.email && card.pizzas === 0) await card.deleteOne();
    return res.json({ ...(await cardForScreen(existing)), alreadyHadCard: true });
  }

  card.email = email;
  await card.save();
  res.json(await cardForScreen(card));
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

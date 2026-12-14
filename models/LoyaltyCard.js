const mongoose = require("mongoose");

// One line of history per tap: what happened, how the order came in, and when.
const eventSchema = new mongoose.Schema({
  type: { type: String, enum: ["stamp", "redeem"], required: true },
  source: { type: String, enum: ["walk-in", "phone", "online"], required: true },
  at: { type: Date, default: Date.now },
}, { _id: false });

const cardSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },

  // The 6 digits a customer can read out. Kept as text so 004217 keeps its zeros.
  code: { type: String, required: true, unique: true },

  // Long random secret that goes in the QR code and the email link.
  token: { type: String, required: true, unique: true },

  // Optional. "sparse" means cards without an email don't count as duplicates.
  email: { type: String, trim: true, lowercase: true, unique: true, sparse: true },

  pizzas: { type: Number, default: 0, min: 0, max: 10 },
  history: { type: [eventSchema], default: [] },
}, { timestamps: true });

module.exports = mongoose.model("LoyaltyCard", cardSchema);

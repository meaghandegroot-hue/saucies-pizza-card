const mongoose = require("mongoose");

const cardSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },

  // The 6 digits a customer can read out. Kept as text so 004217 keeps its zeros.
  code: { type: String, required: true, unique: true },

  // Long random secret that goes in the QR code and, later, the email link.
  token: { type: String, required: true, unique: true },

  // Optional. "sparse" means cards without an email don't count as duplicates.
  email: { type: String, trim: true, lowercase: true, unique: true, sparse: true },

  pizzas: { type: Number, default: 0, min: 0, max: 10 },
}, { timestamps: true });

module.exports = mongoose.model("LoyaltyCard", cardSchema);

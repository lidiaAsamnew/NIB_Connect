const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
require("dotenv").config();

const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const supplierRoutes = require("./routes/supplier.routes");
const productRoutes = require("./routes/products");

const app = express();
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

app.use(helmet());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use("/api", rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ success: false, message: "Too many requests. Please try again shortly.", errors: [] }),
}));

app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "NIB-Connect backend is running", timestamp: new Date().toISOString() });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/supplier", supplierRoutes);
app.use("/api/products", productRoutes);

app.use((req, res) => res.status(404).json({ success: false, message: "Resource not found.", errors: [] }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number(error.status || error.statusCode) || 500;
  const safeStatus = [400, 401, 403, 404].includes(status) ? status : 500;
  return res.status(safeStatus).json({
    success: false,
    message: safeStatus === 500 ? "Internal server error." : error.message,
    errors: Array.isArray(error.errors) ? error.errors : [],
  });
});

module.exports = app;

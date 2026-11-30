import express from "express";
import cors from "cors";
import escrowRoutes from "./routes/escrowRoutes.js";
import voucherRoutes from "./routes/voucherRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import workflowRoutes from "./routes/workflowRoutes.js";
import opsRoutes from "./routes/opsRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import devRoutes from "./routes/devRoutes.js";
import { prisma } from "./lib/prisma.js";

const app = express();

// Behind a hosting proxy (Render, Railway, Nginx...) set TRUST_PROXY=1 so req.ip is the
// real client IP. It is stored in every DeliveryHandshake audit record.
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

app.use(cors());
app.use(express.json({ limit: "10kb" }));

// Health check for deployment: also confirms the database is reachable.
app.get("/api/health", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ success: true, message: "OK", database: "up" });
  } catch {
    res.status(503).json({ success: false, message: "Database unreachable.", database: "down" });
  }
});

app.use("/api/escrow", escrowRoutes);
app.use("/api/vouchers", voucherRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/workflow", workflowRoutes);
app.use("/api/ops", opsRoutes);
app.use("/api/reports", reportRoutes);

// TEMPORARY: dev helpers for the tester page. Remove when Student 4's login is merged.
app.use("/api/dev", devRoutes);

// Unknown /api route
app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Error handler: any thrown error ends up here
app.use((err, req, res, next) => {
  // Broken JSON in the request body
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Request body is not valid JSON." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "Request body is too large." });
  }
  // Business-rule errors (AppError) carry their own status, e.g. 409
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  console.error(err);
  // Do not leak database/internal details to the client
  res.status(500).json({ success: false, message: "Internal server error." });
});

export default app;
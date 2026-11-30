import crypto from "crypto";

// Format: WB-YYYYMMDD-RANDOM, for example WB-20261014-8F3A21
export function generateWaybillCode() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const random = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `WB-${date}-${random}`;
}
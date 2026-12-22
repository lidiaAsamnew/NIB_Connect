const { z } = require("zod");

const supplierOrderQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(255).default(""),
  status: z.enum(["PLACED", "DISPATCHED_IN_TRANSIT", "DELIVERED_PENDING_HANDSHAKE", "VERIFIED_AND_CLEARED"]).optional(),
});

module.exports = { supplierOrderQuery };

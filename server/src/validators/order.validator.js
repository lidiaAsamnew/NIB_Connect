const { z } = require("zod");

const confirmDeliverySchema = z.object({
  otp: z.string().max(64),
}).strict();

module.exports = { confirmDeliverySchema };

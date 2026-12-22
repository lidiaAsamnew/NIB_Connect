const { z } = require("zod");

const text = z.string().trim().min(1, "This field is required.").max(191);
const numeric = z.preprocess(value => typeof value === "string" && value.trim() !== "" ? Number(value) : value, z.number().finite());
const money = numeric.refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001, "Use at most two decimal places.");
const profileSchema = z.object({
  companyName: text,
  tinNumber: text,
  discountRate: money.refine(value => value >= 0 && value <= 100, "Discount rate must be between 0 and 100."),
  bankAccountNumber: text,
  address: z.string().trim().optional().nullable(),
  contactPerson: z.string().trim().optional().nullable(),
});

const productSchema = z.object({
  name: text,
  description: z.string().trim().optional().nullable(),
  unitPrice: money.refine(value => value > 0 && value <= 9999999999.99, "Enter a positive price within the supported range."),
  stockQuantity: numeric.refine(value => Number.isInteger(value) && value >= 0 && value <= 2147483647, "Enter a non-negative whole number."),
  isActive: z.boolean().optional(),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(255).default(""),
});

function validationErrors(result) {
  return result.error.issues.map(issue => ({ field: issue.path.join("."), message: issue.message }));
}

module.exports = { profileSchema, productSchema, paginationSchema, validationErrors };

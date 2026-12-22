const express = require("express");
const prisma = require("../lib/prisma");
const { paginationSchema, validationErrors } = require("../validation/supplier.validation");

const router = express.Router();
router.get("/", async (req, res, next) => {
  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Validation failed", errors: validationErrors(parsed) });
  const { page, limit, search } = parsed.data;
  const where = {
    isActive: true,
    stockQuantity: { gt: 0 },
    supplier: { isVerified: true },
    ...(search ? { name: { contains: search } } : {}),
  };
  try {
    const [data, total] = await Promise.all([
      prisma.product.findMany({
        where, skip: (page - 1) * limit, take: limit, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        select: { id: true, name: true, description: true, unitPrice: true, stockQuantity: true, supplier: { select: { id: true, companyName: true } } },
      }),
      prisma.product.count({ where }),
    ]);
    return res.json({ success: true, data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (error) { return next(error); }
});

module.exports = router;

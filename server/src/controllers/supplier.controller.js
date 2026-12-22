const prisma = require("../lib/prisma");
const { supplierDashboard, supplierInventoryAlerts } = require("../services/supplierDashboardService");

async function getDashboard(req, res, next) {
  try {
    const profile = await prisma.supplierProfile.findUnique({ where: { userId: req.user.id }, select: { id: true } });
    if (!profile) return res.status(404).json({ success: false, message: "Supplier profile not found." });
    const data = await supplierDashboard(prisma, profile.id, req.query);
    return res.json({ success: true, data });
  } catch (error) { return next(error); }
}

async function getInventoryAlerts(req, res, next) {
  try {
    const profile = await prisma.supplierProfile.findUnique({ where: { userId: req.user.id }, select: { id: true } });
    if (!profile) return res.status(404).json({ success: false, message: "Supplier profile not found." });
    const data = await supplierInventoryAlerts(prisma, profile.id, req.query);
    return res.json({ success: true, data });
  } catch (error) { return next(error); }
}

const pending = (resource) => (req, res) => res.status(501).json({
  success: false,
  message: `${resource} is not implemented in the Week 1 supplier shell.`,
  errors: [],
});

module.exports = {
  getProfile: pending("Supplier profile"),
  createProfile: pending("Supplier profile creation"),
  updateProfile: pending("Supplier profile updates"),
  listProducts: pending("Supplier product catalogue"),
  createProduct: pending("Supplier product creation"),
  updateProduct: pending("Supplier product updates"),
  deleteProduct: pending("Supplier product deletion"),
  listOrders: pending("Supplier orders"),
  getOrder: pending("Supplier order details"),
  dispatchOrder: pending("Order dispatch"),
  markArrived: pending("Order arrival updates"),
  listSettlements: pending("Supplier settlements"),
  getDashboard,
  getInventoryAlerts,
};

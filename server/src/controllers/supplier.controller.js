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
  getDashboard: pending("Supplier dashboard data"),
};

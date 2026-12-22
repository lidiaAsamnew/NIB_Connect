const express = require("express");
const controller = require("../controllers/supplier.controller");
const requireSupplier = require("../middleware/supplierAuth");

const router = express.Router();
router.use(requireSupplier);
router.get("/profile", controller.getProfile);
router.post("/profile", controller.createProfile);
router.patch("/profile", controller.updateProfile);
router.get("/products", controller.listProducts);
router.post("/products", controller.createProduct);
router.patch("/products/:id", controller.updateProduct);
router.delete("/products/:id", controller.deleteProduct);
router.get("/orders", controller.listOrders);
router.get("/orders/:id", controller.getOrder);
router.post("/orders/:id/dispatch", controller.dispatchOrder);
router.post("/orders/:id/mark-arrived", controller.markArrived);
router.get("/settlements", controller.listSettlements);
router.get("/dashboard", controller.getDashboard);
router.get("/dashboard/inventory-alerts", controller.getInventoryAlerts);

module.exports = router;

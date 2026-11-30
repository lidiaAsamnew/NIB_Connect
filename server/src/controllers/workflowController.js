import { dispatchOrder, markOrderArrived } from "../services/orderWorkflowService.js";
import { AppError } from "../utils/errors.js";

// Wraps a workflow service function as an Express handler
function workflowHandler(action, successMessage) {
  return async (req, res, next) => {
    try {
      const supplierId = req.user.supplierProfile?.id;
      if (!supplierId) throw new AppError("Supplier profile not found.", 404);

      const data = await action(req.params.id, supplierId);
      res.json({ success: true, message: successMessage, data });
    } catch (err) {
      if (err instanceof AppError) {
        return res.status(err.status).json({ success: false, message: err.message });
      }
      next(err);
    }
  };
}

export const dispatchOrderHandler = workflowHandler(dispatchOrder, "Order dispatched.");
export const markArrivedHandler = workflowHandler(
  markOrderArrived,
  "Order marked as arrived. OTP sent to the beneficiary."
);
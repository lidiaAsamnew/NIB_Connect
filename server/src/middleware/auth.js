// ONE place to switch login systems.
//
// Today: the temporary dev login (x-user-id header) from ./devAuth.js.
// When Student 4's JWT login is merged, replace the `devAuthenticate` import
// below with her `authenticate` middleware. Nothing else in Student 3's code
// needs to change, because:
//   - every route imports `authenticate` and `requireRole` from THIS file, and
//   - `attachProfiles` fills in req.user.startupProfile / req.user.supplierProfile,
//     which her JWT middleware does not load.
import { prisma } from "../lib/prisma.js";
import { authenticate as devAuthenticate, requireRole } from "./devAuth.js";

// Loads the startup/supplier profile for the logged-in user if it is missing.
export async function attachProfiles(req, res, next) {
  try {
    if (!req.user) return next();

    if (req.user.role === "WOMEN_STARTUP_OWNER" && req.user.startupProfile === undefined) {
      req.user.startupProfile = await prisma.startupProfile.findUnique({
        where: { userId: req.user.id },
      });
    }
    if (req.user.role === "TIER1_SUPPLIER" && req.user.supplierProfile === undefined) {
      req.user.supplierProfile = await prisma.supplierProfile.findUnique({
        where: { userId: req.user.id },
      });
    }
    next();
  } catch (err) {
    next(err);
  }
}

// Express accepts an array of middleware wherever it accepts one function.
export const authenticate = [devAuthenticate, attachProfiles];

export { requireRole };

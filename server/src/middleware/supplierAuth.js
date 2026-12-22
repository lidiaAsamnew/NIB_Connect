const jwt = require("jsonwebtoken");

// Integration seam for the shared authentication layer: it accepts the same
// bearer token and JWT role claim used by the existing /api/users/me route.
function requireSupplier(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, message: "Authentication token is required.", errors: [] });
  }
  try {
    const payload = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    if (payload.role !== "TIER1_SUPPLIER") {
      return res.status(403).json({ success: false, message: "Access denied. This area is only for Tier-1 suppliers.", errors: [] });
    }
    req.user = { id: payload.userId, role: payload.role };
    return next();
  } catch {
    return res.status(401).json({ success: false, message: "Invalid or expired token.", errors: [] });
  }
}

module.exports = requireSupplier;

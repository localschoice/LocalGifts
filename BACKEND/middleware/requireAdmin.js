import jwt from "jsonwebtoken";
import { getAdminAccess } from "../services/admin.service.js";

// Locals Choice-only admin APIs. An account with scope 'lg' (the LG-only portal, migration 169) may not call these. The list was
// built from the admin app's own import graph: no page or component under /lg-admin calls any of them, so blocking them changes
// nothing for the LG portal. Before this, the scope was only enforced in the admin app's own layout - any LG-scoped token could
// still call every admin endpoint directly.
export const LC_ONLY_ADMIN_PREFIXES = [
  "/benefits",
  "/claims",
  "/cms",
  "/customers",
  "/deal-usages",
  "/deletion-requests",
  "/delivery-areas",
  "/featured-benefit",
  "/featured-deals",
  "/featured-location",
  "/initiative-tips",
  "/inquiries",
  "/member-relationships",
  "/passes",
  "/place-tips",
  "/scan-logs",
];

export function isAllowedForScope(scope, path) {
  if (scope !== "lg") return true;
  return !LC_ONLY_ADMIN_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

export const requireAdmin = async (req, res, next) => {
  let token = null;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split(" ")[1];
  }

  if (!token && req.cookies && req.cookies.admin_token) {
    token = req.cookies.admin_token;
  }

  if (!token) {
    return res.status(401).json({ error: "Unauthorised" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (decoded.role !== "admin") {
      return res.status(403).json({ error: "Forbidden" });
    }

    req.admin = decoded;
  } catch (err) {
    return res.status(401).json({ error: "Unauthorised" });
  }

  // A valid token is not enough: the account must still exist and not be disabled (migration 186), so switching an admin off also
  // revokes the tokens it already holds.
  let access;
  try {
    access = await getAdminAccess(req.admin.sub);
  } catch (err) {
    console.error("[requireAdmin] account status check failed:", err.message);
    return res.status(503).json({ error: "Service unavailable" });
  }
  if (!access.ok) {
    return res.status(401).json({ error: "Unauthorised" });
  }

  // The database scope wins over the token's, so narrowing an account applies to tokens it already holds.
  req.admin.scope = access.scope;
  // req.path is relative to the /api/admin mount (e.g. "/claims/123").
  if (!isAllowedForScope(access.scope, req.path)) {
    return res.status(403).json({ error: "Forbidden", code: "scope_forbidden" });
  }
  next();
};

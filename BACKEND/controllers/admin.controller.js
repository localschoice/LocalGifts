import { findAdminByEmail, verifyPassword, signAdminToken } from "../services/admin.service.js";
import { checkLogin, recordLoginFailure, recordLoginSuccess, sendLocked } from "../services/loginThrottle.service.js";

export async function login(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Missing email or password" });
    }

    // Brute-force brake (services/loginThrottle.service.js): checked before the password, so a locked account costs no bcrypt work.
    const lock = await checkLogin("admin", email, req.ip);
    if (lock.locked) {
      return sendLocked(res, lock.retryAfterSeconds, { error: "Too many attempts. Please try again later.", retry_after: lock.retryAfterSeconds });
    }

    const adminUser = await findAdminByEmail(email);
    // A deactivated account (disabled_at, migration 186) gets the same answer as an unknown one.
    if (!adminUser || adminUser.disabled_at) {
      await recordLoginFailure("admin", email, req.ip);
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const isMatch = await verifyPassword(password, adminUser.password_hash);
    if (!isMatch) {
      await recordLoginFailure("admin", email, req.ip);
      return res.status(401).json({ error: "Invalid credentials" });
    }
    await recordLoginSuccess("admin", email);

    const token = signAdminToken(adminUser);

    const isProd = process.env.NODE_ENV === 'production';
    res.cookie("admin_token", token, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
    });

    return res.status(200).json({ message: "Logged in", token });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ error: "Server error" });
  }
}

export function me(req, res) {
  return res.status(200).json({
    id: req.admin.sub,
    email: req.admin.email,
    role: req.admin.role,
    // Review-doc item 4 ("LG-Only Admin") — the real, DB-backed scope
    // (migration 169), already on the JWT (signAdminToken) — the
    // frontend's login redirect and /lg-admin layout guard both branch on
    // this. Falls back to 'all' for a token signed before this field
    // existed (an already-logged-in session mid-rollout), same safe
    // default the DB column itself uses.
    scope: req.admin.scope ?? 'all',
  });
}

export function logout(req, res) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie("admin_token", {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
  });
  return res.status(200).json({ message: "Logged out" });
}

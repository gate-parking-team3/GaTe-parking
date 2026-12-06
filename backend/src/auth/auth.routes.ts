import { Router } from "express";
import { EMAIL_PATTERN } from "../registration/registration.routes.js";
import { normalizeEmail, toPublicUser, type UserStore } from "../users/user.js";
import { requireAuth } from "./middleware.js";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password.js";
import { signToken } from "./token.js";

export function authRouter(users: UserStore, secret: string): Router {
  const router = Router();

  router.post("/login", async (req, res) => {
    const { email, password } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof email !== "string" || typeof password !== "string") {
      res.status(400).json({ error: "Email and password are required" });
      return;
    }
    const user = await users.findByEmail(email);
    const valid = await verifyPassword(
      password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user || !valid) {
      res.status(401).json({ error: "Wrong email or password" });
      return;
    }
    if (user.status !== "active") {
      res.status(403).json({
        error:
          user.status === "pending"
            ? "Account is waiting for approval"
            : "Account is disabled",
      });
      return;
    }
    res.json({ token: signToken(user.id, secret), user: toPublicUser(user) });
  });

  // Public self-registration. Always creates a pending user; an admin approves it.
  router.post("/register", async (req, res) => {
    const body = req.body;
    const fields =
      typeof body === "object" && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
    if (
      !fields ||
      Object.keys(fields).some(
        (key) => !["name", "email", "password"].includes(key),
      )
    ) {
      res.status(400).json({ error: "Send only name, email and password" });
      return;
    }
    const name = typeof fields.name === "string" ? fields.name.trim() : "";
    const email =
      typeof fields.email === "string" ? normalizeEmail(fields.email) : "";
    if (
      name.length < 2 ||
      name.length > 150 ||
      email.length > 254 ||
      !EMAIL_PATTERN.test(email)
    ) {
      res.status(400).json({ error: "Valid name and email are required" });
      return;
    }
    const password = fields.password;
    // bcrypt ignores everything after 72 bytes, so longer passwords are refused.
    if (
      typeof password !== "string" ||
      password.length < 8 ||
      Buffer.byteLength(password) > 72
    ) {
      res
        .status(400)
        .json({ error: "Password must be 8+ characters, max 72 bytes" });
      return;
    }
    if (await users.findByEmail(email)) {
      res.status(409).json({ error: "Email already registered" });
      return;
    }
    try {
      const user = await users.create({
        email,
        name,
        passwordHash: await hashPassword(password),
        role: "user",
        status: "pending",
      });
      res.status(201).json({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          status: user.status,
        },
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        res.status(409).json({ error: "Email already registered" });
        return;
      }
      throw error;
    }
  });

  router.get("/me", requireAuth(users, secret), (req, res) => {
    res.json({ user: toPublicUser(req.user!) });
  });

  return router;
}

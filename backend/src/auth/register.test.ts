import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { memoryUserStore } from "../users/memory-user-store.js";
import type { User } from "../users/user.js";
import { signToken } from "./token.js";

const SECRET = "test-secret";
const admin: User = {
  id: "a1",
  email: "hynek@gate.cz",
  name: "Hynek",
  passwordHash: "x",
  role: "admin",
  status: "active",
};
const valid = {
  name: "Eva Nova",
  email: " Eva@Gate.cz ",
  password: "secret123",
};

function setup(register = 10) {
  const users = memoryUserStore([admin]);
  const app = createApp({
    users,
    jwtSecret: SECRET,
    rateLimits: { login: 10, api: 300, register },
    auditLogs: {
      append: async (entry) => ({ ...entry, id: "1" }),
      list: async () => [],
    },
  });
  return { app, users };
}

describe("POST /api/auth/register", () => {
  it("creates a pending user and returns only public fields", async () => {
    const { app, users } = setup();
    const res = await request(app).post("/api/auth/register").send(valid);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      user: {
        id: expect.any(String),
        name: "Eva Nova",
        email: "eva@gate.cz",
        status: "pending",
      },
    });
    const stored = await users.findByEmail("eva@gate.cz");
    expect(stored).toMatchObject({ role: "user", status: "pending" });
    expect(stored?.passwordHash).not.toBe("secret123");
    expect(stored?.passwordHash).toMatch(/^\$2/);
  });

  it("rejects role, status and any unknown field", async () => {
    const { app } = setup();
    for (const extra of [{ role: "admin" }, { status: "active" }, { x: 1 }]) {
      const res = await request(app)
        .post("/api/auth/register")
        .send({ ...valid, ...extra });
      expect(res.status).toBe(400);
    }
    expect(
      (await request(app).post("/api/auth/register").send([valid])).status,
    ).toBe(400);
  });

  it("validates name, email and password", async () => {
    const { app } = setup();
    const bad = [
      { ...valid, name: "E" },
      { ...valid, name: "x".repeat(151) },
      { ...valid, email: "nope" },
      { ...valid, email: `${"a".repeat(250)}@b.cz` },
      { ...valid, password: "short" },
      { ...valid, password: "é".repeat(37) },
      { ...valid, password: 12345678 },
      { name: "Eva" },
    ];
    for (const body of bad) {
      const res = await request(app).post("/api/auth/register").send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it("answers 409 for a duplicate email", async () => {
    const { app } = setup();
    await request(app).post("/api/auth/register").send(valid);
    const again = await request(app)
      .post("/api/auth/register")
      .send({ ...valid, email: "EVA@gate.cz" });
    expect(again.status).toBe(409);
    expect(again.body.error).toEqual(expect.any(String));
  });

  it("keeps the pending user from signing in until an admin approves", async () => {
    const { app, users } = setup();
    await request(app).post("/api/auth/register").send(valid);
    const login = () =>
      request(app)
        .post("/api/auth/login")
        .send({ email: "eva@gate.cz", password: "secret123" });
    const blocked = await login();
    expect(blocked.status).toBe(403);
    expect(blocked.body).not.toHaveProperty("token");

    const eva = (await users.findByEmail("eva@gate.cz"))!;
    const approve = await request(app)
      .patch(`/api/admin/employees/${eva.id}`)
      .set("Authorization", `Bearer ${signToken("a1", SECRET)}`)
      .send({ status: "active" });
    expect(approve.status).toBe(200);
    expect((await login()).status).toBe(200);
  });

  it("is rate limited", async () => {
    const { app } = setup(2);
    await request(app).post("/api/auth/register").send(valid);
    await request(app).post("/api/auth/register").send(valid);
    const res = await request(app).post("/api/auth/register").send(valid);
    expect(res.status).toBe(429);
  });
});

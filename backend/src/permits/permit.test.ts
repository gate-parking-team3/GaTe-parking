import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { signToken } from "../auth/token.js";
import type { AuditLogRecord } from "../audit/audit.types.js";
import { memoryUserStore } from "../users/memory-user-store.js";
import type { User } from "../users/user.js";
import { memoryPermitStore } from "./memory-permit-store.js";
import { isEntitled } from "./permit.js";

const SECRET = "test-secret";
const NOW = new Date("2026-12-06T10:00:00Z");
const person = (id: string, role: User["role"]): User => ({
  id,
  email: `${id}@gate.cz`,
  name: id,
  passwordHash: "x",
  role,
  status: "active",
});
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString("base64")}`;
const body = { number: "ZTP-123", validUntil: "2027-01-31" };

let app: ReturnType<typeof createApp>;
let logs: AuditLogRecord[];
const as = (id: string) => `Bearer ${signToken(id, SECRET)}`;
const put = (data: unknown, who = "u1") =>
  request(app)
    .put("/api/me/permit")
    .set("Authorization", as(who))
    .send(data as object);

beforeEach(() => {
  logs = [];
  app = createApp({
    users: memoryUserStore([person("u1", "user"), person("a1", "admin")]),
    jwtSecret: SECRET,
    permits: memoryPermitStore(),
    now: () => NOW,
    auditLogs: {
      append: async (entry) => {
        const record = { ...entry, id: String(logs.length + 1) };
        logs.push(record);
        return record;
      },
      list: async () => logs,
    },
  });
});

describe("PUT/GET /api/me/permit", () => {
  it("needs sign-in", async () => {
    expect((await request(app).get("/api/me/permit")).status).toBe(401);
    expect((await request(app).put("/api/me/permit").send(body)).status).toBe(
      401,
    );
  });

  it("starts empty, then stores a pending permit without the file", async () => {
    const get = () =>
      request(app).get("/api/me/permit").set("Authorization", as("u1"));
    expect((await get()).body).toEqual({ permit: null });
    const res = await put({ ...body, fileName: "ztp.png", fileData: PNG });
    expect(res.status).toBe(200);
    expect(res.body.permit).toMatchObject({
      number: "ZTP-123",
      validUntil: "2027-01-31",
      fileName: "ztp.png",
      hasFile: true,
      status: "pending",
    });
    expect(JSON.stringify((await get()).body)).not.toContain("base64");
  });

  it("validates the input strictly", async () => {
    const bad: unknown[] = [
      { ...body, number: "" },
      { ...body, validUntil: "2026-12-06" },
      { ...body, validUntil: "2026-02-31" },
      { ...body, validUntil: "tomorrow" },
      { ...body, status: "approved" },
      { ...body, fileName: "x".repeat(121) },
      { ...body, fileData: "data:text/html;base64,PGI+" },
      { ...body, fileData: "data:image/png;base64,@@@@" },
      { ...body, fileData: `data:application/pdf;base64,${PNG.split(",")[1]}` },
      {
        ...body,
        fileData: `data:image/png;base64,${Buffer.concat([
          Buffer.from([0x89, 0x50, 0x4e, 0x47]),
          Buffer.alloc(1.5 * 1024 * 1024),
        ]).toString("base64")}`,
      },
    ];
    for (const data of bad) {
      expect((await put(data)).status, JSON.stringify(data).slice(0, 80)).toBe(
        400,
      );
    }
  });

  it("accepts a PDF and a body above the default 100 kB limit", async () => {
    const pdf = Buffer.concat([Buffer.from("%PDF-1.4"), Buffer.alloc(300_000)]);
    const res = await put({
      ...body,
      fileData: `data:application/pdf;base64,${pdf.toString("base64")}`,
    });
    expect(res.status).toBe(200);
  });

  it("resets an approved permit to pending on resubmit", async () => {
    await put(body);
    await request(app)
      .patch("/api/admin/permits/u1")
      .set("Authorization", as("a1"))
      .send({ status: "approved" });
    const res = await put({ ...body, number: "ZTP-999" });
    expect(res.body.permit.status).toBe("pending");
  });
});

describe("admin permits", () => {
  it("is admin only", async () => {
    for (const path of ["/api/admin/permits", "/api/admin/permits/u1/file"]) {
      expect(
        (await request(app).get(path).set("Authorization", as("u1"))).status,
      ).toBe(403);
    }
    expect(
      (
        await request(app)
          .patch("/api/admin/permits/u1")
          .set("Authorization", as("u1"))
          .send({ status: "approved" })
      ).status,
    ).toBe(403);
  });

  it("lists pending and approved permits without file data and audits reviews", async () => {
    await put({ ...body, fileData: PNG });
    const list = await request(app)
      .get("/api/admin/permits")
      .set("Authorization", as("a1"));
    expect(list.body.permits).toEqual([
      expect.objectContaining({
        userId: "u1",
        email: "u1@gate.cz",
        status: "pending",
        hasFile: true,
      }),
    ]);
    expect(JSON.stringify(list.body)).not.toContain("base64");

    const review = await request(app)
      .patch("/api/admin/permits/u1")
      .set("Authorization", as("a1"))
      .send({ status: "approved" });
    expect(review.status).toBe(200);
    expect(review.body.permit.status).toBe("approved");
    expect(logs).toEqual([
      expect.objectContaining({ userId: "a1", actionType: "permit.reviewed" }),
    ]);

    await request(app)
      .patch("/api/admin/permits/u1")
      .set("Authorization", as("a1"))
      .send({ status: "rejected" });
    const after = await request(app)
      .get("/api/admin/permits")
      .set("Authorization", as("a1"));
    expect(after.body.permits).toEqual([]);
  });

  it("rejects bad review requests", async () => {
    const patch = (id: string, data: unknown) =>
      request(app)
        .patch(`/api/admin/permits/${id}`)
        .set("Authorization", as("a1"))
        .send(data as object);
    await put(body);
    expect((await patch("u1", { status: "pending" })).status).toBe(400);
    expect((await patch("u1", { status: "approved", x: 1 })).status).toBe(400);
    expect((await patch("a1", { status: "approved" })).status).toBe(404);
    expect((await patch("nobody", { status: "approved" })).status).toBe(404);
  });

  it("serves the uploaded file to admins with safe headers", async () => {
    await put({ ...body, fileData: PNG });
    const res = await request(app)
      .get("/api/admin/permits/u1/file")
      .set("Authorization", as("a1"));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("image/png");
    expect(res.headers["content-disposition"]).toBe("attachment");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    await put(body, "a1");
    expect(
      (
        await request(app)
          .get("/api/admin/permits/a1/file")
          .set("Authorization", as("a1"))
      ).status,
    ).toBe(404);
  });
});

describe("isEntitled", () => {
  it("needs an approved permit that has not expired", () => {
    const at = new Date("2026-12-06T23:00:00Z");
    expect(isEntitled(null, at)).toBe(false);
    expect(
      isEntitled({ status: "pending", validUntil: "2027-01-01" }, at),
    ).toBe(false);
    expect(
      isEntitled({ status: "approved", validUntil: "2026-12-05" }, at),
    ).toBe(false);
    expect(
      isEntitled({ status: "approved", validUntil: "2026-12-06" }, at),
    ).toBe(true);
  });
});

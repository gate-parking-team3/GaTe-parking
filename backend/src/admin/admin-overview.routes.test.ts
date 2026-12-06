import express, { type RequestHandler } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { requireRole } from "../auth/middleware.js";
import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import type { ReservationRecord } from "../parks/reservation.types.js";
import { memoryReservationStore } from "../reservations/memory-reservation-store.js";
import { memoryPermitStore } from "../permits/memory-permit-store.js";
import type { PermitStore } from "../permits/permit.store.js";
import type { ReservationStore } from "../reservations/reservation.store.js";
import type { User } from "../users/user.js";
import { memoryUserStore } from "../users/memory-user-store.js";
import type { VehicleRepository } from "../vehicles/vehicle.repository.js";
import type { VehicleRecord } from "../vehicles/vehicle.types.js";
import {
  createAdminOverviewRouter,
  createAdminReservationsRouter,
} from "./admin-overview.routes.js";

const id = (n: number) => n.toString(16).padStart(24, "0");
const LOT = id(1);
const LOT2 = id(2);
const ANNA = id(10);
const ADMIN = id(12);
const SKODA = id(20);
const NOW = new Date("2026-11-10T08:00:00Z");

const user = (uid: string, name: string, status: User["status"]): User => ({
  id: uid,
  name,
  email: `${name.toLowerCase()}@example.com`,
  passwordHash: "hash",
  role: "user",
  status,
});

const spot = (
  n: number,
  lotId: string,
  type: ParkingSpotRecord["type"],
): ParkingSpotRecord => ({
  id: id(100 + n),
  spotNumber: `A${n}`,
  lotId,
  type,
  size: "standard",
  status: "free",
});
const S1 = spot(1, LOT, "standard");
const S2 = spot(2, LOT, "ev");
const S3 = spot(3, LOT, "ev");
const S4 = spot(4, LOT2, "standard");

const booking = (
  n: number,
  spotId: string,
  lotId: string,
  status: ReservationRecord["status"],
  startHour: number,
  endHour: number,
): ReservationRecord => ({
  id: id(300 + n),
  userId: ANNA,
  vehicleId: SKODA,
  spotId,
  lotId,
  status,
  startTime: new Date(Date.UTC(2026, 10, 10, startHour)),
  endTime: new Date(Date.UTC(2026, 10, 10, endHour)),
});

const vehicles: VehicleRepository = {
  async findById(vid) {
    const v: VehicleRecord = {
      id: SKODA,
      licensePlate: "1AB 2345",
      brand: "Skoda",
      model: "Octavia",
      engineType: "combustion",
      size: "standard",
      userId: ANNA,
    };
    return vid === SKODA ? v : null;
  },
  findByIds: () => Promise.reject(new Error("unused")),
  listByOwner: () => Promise.reject(new Error("unused")),
  create: () => Promise.reject(new Error("unused")),
  update: () => Promise.reject(new Error("unused")),
  deleteById: () => Promise.reject(new Error("unused")),
};

let store: ReservationStore;
let permits: PermitStore;

function appAs(userId?: string, role: User["role"] = "admin") {
  const signIn: RequestHandler = (req, _res, next) => {
    if (userId) Object.assign(req, { user: { id: userId, role } });
    next();
  };
  const users = memoryUserStore([
    user(ANNA, "Anna", "active"),
    user(id(13), "Pending", "pending"),
  ]);
  const deps = { store, vehicles, users, permits, now: () => NOW };
  const app = express();
  app.use(signIn);
  app.use((req, res, next) =>
    req.user || userId ? next() : void res.status(401).json({ error: "x" }),
  );
  app.use(
    "/api/admin/reservations",
    requireRole("admin"),
    createAdminReservationsRouter(deps),
  );
  app.use(
    "/api/admin/overview",
    requireRole("admin"),
    createAdminOverviewRouter(deps),
  );
  return app;
}

beforeEach(() => {
  permits = memoryPermitStore();
  store = memoryReservationStore({
    lots: [
      {
        id: LOT,
        name: "Main",
        address: "a",
        totalCapacity: 3,
        evCapacity: 2,
        disabledCapacity: 0,
      },
      {
        id: LOT2,
        name: "Second",
        address: "b",
        totalCapacity: 1,
        evCapacity: 0,
        disabledCapacity: 0,
      },
    ],
    spots: [S1, S2, S3, S4],
    reservations: [
      booking(1, S1.id, LOT, "reserved", 7, 9),
      booking(2, S2.id, LOT, "active", 5, 7),
      booking(3, S4.id, LOT2, "completed", 1, 2),
    ],
    sessions: [
      {
        id: id(400),
        spotId: S2.id,
        vehicleId: SKODA,
        reservationId: id(302),
        entryTime: new Date("2026-11-10T05:00:00Z"),
        exitTime: null,
      },
    ],
  });
});

describe("GET /api/admin/reservations", () => {
  it("lists all bookings with joined data, newest first", async () => {
    const res = await request(appAs(ADMIN)).get("/api/admin/reservations");
    expect(res.status).toBe(200);
    expect(res.body.map((r: { id: string }) => r.id)).toEqual([
      id(301),
      id(302),
      id(303),
    ]);
    expect(res.body[0]).toEqual({
      id: id(301),
      status: "reserved",
      startTime: "2026-11-10T07:00:00.000Z",
      endTime: "2026-11-10T09:00:00.000Z",
      userId: ANNA,
      vehicleId: SKODA,
      spotId: S1.id,
      lotId: LOT,
      user: { id: ANNA, name: "Anna", email: "anna@example.com" },
      vehicle: { licensePlate: "1AB 2345", brand: "Skoda", model: "Octavia" },
      spot: { spotNumber: "A1" },
      lot: { id: LOT, name: "Main" },
    });
  });

  it("filters by status and lot and pages", async () => {
    const byStatus = await request(appAs(ADMIN)).get(
      "/api/admin/reservations?status=active",
    );
    expect(byStatus.body).toHaveLength(1);
    const byLot = await request(appAs(ADMIN)).get(
      `/api/admin/reservations?lotId=${LOT2}`,
    );
    expect(byLot.body.map((r: { id: string }) => r.id)).toEqual([id(303)]);
    const page = await request(appAs(ADMIN)).get(
      "/api/admin/reservations?limit=1&skip=1",
    );
    expect(page.body.map((r: { id: string }) => r.id)).toEqual([id(302)]);
  });

  it("validates the query", async () => {
    for (const q of [
      "status=bogus",
      "lotId=x",
      "limit=101",
      "limit=0",
      "limit=a",
      "skip=-1",
    ]) {
      const res = await request(appAs(ADMIN)).get(
        `/api/admin/reservations?${q}`,
      );
      expect(res.status, q).toBe(400);
    }
  });

  it("is admin only", async () => {
    expect(
      (await request(appAs(ANNA, "user")).get("/api/admin/reservations"))
        .status,
    ).toBe(403);
    expect((await request(appAs()).get("/api/admin/reservations")).status).toBe(
      401,
    );
  });
});

describe("GET /api/admin/overview", () => {
  it("summarises lots, bookings and what needs attention", async () => {
    const res = await request(appAs(ADMIN)).get("/api/admin/overview");
    expect(res.status).toBe(200);
    expect(res.body.now).toBe(NOW.toISOString());
    expect(res.body.totals).toEqual({
      spots: 4,
      free: 2,
      reserved: 1,
      occupied: 1,
      evFree: 1,
    });
    expect(res.body.perLot).toEqual([
      {
        id: LOT,
        name: "Main",
        total: 3,
        free: 1,
        reserved: 1,
        occupied: 1,
        evFree: 1,
      },
      {
        id: LOT2,
        name: "Second",
        total: 1,
        free: 1,
        reserved: 0,
        occupied: 0,
        evFree: 0,
      },
    ]);
    expect(res.body.todayBookings).toBe(3);
    expect(res.body.parkedNow).toBe(1);
    expect(res.body.attention).toEqual([
      {
        type: "pending_account",
        message: "Pending (pending@example.com) is waiting for approval",
        refId: id(13),
      },
      {
        type: "overdue_parking",
        message: expect.stringContaining("Spot A2"),
        refId: id(302),
      },
    ]);
  });

  it("is admin only", async () => {
    expect(
      (await request(appAs(ANNA, "user")).get("/api/admin/overview")).status,
    ).toBe(403);
    expect((await request(appAs()).get("/api/admin/overview")).status).toBe(
      401,
    );
  });
});

describe("pending permits", () => {
  it("shows a submitted permit under attention", async () => {
    await permits.put(ANNA, { number: "P-1", validUntil: "2027-01-01" }, NOW);
    const res = await request(appAs(ADMIN)).get("/api/admin/overview");
    expect(res.body.attention).toContainEqual({
      type: "pending_permit",
      message: "Anna submitted permit P-1 for review",
      refId: ANNA,
    });
  });
});

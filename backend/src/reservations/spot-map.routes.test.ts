import express, { type RequestHandler } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import type { VehicleRepository } from "../vehicles/vehicle.repository.js";
import type { VehicleRecord } from "../vehicles/vehicle.types.js";
import { memoryReservationStore } from "./memory-reservation-store.js";
import { createLotRouter } from "./reservation.routes.js";
import { createSpotMapRouter } from "./spot-map.routes.js";
import { memoryPermitStore } from "../permits/memory-permit-store.js";
import type { PermitStore } from "../permits/permit.store.js";
import type { ReservationStore } from "./reservation.store.js";

const id = (n: number) => n.toString(16).padStart(24, "0");
const LOT = id(1);
const ANNA = id(10);
const PETR = id(11);
const SKODA = id(20);
const TESLA = id(21);
const PETR_CAR = id(22);
const NOW = new Date("2026-11-10T08:00:00Z");

const spot = (
  n: number,
  type: ParkingSpotRecord["type"],
  size: ParkingSpotRecord["size"],
): ParkingSpotRecord => ({
  id: id(100 + n),
  spotNumber: `A${n}`,
  lotId: LOT,
  type,
  size,
  status: "free",
});
const STANDARD = spot(1, "standard", "standard");
const SMALL = spot(2, "standard", "small");
const EV = spot(3, "ev", "standard");
const DISABLED = spot(4, "disabled", "large");

const car = (
  vid: string,
  userId: string,
  engineType: VehicleRecord["engineType"],
): VehicleRecord => ({
  id: vid,
  licensePlate: "PLATE",
  brand: "B",
  model: "M",
  engineType,
  size: "standard",
  userId,
});
const records = [
  car(SKODA, ANNA, "combustion"),
  car(TESLA, ANNA, "electric"),
  car(PETR_CAR, PETR, "combustion"),
];
const vehicles: VehicleRepository = {
  async findById(vid) {
    return records.find((v) => v.id === vid) ?? null;
  },
  findByIds: () => Promise.reject(new Error("unused")),
  listByOwner: () => Promise.reject(new Error("unused")),
  create: () => Promise.reject(new Error("unused")),
  update: () => Promise.reject(new Error("unused")),
  deleteById: () => Promise.reject(new Error("unused")),
};

const LOTS = [
  {
    id: LOT,
    name: "Main lot",
    address: "Main Street 1",
    totalCapacity: 4,
    evCapacity: 1,
    disabledCapacity: 1,
  },
];
const base = {
  startTime: "2026-11-10T09:00:00.000Z",
  endTime: "2026-11-10T11:00:00.000Z",
};

let store: ReservationStore;
let permits: PermitStore;

function appAs(userId?: string) {
  const signIn: RequestHandler = (req, _res, next) => {
    if (userId) Object.assign(req, { user: { id: userId, role: "user" } });
    next();
  };
  const deps = { store, vehicles, permits, now: () => NOW };
  const app = express();
  app.use(signIn);
  app.use("/api/lots", createSpotMapRouter(deps), createLotRouter(deps));
  return app;
}

beforeEach(() => {
  permits = memoryPermitStore();
  store = memoryReservationStore({
    lots: LOTS,
    spots: [STANDARD, SMALL, EV, DISABLED],
  });
});

describe("GET /api/lots/:lotId/spots", () => {
  it("lists every spot as free without a window or vehicle, disabled needing a permit", async () => {
    const res = await request(appAs(ANNA)).get(`/api/lots/${LOT}/spots`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({
        id: STANDARD.id,
        spotNumber: "A1",
        lotId: LOT,
        type: "standard",
        size: "standard",
        state: "free",
        available: true,
        reason: null,
      }),
      expect.objectContaining({ id: SMALL.id, available: true }),
      expect.objectContaining({ id: EV.id, available: true, reason: null }),
      expect.objectContaining({
        id: DISABLED.id,
        state: "free",
        available: false,
        reason: "permit_needed",
      }),
    ]);
  });

  it("explains why a spot does not suit the vehicle", async () => {
    const res = await request(appAs(ANNA))
      .get(`/api/lots/${LOT}/spots`)
      .query({
        ...{ start: base.startTime, end: base.endTime },
        vehicleId: SKODA,
      });
    const reasons = Object.fromEntries(
      res.body.map((s: { id: string; reason: string | null }) => [
        s.id,
        s.reason,
      ]),
    );
    expect(reasons).toEqual({
      [STANDARD.id]: null,
      [SMALL.id]: "too_small",
      [EV.id]: "ev_only",
      [DISABLED.id]: "permit_needed",
    });
  });

  it("lets an electric car use the EV spot", async () => {
    const res = await request(appAs(ANNA))
      .get(`/api/lots/${LOT}/spots`)
      .query({ vehicleId: TESLA });
    expect(res.body.find((s: { id: string }) => s.id === EV.id).available).toBe(
      true,
    );
  });

  it("marks spots taken in the window as reserved and occupied now", async () => {
    store = memoryReservationStore({
      lots: LOTS,
      spots: [STANDARD, SMALL, EV, DISABLED],
      reservations: [
        {
          id: id(300),
          userId: PETR,
          vehicleId: PETR_CAR,
          spotId: STANDARD.id,
          lotId: LOT,
          status: "reserved",
          startTime: new Date(base.startTime),
          endTime: new Date(base.endTime),
        },
      ],
      sessions: [
        {
          id: id(301),
          spotId: SMALL.id,
          vehicleId: PETR_CAR,
          reservationId: id(302),
          entryTime: new Date("2026-11-10T07:00:00Z"),
          exitTime: null,
        },
      ],
    });
    const window = await request(appAs(ANNA))
      .get(`/api/lots/${LOT}/spots`)
      .query({ start: base.startTime, end: base.endTime });
    const standard = window.body.find(
      (s: { id: string }) => s.id === STANDARD.id,
    );
    expect(standard).toMatchObject({
      state: "reserved",
      available: false,
      reason: "taken",
    });
    const small = window.body.find((s: { id: string }) => s.id === SMALL.id);
    expect(small).toMatchObject({ state: "occupied", reason: "taken" });
  });

  it("rejects bad input", async () => {
    const get = (q: Record<string, string>, lot = LOT) =>
      request(appAs(ANNA)).get(`/api/lots/${lot}/spots`).query(q);
    expect((await get({}, "nope")).status).toBe(400);
    expect((await get({ start: base.startTime })).status).toBe(400);
    expect(
      (await get({ start: base.endTime, end: base.startTime })).status,
    ).toBe(400);
    expect((await get({ vehicleId: "x" })).status).toBe(400);
    expect((await get({ vehicleId: PETR_CAR })).status).toBe(404);
    expect((await get({}, id(99))).status).toBe(404);
  });

  it("requires a signed-in user", async () => {
    const res = await request(appAs()).get(`/api/lots/${LOT}/spots`);
    expect(res.status).toBe(401);
  });
});

describe("evAvailable on the lot endpoints", () => {
  it("counts EV spots that are free now", async () => {
    const list = await request(appAs(ANNA)).get("/api/lots");
    expect(list.body[0].evAvailable).toBe(1);
    store = memoryReservationStore({
      lots: LOTS,
      spots: [STANDARD, EV],
      sessions: [
        {
          id: id(301),
          spotId: EV.id,
          vehicleId: TESLA,
          reservationId: id(302),
          entryTime: new Date("2026-11-10T07:00:00Z"),
          exitTime: null,
        },
      ],
    });
    const one = await request(appAs(ANNA)).get(`/api/lots/${LOT}`);
    expect(one.body.evAvailable).toBe(0);
    expect(one.body.evCapacity).toBe(1);
  });
});

describe("disabled spots and permits", () => {
  it("offers a disabled spot to a user with an approved permit", async () => {
    await permits.put(ANNA, { number: "P-1", validUntil: "2027-01-01" }, NOW);
    await permits.review(ANNA, "approved", NOW);
    const res = await request(appAs(ANNA)).get(`/api/lots/${LOT}/spots`);
    expect(
      res.body.find((s: { id: string }) => s.id === DISABLED.id),
    ).toMatchObject({ available: true, reason: null });
  });
});

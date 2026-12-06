import express, { type RequestHandler } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import type { ReservationRecord } from "../parks/reservation.types.js";
import type { User } from "../users/user.js";
import type { VehicleRepository } from "../vehicles/vehicle.repository.js";
import type { VehicleRecord } from "../vehicles/vehicle.types.js";
import { memoryPermitStore } from "../permits/memory-permit-store.js";
import type { PermitStore } from "../permits/permit.store.js";
import { memoryReservationStore } from "./memory-reservation-store.js";
import {
  createLotRouter,
  createReservationRouter,
} from "./reservation.routes.js";
import type {
  ParkingSessionRecord,
  ReservationStore,
} from "./reservation.store.js";

const id = (n: number) => n.toString(16).padStart(24, "0");
const LOT = id(1);
const ANNA = id(10);
const PETR = id(11);
const ADMIN = id(12);
const SKODA = id(20); // Anna, combustion, standard
const TESLA = id(21); // Anna, electric, standard
const PETR_CAR = id(22); // Petr, combustion, standard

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

const vehicle = (
  vid: string,
  userId: string,
  engineType: VehicleRecord["engineType"],
): VehicleRecord => ({
  id: vid,
  licensePlate: vid.slice(-7),
  brand: "Brand",
  model: "Model",
  engineType,
  size: "standard",
  userId,
});

const fakeVehicles = (records: VehicleRecord[]): VehicleRepository => ({
  async findById(vid) {
    return records.find((v) => v.id === vid) ?? null;
  },
  async findByIds(ids, userId) {
    const wanted = new Set(ids);
    return records.filter((v) => wanted.has(v.id) && v.userId === userId);
  },
  listByOwner: () => Promise.reject(new Error("unused")),
  create: () => Promise.reject(new Error("unused")),
  update: () => Promise.reject(new Error("unused")),
  deleteById: () => Promise.reject(new Error("unused")),
});

const NOW = new Date("2026-11-10T08:00:00Z");
const MORNING = {
  startTime: "2026-11-10T09:00:00.000Z",
  endTime: "2026-11-10T11:00:00.000Z",
};

let store: ReservationStore;
let clock: Date;
let permits: PermitStore;

function appAs(userId?: string, role: User["role"] = "user") {
  const signIn: RequestHandler = (req, _res, next) => {
    if (userId) Object.assign(req, { user: { id: userId, role } });
    next();
  };
  const deps = {
    store,
    vehicles: fakeVehicles([
      vehicle(SKODA, ANNA, "combustion"),
      vehicle(TESLA, ANNA, "electric"),
      vehicle(PETR_CAR, PETR, "combustion"),
    ]),
    now: () => clock,
    permits,
  };
  const app = express();
  app.use(express.json());
  app.use(signIn);
  app.use("/api/lots", createLotRouter(deps));
  app.use("/api/reservations", createReservationRouter(deps));
  return app;
}

const reserve = (
  userId: string,
  body: Record<string, unknown>,
): Promise<request.Response> =>
  request(appAs(userId)).post("/api/reservations").send(body);

const available = (
  userId: string,
  query: Record<string, string>,
): Promise<request.Response> =>
  request(appAs(userId))
    .get(`/api/lots/${LOT}/available-spots`)
    .query({ start: MORNING.startTime, end: MORNING.endTime, ...query });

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

beforeEach(() => {
  clock = NOW;
  permits = memoryPermitStore();
  store = memoryReservationStore({
    lots: LOTS,
    spots: [STANDARD, SMALL, EV, DISABLED],
  });
});

describe("GET /api/lots", () => {
  it("lists the parking lots", async () => {
    const res = await request(appAs(ANNA)).get("/api/lots");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({
        id: LOT,
        availability: {
          total: 4,
          available: 4,
          occupied: 0,
          reserved: 0,
        },
      }),
    ]);
  });

  it("counts reserved bookings and active parking sessions in the current availability", async () => {
    const booking: ReservationRecord = {
      id: id(300),
      userId: ANNA,
      vehicleId: SKODA,
      spotId: STANDARD.id,
      lotId: LOT,
      status: "reserved",
      startTime: new Date("2026-11-10T07:00:00Z"),
      endTime: new Date("2026-11-10T09:00:00Z"),
    };
    const session: ParkingSessionRecord = {
      id: id(301),
      spotId: EV.id,
      vehicleId: TESLA,
      reservationId: id(302),
      entryTime: new Date("2026-11-10T07:30:00Z"),
      exitTime: null,
    };
    store = memoryReservationStore({
      lots: LOTS,
      spots: [STANDARD, SMALL, EV, DISABLED],
      reservations: [booking],
      sessions: [session],
    });

    const res = await request(appAs(ANNA)).get("/api/lots");

    expect(res.status).toBe(200);
    expect(res.body[0].availability).toEqual({
      total: 4,
      available: 2,
      occupied: 1,
      reserved: 1,
    });
  });
});

describe("GET /api/lots/:lotId", () => {
  it("returns lot details and current spot statuses", async () => {
    store = memoryReservationStore({
      lots: LOTS,
      spots: [
        { ...STANDARD, status: "reserved" },
        { ...SMALL, status: "occupied" },
        EV,
        DISABLED,
      ],
    });

    const res = await request(appAs(ANNA)).get(`/api/lots/${LOT}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ...LOTS[0],
      evAvailable: 1,
      availability: {
        total: 4,
        available: 2,
        occupied: 1,
        reserved: 1,
      },
      spots: [
        { ...STANDARD, status: "reserved" },
        { ...SMALL, status: "occupied" },
        EV,
        DISABLED,
      ],
    });
  });

  it("reflects current bookings and open sessions in individual spot statuses", async () => {
    const booking: ReservationRecord = {
      id: id(300),
      userId: ANNA,
      vehicleId: SKODA,
      spotId: STANDARD.id,
      lotId: LOT,
      status: "reserved",
      startTime: new Date("2026-11-10T07:00:00Z"),
      endTime: new Date("2026-11-10T09:00:00Z"),
    };
    const session: ParkingSessionRecord = {
      id: id(301),
      spotId: EV.id,
      vehicleId: TESLA,
      reservationId: id(302),
      entryTime: new Date("2026-11-10T07:30:00Z"),
      exitTime: null,
    };
    store = memoryReservationStore({
      lots: LOTS,
      spots: [STANDARD, SMALL, EV, DISABLED],
      reservations: [booking],
      sessions: [session],
    });

    const res = await request(appAs(ANNA)).get(`/api/lots/${LOT}`);

    expect(res.status).toBe(200);
    expect(res.body.spots).toEqual([
      { ...STANDARD, status: "reserved" },
      SMALL,
      { ...EV, status: "occupied" },
      DISABLED,
    ]);
  });

  it("rejects a malformed lot id", async () => {
    const res = await request(appAs(ANNA)).get("/api/lots/not-an-id");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid parking lot id" });
  });

  it("returns a not-found response for an unknown lot", async () => {
    const res = await request(appAs(ANNA)).get(`/api/lots/${id(999)}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Parking lot not found" });
  });
});

describe("GET /api/lots/:lotId/available-spots", () => {
  const spotIds = (res: request.Response) =>
    (res.body.spots as { id: string }[]).map((s) => s.id);

  it("offers a combustion car only standard spots it fits into", async () => {
    const res = await available(ANNA, { vehicleId: SKODA });
    expect(res.status).toBe(200);
    expect(spotIds(res)).toEqual([STANDARD.id]);
  });

  it("offers an electric car EV and standard spots, and EV only with the filter", async () => {
    expect(spotIds(await available(ANNA, { vehicleId: TESLA }))).toEqual([
      STANDARD.id,
      EV.id,
    ]);
    expect(
      spotIds(await available(ANNA, { vehicleId: TESLA, evOnly: "true" })),
    ).toEqual([EV.id]);
  });

  it("hides spots booked in an overlapping window but not in a touching one", async () => {
    await reserve(PETR, {
      vehicleId: PETR_CAR,
      spotId: STANDARD.id,
      ...MORNING,
    });
    expect(spotIds(await available(ANNA, { vehicleId: TESLA }))).toEqual([
      EV.id,
    ]);
    const afterwards = await available(ANNA, {
      vehicleId: TESLA,
      start: MORNING.endTime,
      end: "2026-11-10T12:00:00.000Z",
    });
    expect(spotIds(afterwards)).toEqual([STANDARD.id, EV.id]);
  });

  it("rejects someone else's vehicle, an unknown lot and a bad window", async () => {
    expect((await available(PETR, { vehicleId: SKODA })).status).toBe(404);
    const unknownLot = await request(appAs(ANNA))
      .get(`/api/lots/${id(999)}/available-spots`)
      .query({
        vehicleId: SKODA,
        start: MORNING.startTime,
        end: MORNING.endTime,
      });
    expect(unknownLot.status).toBe(404);
    const backwards = await available(ANNA, {
      vehicleId: SKODA,
      start: MORNING.endTime,
      end: MORNING.startTime,
    });
    expect(backwards.status).toBe(400);
    expect(backwards.body).toEqual({ error: "End must be after start" });
    expect((await available(ANNA, { vehicleId: "nope" })).status).toBe(400);
  });

  it("lets an admin look up spots for another user's vehicle", async () => {
    const res = await request(appAs(PETR, "admin"))
      .get(`/api/lots/${LOT}/available-spots`)
      .query({
        vehicleId: SKODA,
        start: MORNING.startTime,
        end: MORNING.endTime,
      });
    expect(res.status).toBe(200);
    expect(spotIds(res)).toEqual([STANDARD.id]);
  });

  it("requires a signed-in user", async () => {
    const res = await request(appAs())
      .get(`/api/lots/${LOT}/available-spots`)
      .query({ vehicleId: SKODA, ...MORNING });
    expect(res.status).toBe(401);
  });
});

describe("POST /api/reservations", () => {
  it("creates a reserved reservation for the caller", async () => {
    const res = await reserve(ANNA, {
      vehicleId: SKODA,
      spotId: STANDARD.id,
      ...MORNING,
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      userId: ANNA,
      vehicleId: SKODA,
      spotId: STANDARD.id,
      lotId: LOT,
      status: "reserved",
      ...MORNING,
    });
  });

  it("refuses a second booking of the same spot in an overlapping window", async () => {
    await reserve(ANNA, { vehicleId: SKODA, spotId: STANDARD.id, ...MORNING });
    const sameSpot = await reserve(PETR, {
      vehicleId: PETR_CAR,
      spotId: STANDARD.id,
      startTime: "2026-11-10T10:00:00.000Z",
      endTime: "2026-11-10T12:00:00.000Z",
    });
    expect(sameSpot.status).toBe(409);
    expect(sameSpot.body).toEqual({
      error: "Spot A1 is already taken at this time. Pick another spot.",
    });
    // Back-to-back bookings are fine.
    const next = await reserve(PETR, {
      vehicleId: PETR_CAR,
      spotId: STANDARD.id,
      startTime: MORNING.endTime,
      endTime: "2026-11-10T12:00:00.000Z",
    });
    expect(next.status).toBe(201);
  });

  it("refuses the same vehicle on two spots at once", async () => {
    await reserve(ANNA, { vehicleId: TESLA, spotId: EV.id, ...MORNING });
    const res = await reserve(ANNA, {
      vehicleId: TESLA,
      spotId: STANDARD.id,
      ...MORNING,
    });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error:
        "Brand Model (0000015) already has a booking at this time. Pick another time or vehicle.",
    });
  });

  it("refuses an unsuitable spot", async () => {
    for (const spotId of [EV.id, DISABLED.id, SMALL.id]) {
      const res = await reserve(ANNA, { vehicleId: SKODA, spotId, ...MORNING });
      expect(res.status).toBe(422);
    }
  });

  it("refuses someone else's vehicle and unknown or malformed ids", async () => {
    expect(
      (
        await reserve(PETR, {
          vehicleId: SKODA,
          spotId: STANDARD.id,
          ...MORNING,
        })
      ).status,
    ).toBe(404);
    expect(
      (await reserve(ANNA, { vehicleId: SKODA, spotId: id(999), ...MORNING }))
        .status,
    ).toBe(404);
    expect(
      (await reserve(ANNA, { vehicleId: "x", spotId: STANDARD.id, ...MORNING }))
        .status,
    ).toBe(400);
  });

  it("refuses an invalid time window", async () => {
    const res = await reserve(ANNA, {
      vehicleId: SKODA,
      spotId: STANDARD.id,
      startTime: "2026-11-09T09:00:00.000Z",
      endTime: "2026-11-09T11:00:00.000Z",
    });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Start cannot be in the past" });
  });
});

describe("GET /api/reservations", () => {
  it("lists only the caller's reservations at /mine", async () => {
    await reserve(ANNA, { vehicleId: SKODA, spotId: STANDARD.id, ...MORNING });
    await reserve(PETR, {
      vehicleId: PETR_CAR,
      spotId: STANDARD.id,
      startTime: MORNING.endTime,
      endTime: "2026-11-10T12:00:00.000Z",
    });
    const res = await request(appAs(ANNA)).get("/api/reservations/mine");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].userId).toBe(ANNA);
  });

  it("shows one reservation to its owner and admins only", async () => {
    const created = await reserve(ANNA, {
      vehicleId: SKODA,
      spotId: STANDARD.id,
      ...MORNING,
    });
    const path = `/api/reservations/${created.body.id}`;
    expect((await request(appAs(ANNA)).get(path)).status).toBe(200);
    expect((await request(appAs(ADMIN, "admin")).get(path)).status).toBe(200);
    expect((await request(appAs(PETR)).get(path)).status).toBe(403);
    expect(
      (await request(appAs(ANNA)).get(`/api/reservations/${id(999)}`)).status,
    ).toBe(404);
    expect((await request(appAs(ANNA)).get("/api/reservations/x")).status).toBe(
      400,
    );
  });
});

describe("POST /api/reservations/:id/start and /end", () => {
  const DURING = new Date("2026-11-10T09:30:00Z");
  const LATER = new Date("2026-11-10T10:15:00Z");

  const book = async (
    userId = ANNA,
    vehicleId = SKODA,
    window = MORNING,
  ): Promise<string> => {
    const res = await reserve(userId, {
      vehicleId,
      spotId: STANDARD.id,
      ...window,
    });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const start = (rid: string, userId = ANNA, role: User["role"] = "user") =>
    request(appAs(userId, role)).post(`/api/reservations/${rid}/start`);
  const end = (rid: string, userId = ANNA, role: User["role"] = "user") =>
    request(appAs(userId, role)).post(`/api/reservations/${rid}/end`);

  it("starts parking: reservation active, session open, spot busy", async () => {
    const rid = await book();
    clock = DURING;
    const res = await start(rid);
    expect(res.status).toBe(200);
    expect(res.body.reservation).toMatchObject({
      id: rid,
      status: "active",
      ...MORNING,
    });
    expect(res.body.session).toEqual({
      id: expect.any(String),
      spotId: STANDARD.id,
      vehicleId: SKODA,
      reservationId: rid,
      entryTime: DURING.toISOString(),
      exitTime: null,
    });
    const mine = await request(appAs(ANNA)).get(`/api/reservations/${rid}`);
    expect(mine.body.status).toBe("active");
  });

  it("ends parking: reservation completed, exit time recorded, spot free again", async () => {
    const rid = await book();
    clock = DURING;
    await start(rid);
    clock = LATER;
    const res = await end(rid);
    expect(res.status).toBe(200);
    expect(res.body.reservation.status).toBe("completed");
    expect(res.body.session).toMatchObject({
      reservationId: rid,
      entryTime: DURING.toISOString(),
      exitTime: LATER.toISOString(),
    });
    // The rest of the booked window is free again.
    const spots = await available(PETR, {
      vehicleId: PETR_CAR,
      start: LATER.toISOString(),
      end: MORNING.endTime,
    });
    expect(spots.body.spots).toEqual([
      expect.objectContaining({ id: STANDARD.id }),
    ]);
  });

  it("keeps the spot blocked right now while the car stays past the end time", async () => {
    const rid = await book();
    clock = DURING;
    await start(rid);
    clock = new Date("2026-11-10T11:30:00Z");
    const spots = await available(PETR, {
      vehicleId: PETR_CAR,
      start: clock.toISOString(),
      end: "2026-11-10T12:00:00.000Z",
    });
    expect(spots.body.spots).toEqual([]);
    expect((await end(rid)).status).toBe(200);
  });

  it("does not block later bookings of the spot while the car is parked", async () => {
    const rid = await book();
    clock = DURING;
    await start(rid);
    const tomorrow = await reserve(PETR, {
      vehicleId: PETR_CAR,
      spotId: STANDARD.id,
      startTime: "2026-11-11T09:00:00.000Z",
      endTime: "2026-11-11T10:00:00.000Z",
    });
    expect(tomorrow.status).toBe(201);
  });

  it("recovers from a start or an end that stopped halfway", async () => {
    const reservation = (rid: string, status: "reserved" | "active") => ({
      id: rid,
      userId: ANNA,
      vehicleId: SKODA,
      spotId: STANDARD.id,
      lotId: LOT,
      status,
      startTime: new Date(MORNING.startTime),
      endTime: new Date(MORNING.endTime),
    });
    const session = (rid: string, exitTime: Date | null) => ({
      id: id(500),
      spotId: STANDARD.id,
      vehicleId: SKODA,
      reservationId: rid,
      entryTime: new Date("2026-11-10T09:10:00Z"),
      exitTime,
    });
    clock = DURING;

    // Session opened, status still reserved: start reuses the session.
    store = memoryReservationStore({
      lots: LOTS,
      spots: [STANDARD],
      reservations: [reservation(id(400), "reserved")],
      sessions: [session(id(400), null)],
    });
    const started = await start(id(400));
    expect(started.status).toBe(200);
    expect(started.body.session.id).toBe(id(500));
    expect(started.body.reservation.status).toBe("active");

    // Session closed, status still active: end completes the reservation.
    store = memoryReservationStore({
      lots: LOTS,
      spots: [STANDARD],
      reservations: [reservation(id(401), "active")],
      sessions: [session(id(401), DURING)],
    });
    const ended = await end(id(401));
    expect(ended.status).toBe(200);
    expect(ended.body.reservation.status).toBe("completed");
    expect(ended.body.session.exitTime).toBe(DURING.toISOString());
  });

  it("lets only the owner start or end, not other users or admins", async () => {
    const rid = await book();
    clock = DURING;
    expect((await start(rid, PETR)).status).toBe(403);
    expect((await start(rid, ADMIN, "admin")).status).toBe(403);
    await start(rid);
    expect((await end(rid, PETR)).status).toBe(403);
    expect((await end(rid, ADMIN, "admin")).status).toBe(403);
  });

  it("refuses the wrong status", async () => {
    const rid = await book();
    clock = DURING;
    const notStarted = await end(rid);
    expect(notStarted.status).toBe(409);
    expect(notStarted.body).toEqual({
      error: "Only an active reservation can be ended",
    });
    expect((await start(rid)).status).toBe(200);
    expect((await start(rid)).status).toBe(409);
    expect((await end(rid)).status).toBe(200);
    expect((await end(rid)).status).toBe(409);
    expect((await start(rid)).status).toBe(409);
  });

  it("starts only inside the reservation window", async () => {
    const rid = await book();
    clock = new Date("2026-11-10T08:59:59Z");
    const early = await start(rid);
    expect(early.status).toBe(422);
    expect(early.body).toEqual({
      error: "Parking can only start within the reservation window",
    });
    clock = new Date(MORNING.endTime);
    expect((await start(rid)).status).toBe(422);
    clock = new Date(MORNING.startTime);
    expect((await start(rid)).status).toBe(200);
  });

  it("refuses to start while the spot is still occupied by another session", async () => {
    const first = await book(PETR, PETR_CAR);
    const next = await book(ANNA, SKODA, {
      startTime: MORNING.endTime,
      endTime: "2026-11-10T12:00:00.000Z",
    });
    clock = DURING;
    await start(first, PETR);
    // Petr overstays, so Anna cannot check in on the same spot yet.
    clock = new Date("2026-11-10T11:05:00Z");
    const blocked = await start(next);
    expect(blocked.status).toBe(409);
    expect(blocked.body).toEqual({
      error:
        "The spot or the vehicle is already in use by another parking session",
    });
    await end(first, PETR);
    expect((await start(next)).status).toBe(200);
  });

  it("rejects malformed and unknown ids and anonymous callers", async () => {
    expect((await start("x")).status).toBe(400);
    expect((await end(id(999))).status).toBe(404);
    const rid = await book();
    expect(
      (await request(appAs()).post(`/api/reservations/${rid}/start`)).status,
    ).toBe(401);
  });
});

describe("PATCH /api/reservations/:id", () => {
  const AFTERNOON = {
    startTime: "2026-11-10T13:00:00.000Z",
    endTime: "2026-11-10T15:00:00.000Z",
  };

  const book = async (
    userId = ANNA,
    vehicleId = SKODA,
    window = MORNING,
    spotId = STANDARD.id,
  ): Promise<string> => {
    const res = await reserve(userId, { vehicleId, spotId, ...window });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const edit = (
    rid: string,
    body: Record<string, unknown>,
    userId = ANNA,
    role: User["role"] = "user",
  ) =>
    request(appAs(userId, role)).patch(`/api/reservations/${rid}`).send(body);

  it("lets the owner move the time window and keeps the rest", async () => {
    const rid = await book();
    const res = await edit(rid, AFTERNOON);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: rid,
      userId: ANNA,
      vehicleId: SKODA,
      spotId: STANDARD.id,
      lotId: LOT,
      status: "reserved",
      ...AFTERNOON,
    });
    const stored = await request(appAs(ANNA)).get(`/api/reservations/${rid}`);
    expect(stored.body).toMatchObject(AFTERNOON);
  });

  it("changes the vehicle and the spot together", async () => {
    const rid = await book();
    const res = await edit(rid, { vehicleId: TESLA, spotId: EV.id });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      vehicleId: TESLA,
      spotId: EV.id,
      ...MORNING,
    });
  });

  it("does not conflict with its own old window", async () => {
    const rid = await book();
    const res = await edit(rid, { endTime: "2026-11-10T12:00:00.000Z" });
    expect(res.status).toBe(200);
    expect(res.body.endTime).toBe("2026-11-10T12:00:00.000Z");
  });

  it("refuses a window that overlaps another booking of the spot", async () => {
    const rid = await book();
    await book(PETR, PETR_CAR, AFTERNOON);
    const res = await edit(rid, { endTime: "2026-11-10T14:00:00.000Z" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: "Spot A1 is already taken at this time. Pick another spot.",
    });
    // Back-to-back is fine, and the refused edit changed nothing.
    expect(
      (await edit(rid, { endTime: AFTERNOON.startTime })).body.endTime,
    ).toBe(AFTERNOON.startTime);
  });

  it("refuses a vehicle that is booked elsewhere at the same time", async () => {
    await book(ANNA, TESLA, MORNING, EV.id);
    const rid = await book(ANNA, SKODA, AFTERNOON);
    expect((await edit(rid, { vehicleId: TESLA })).status).toBe(200);
    expect((await edit(rid, MORNING)).status).toBe(409);
  });

  it("refuses a spot that does not suit the merged vehicle", async () => {
    const rid = await book(ANNA, TESLA, MORNING, EV.id);
    const res = await edit(rid, { vehicleId: SKODA });
    expect(res.status).toBe(422);
    expect((await edit(rid, { spotId: SMALL.id })).status).toBe(422);
  });

  it("lets an admin edit, with the owner's vehicles only", async () => {
    const rid = await book();
    const res = await edit(rid, { vehicleId: TESLA }, ADMIN, "admin");
    expect(res.status).toBe(200);
    expect(res.body.userId).toBe(ANNA);
    const petrsCar = await edit(rid, { vehicleId: PETR_CAR }, ADMIN, "admin");
    expect(petrsCar.status).toBe(404);
  });

  it("refuses other users and their vehicles", async () => {
    const rid = await book();
    const res = await edit(rid, AFTERNOON, PETR);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: "You can only edit your own reservation",
    });
    expect((await edit(rid, { vehicleId: PETR_CAR })).status).toBe(404);
  });

  it("edits only upcoming reserved reservations", async () => {
    const rid = await book();
    clock = new Date(MORNING.startTime);
    const begun = await edit(rid, AFTERNOON);
    expect(begun.status).toBe(409);
    expect(begun.body).toEqual({
      error: "Only an upcoming reservation can be edited",
    });
    await request(appAs(ANNA)).post(`/api/reservations/${rid}/start`);
    clock = NOW;
    expect((await edit(rid, AFTERNOON)).status).toBe(409);
  });

  it("refuses a spot that a parked car still occupies", async () => {
    store = memoryReservationStore({
      lots: LOTS,
      spots: [STANDARD, EV],
      reservations: [
        {
          id: id(400),
          userId: ANNA,
          vehicleId: TESLA,
          spotId: STANDARD.id,
          lotId: LOT,
          status: "reserved",
          startTime: new Date(MORNING.startTime),
          endTime: new Date(MORNING.endTime),
        },
      ],
      sessions: [
        {
          id: id(500),
          spotId: EV.id,
          vehicleId: id(23),
          reservationId: id(401),
          entryTime: new Date("2026-11-10T07:00:00Z"),
          exitTime: null,
        },
      ],
    });
    // A window starting now meets the open session, a later one does not.
    const now = await edit(id(400), {
      spotId: EV.id,
      startTime: NOW.toISOString(),
    });
    expect(now.status).toBe(409);
    expect((await edit(id(400), { spotId: EV.id })).status).toBe(200);
  });

  it("moves the reservation to a spot in another lot", async () => {
    const north = { ...spot(5, "standard", "standard"), lotId: id(2) };
    store = memoryReservationStore({ lots: LOTS, spots: [STANDARD, north] });
    const rid = await book();
    const res = await edit(rid, { spotId: north.id });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ spotId: north.id, lotId: id(2) });
  });

  it("asks to reload when the reservation changed while saving", async () => {
    const rid = await book();
    store = {
      ...store,
      updateIfFree: async () => ({
        ok: false as const,
        conflict: "wrong-status" as const,
      }),
    };
    const res = await edit(rid, AFTERNOON);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: "The reservation changed in the meantime, reload it and try again",
    });
  });

  it("does not let an edit overwrite another one saved meanwhile", async () => {
    const rid = await book();
    const stale = { ...(await store.findById(rid))! };
    expect((await edit(rid, AFTERNOON, ADMIN, "admin")).status).toBe(200);
    // The owner's request read the reservation before the admin's edit was saved.
    const live = store;
    store = { ...live, findById: async () => stale };
    const res = await edit(rid, { vehicleId: TESLA });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: "The reservation changed in the meantime, reload it and try again",
    });
    store = live;
    const stored = await request(appAs(ANNA)).get(`/api/reservations/${rid}`);
    expect(stored.body).toMatchObject({ vehicleId: SKODA, ...AFTERNOON });
  });

  it("rejects a bad body, window or ids", async () => {
    const rid = await book();
    expect((await edit(rid, {})).status).toBe(400);
    expect((await edit(rid, { endTime: MORNING.startTime })).body).toEqual({
      error: "End must be after start",
    });
    expect(
      (
        await edit(rid, {
          startTime: "2026-11-09T09:00:00.000Z",
          endTime: "2026-11-09T11:00:00.000Z",
        })
      ).status,
    ).toBe(400);
    expect((await edit(rid, { vehicleId: "x" })).status).toBe(400);
    expect((await edit(rid, { spotId: id(999) })).status).toBe(404);
    expect((await edit(id(999), AFTERNOON)).status).toBe(404);
    expect((await edit("x", AFTERNOON)).status).toBe(400);
    expect(
      (await request(appAs()).patch(`/api/reservations/${rid}`).send(AFTERNOON))
        .status,
    ).toBe(401);
  });
});

describe("GET /api/reservations/active", () => {
  const at = (iso: string) => new Date(iso);
  const skoda = vehicle(SKODA, ANNA, "combustion");
  const tesla = vehicle(TESLA, ANNA, "electric");

  const booked = (
    n: number,
    overrides: Partial<ReservationRecord> = {},
  ): ReservationRecord => ({
    id: id(n),
    userId: ANNA,
    vehicleId: SKODA,
    spotId: STANDARD.id,
    lotId: LOT,
    status: "reserved",
    startTime: at(MORNING.startTime),
    endTime: at(MORNING.endTime),
    ...overrides,
  });

  const load = (records: ReservationRecord[]) => {
    store = memoryReservationStore({
      lots: LOTS,
      spots: [STANDARD, SMALL, EV, DISABLED],
      reservations: records,
    });
  };

  const current = (userId?: string) =>
    request(appAs(userId)).get("/api/reservations/active");

  const vehicleView = (record: VehicleRecord) => ({
    id: record.id,
    licensePlate: record.licensePlate,
    brand: record.brand,
    model: record.model,
    engineType: record.engineType,
    size: record.size,
  });

  const spotView = (record: ParkingSpotRecord) => ({
    id: record.id,
    spotNumber: record.spotNumber,
    type: record.type,
    size: record.size,
    lotId: record.lotId,
  });

  it("returns upcoming and active reservations with vehicle and spot, soonest first", async () => {
    const started = booked(30, {
      status: "active",
      vehicleId: TESLA,
      spotId: EV.id,
      startTime: at("2026-11-10T07:30:00.000Z"),
      endTime: at("2026-11-10T10:00:00.000Z"),
    });
    const morning = booked(31);
    const later = booked(32, {
      spotId: SMALL.id,
      startTime: at("2026-11-10T12:00:00.000Z"),
      endTime: at("2026-11-10T13:00:00.000Z"),
    });
    load([later, morning, started]);

    const res = await current(ANNA);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: started.id,
        status: "active",
        startTime: "2026-11-10T07:30:00.000Z",
        endTime: "2026-11-10T10:00:00.000Z",
        vehicle: vehicleView(tesla),
        parkingSpot: spotView(EV),
      },
      {
        id: morning.id,
        status: "reserved",
        startTime: MORNING.startTime,
        endTime: MORNING.endTime,
        vehicle: vehicleView(skoda),
        parkingSpot: spotView(STANDARD),
      },
      {
        id: later.id,
        status: "reserved",
        startTime: "2026-11-10T12:00:00.000Z",
        endTime: "2026-11-10T13:00:00.000Z",
        vehicle: vehicleView(skoda),
        parkingSpot: spotView(SMALL),
      },
    ]);
  });

  it("drops expired reserved reservations and keeps active ones past their end", async () => {
    const expired = booked(40, {
      startTime: at("2026-11-10T06:00:00.000Z"),
      endTime: at("2026-11-10T07:00:00.000Z"),
    });
    const endingNow = booked(41, {
      startTime: at("2026-11-10T07:00:00.000Z"),
      endTime: NOW,
    });
    const overdue = booked(42, {
      status: "active",
      vehicleId: TESLA,
      spotId: EV.id,
      startTime: at("2026-11-10T06:00:00.000Z"),
      endTime: at("2026-11-10T07:00:00.000Z"),
    });
    // The planned start has passed, but Start Parking was not called, so it stays reserved.
    const stillReserved = booked(43, {
      startTime: at("2026-11-10T07:00:00.000Z"),
      endTime: at("2026-11-10T11:00:00.000Z"),
    });
    load([expired, endingNow, overdue, stillReserved]);

    const res = await current(ANNA);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: overdue.id,
        status: "active",
        startTime: "2026-11-10T06:00:00.000Z",
        endTime: "2026-11-10T07:00:00.000Z",
        vehicle: vehicleView(tesla),
        parkingSpot: spotView(EV),
      },
      {
        id: stillReserved.id,
        status: "reserved",
        startTime: "2026-11-10T07:00:00.000Z",
        endTime: "2026-11-10T11:00:00.000Z",
        vehicle: vehicleView(skoda),
        parkingSpot: spotView(STANDARD),
      },
    ]);
  });

  it("leaves out completed, cancelled and other users' reservations", async () => {
    const mine = booked(50);
    load([
      mine,
      booked(51, { status: "completed" }),
      booked(52, {
        status: "cancelled",
        vehicleId: TESLA,
        spotId: EV.id,
        startTime: at("2026-11-10T12:00:00.000Z"),
        endTime: at("2026-11-10T13:00:00.000Z"),
      }),
      booked(53, {
        userId: PETR,
        vehicleId: PETR_CAR,
        spotId: SMALL.id,
        startTime: at("2026-11-10T12:00:00.000Z"),
        endTime: at("2026-11-10T13:00:00.000Z"),
      }),
    ]);

    const res = await current(ANNA);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: mine.id,
        status: "reserved",
        startTime: MORNING.startTime,
        endTime: MORNING.endTime,
        vehicle: vehicleView(skoda),
        parkingSpot: spotView(STANDARD),
      },
    ]);
  });

  it("returns an empty array when the caller has no current reservations", async () => {
    load([
      booked(60, {
        userId: PETR,
        vehicleId: PETR_CAR,
        spotId: SMALL.id,
      }),
    ]);

    const res = await current(ANNA);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("rejects a caller who is not signed in", async () => {
    const res = await current();
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Not signed in" });
  });

  it("hides a vehicle that belongs to another user", async () => {
    const foreign = booked(80, { vehicleId: PETR_CAR });
    load([foreign]);

    const res = await current(ANNA);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: foreign.id,
        status: "reserved",
        startTime: MORNING.startTime,
        endTime: MORNING.endTime,
        vehicle: null,
        parkingSpot: spotView(STANDARD),
      },
    ]);
  });

  it("returns null when the vehicle or the parking spot is missing", async () => {
    const goneVehicle = booked(70, { vehicleId: id(404) });
    const goneSpot = booked(71, {
      vehicleId: TESLA,
      spotId: id(405),
      startTime: at("2026-11-10T12:00:00.000Z"),
      endTime: at("2026-11-10T13:00:00.000Z"),
    });
    load([goneVehicle, goneSpot]);

    const res = await current(ANNA);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: goneVehicle.id,
        status: "reserved",
        startTime: MORNING.startTime,
        endTime: MORNING.endTime,
        vehicle: null,
        parkingSpot: spotView(STANDARD),
      },
      {
        id: goneSpot.id,
        status: "reserved",
        startTime: "2026-11-10T12:00:00.000Z",
        endTime: "2026-11-10T13:00:00.000Z",
        vehicle: vehicleView(tesla),
        parkingSpot: null,
      },
    ]);
  });
});

describe("disabled spots and permits", () => {
  const permit = { number: "ZTP-1", validUntil: "2026-12-31" };
  const approve = async (userId: string, validUntil = permit.validUntil) => {
    await permits.put(userId, { ...permit, validUntil }, NOW);
    await permits.review(userId, "approved", NOW);
  };
  const body = { vehicleId: SKODA, spotId: DISABLED.id, ...MORNING };
  const offered = (res: request.Response): string[] =>
    (res.body.spots as ParkingSpotRecord[]).map((s) => s.id);

  it("offers and books a disabled spot with an approved permit", async () => {
    await approve(ANNA);
    expect(offered(await available(ANNA, { vehicleId: SKODA }))).toContain(
      DISABLED.id,
    );
    expect((await reserve(ANNA, body)).status).toBe(201);
  });

  it("hides and refuses disabled spots without a permit, or while pending, rejected or expired", async () => {
    expect(offered(await available(ANNA, { vehicleId: SKODA }))).not.toContain(
      DISABLED.id,
    );
    expect((await reserve(ANNA, body)).status).toBe(422);

    await permits.put(ANNA, permit, NOW);
    expect((await reserve(ANNA, body)).status).toBe(422);
    await permits.review(ANNA, "rejected", NOW);
    expect((await reserve(ANNA, body)).status).toBe(422);

    await approve(ANNA, "2026-11-09");
    expect(offered(await available(ANNA, { vehicleId: SKODA }))).not.toContain(
      DISABLED.id,
    );
    expect((await reserve(ANNA, body)).status).toBe(422);
  });

  it("keeps a permit valid through its last day", async () => {
    await approve(ANNA, "2026-11-10");
    expect((await reserve(ANNA, body)).status).toBe(201);
  });

  it("does not let another user use someone else's permit", async () => {
    await approve(ANNA);
    const res = await reserve(PETR, { ...body, vehicleId: PETR_CAR });
    expect(res.status).toBe(422);
  });

  it("blocks moving a reservation onto a disabled spot without a permit", async () => {
    const created = await reserve(ANNA, { ...body, spotId: STANDARD.id });
    const res = await request(appAs(ANNA))
      .patch(`/api/reservations/${created.body.id}`)
      .send({ spotId: DISABLED.id });
    expect(res.status).toBe(422);
    await approve(ANNA);
    const ok = await request(appAs(ANNA))
      .patch(`/api/reservations/${created.body.id}`)
      .send({ spotId: DISABLED.id });
    expect(ok.status).toBe(200);
  });
});

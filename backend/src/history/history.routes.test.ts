import express, { type RequestHandler } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import type { ParkingSessionRecord } from "../reservations/reservation.store.js";
import type { ParkingLotRecord } from "../reservations/reservation.store.js";
import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import type { ReservationRecord } from "../parks/reservation.types.js";
import type { User } from "../users/user.js";
import type { HistoryStore } from "./history.store.js";
import { memoryHistoryStore } from "./history.store.js";
import { createHistoryRouter } from "./history.routes.js";
import type { PaymentRecord } from "../payments/payment.store.js";

const id = (n: number) => n.toString(16).padStart(24, "0");
const LOT = id(1);
const ANNA = id(10);
const PETR = id(11);
const SPOT = id(100);
const SPOT2 = id(101);
const VEHICLE = id(20);
const RESERVATION = id(30);
const RESERVATION2 = id(31);
const RESERVATION3 = id(32);
const RESERVATION4 = id(33);
const SESSION = id(40);

const lots: ParkingLotRecord[] = [
  {
    id: LOT,
    name: "Main lot",
    address: "1 Main Street",
    totalCapacity: 4,
    evCapacity: 1,
    disabledCapacity: 1,
  },
];

const spots: ParkingSpotRecord[] = [
  {
    id: SPOT,
    spotNumber: "A1",
    lotId: LOT,
    type: "standard",
    size: "standard",
    status: "free",
  },
  {
    id: SPOT2,
    spotNumber: "B1",
    lotId: LOT,
    type: "standard",
    size: "standard",
    status: "free",
  },
];

// Anna + completed + session 2026-11-25 08:00-11:30 (3h30m → 400 CZK)
const COMPLETED: ReservationRecord = {
  id: RESERVATION,
  userId: ANNA,
  vehicleId: VEHICLE,
  spotId: SPOT,
  lotId: LOT,
  status: "completed",
  startTime: new Date("2026-11-25T07:00:00Z"),
  endTime: new Date("2026-11-25T11:30:00Z"),
};

// Anna + cancelled, no session
const CANCELLED: ReservationRecord = {
  id: RESERVATION2,
  userId: ANNA,
  vehicleId: VEHICLE,
  spotId: SPOT2,
  lotId: LOT,
  status: "cancelled",
  startTime: new Date("2026-11-28T09:00:00Z"),
  endTime: new Date("2026-11-28T11:00:00Z"),
};

// Anna + reserved (excluded from history)
const RESERVED: ReservationRecord = {
  id: RESERVATION3,
  userId: ANNA,
  vehicleId: VEHICLE,
  spotId: SPOT,
  lotId: LOT,
  status: "reserved",
  startTime: new Date("2026-12-01T09:00:00Z"),
  endTime: new Date("2026-12-01T11:00:00Z"),
};

// Petr + completed (excluded: not the caller)
const PETR_COMPLETED: ReservationRecord = {
  id: RESERVATION4,
  userId: PETR,
  vehicleId: VEHICLE,
  spotId: SPOT,
  lotId: LOT,
  status: "completed",
  startTime: new Date("2026-11-20T07:00:00Z"),
  endTime: new Date("2026-11-20T10:00:00Z"),
};

const FIRST_SESSION: ParkingSessionRecord = {
  id: SESSION,
  spotId: SPOT,
  vehicleId: VEHICLE,
  reservationId: RESERVATION,
  entryTime: new Date("2026-11-25T08:00:00Z"),
  exitTime: new Date("2026-11-25T11:30:00Z"),
};

const SESSIONS: ParkingSessionRecord[] = [FIRST_SESSION];

const PAID: PaymentRecord = {
  id: id(50),
  sessionId: SESSION,
  reservationId: RESERVATION,
  userId: ANNA,
  amountDue: 400,
  currency: "CZK",
  status: "paid",
  attempts: 1,
  providerRef: "ref-1",
  paidAt: new Date("2026-11-25T11:35:00Z"),
  createdAt: new Date("2026-11-25T11:30:00Z"),
  updatedAt: new Date("2026-11-25T11:35:00Z"),
};

let store: HistoryStore;

function appAs(userId?: string) {
  const signIn: RequestHandler = (req, _res, next) => {
    if (userId)
      Object.assign(req, {
        user: { id: userId, role: "user" as User["role"] },
      });
    next();
  };
  const app = express();
  app.use(express.json());
  app.use(signIn);
  app.use("/api/history", createHistoryRouter({ store }));
  return app;
}

beforeEach(() => {
  store = memoryHistoryStore({
    lots,
    spots,
    reservations: [COMPLETED, CANCELLED, RESERVED, PETR_COMPLETED],
    sessions: SESSIONS,
    payments: [PAID],
  });
});

describe("GET /api/history", () => {
  it("lists the caller's completed and cancelled parkings, newest first", async () => {
    const res = await request(appAs(ANNA)).get("/api/history");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(2);

    expect(res.body[0]).toMatchObject({
      reservationId: RESERVATION2,
      sessionId: null,
      status: "cancelled",
      date: "2026-11-28T09:00:00.000Z",
      entryTime: null,
      exitTime: null,
      spotId: SPOT2,
      spotNumber: "B1",
      lotId: LOT,
      lotName: "Main lot",
      amountDue: null,
      pricePaid: 0,
      paymentStatus: null,
    });

    expect(res.body[1]).toMatchObject({
      reservationId: RESERVATION,
      sessionId: SESSION,
      status: "completed",
      date: "2026-11-25T08:00:00.000Z",
      entryTime: "2026-11-25T08:00:00.000Z",
      exitTime: "2026-11-25T11:30:00.000Z",
      spotId: SPOT,
      spotNumber: "A1",
      lotId: LOT,
      lotName: "Main lot",
      amountDue: 400,
      pricePaid: 400,
      paymentStatus: "paid",
    });
  });

  it("does not list other users' reservations", async () => {
    const res = await request(appAs(PETR)).get("/api/history");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].reservationId).toBe(RESERVATION4);
  });

  it("renders an unpaid payment as zero price paid", async () => {
    store = memoryHistoryStore({
      lots,
      spots,
      reservations: [COMPLETED],
      sessions: SESSIONS,
      payments: [
        {
          ...PAID,
          status: "unpaid",
          providerRef: null,
          paidAt: null,
          attempts: 1,
        },
      ],
    });
    const res = await request(appAs(ANNA)).get("/api/history");
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      status: "completed",
      amountDue: 400,
      pricePaid: 0,
      paymentStatus: "unpaid",
    });
  });

  it("computes the charge when no payment record exists yet", async () => {
    store = memoryHistoryStore({
      lots,
      spots,
      reservations: [COMPLETED],
      sessions: SESSIONS,
    });
    const res = await request(appAs(ANNA)).get("/api/history");
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      status: "completed",
      amountDue: 400,
      pricePaid: 0,
      paymentStatus: null,
    });
  });

  it("renders a completed reservation whose session is missing", async () => {
    store = memoryHistoryStore({
      lots,
      spots,
      reservations: [COMPLETED],
      sessions: [],
    });
    const res = await request(appAs(ANNA)).get("/api/history");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      reservationId: RESERVATION,
      status: "completed",
      sessionId: null,
      date: "2026-11-25T07:00:00.000Z",
      entryTime: null,
      exitTime: null,
      spotId: SPOT,
      spotNumber: "A1",
      lotId: LOT,
      lotName: "Main lot",
      amountDue: null,
      pricePaid: 0,
      paymentStatus: null,
    });
  });

  it("renders null for a session whose spot is missing", async () => {
    store = memoryHistoryStore({
      lots,
      spots,
      reservations: [COMPLETED],
      sessions: [{ ...FIRST_SESSION, spotId: id(999) }],
    });
    const res = await request(appAs(ANNA)).get("/api/history");
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      sessionId: SESSION,
      spotId: null,
      spotNumber: null,
      lotId: LOT,
      lotName: "Main lot",
    });
  });

  it("returns 401 when not signed in", async () => {
    const res = await request(appAs()).get("/api/history");
    expect(res.status).toBe(401);
  });

  it("returns an empty list when there is nothing to show", async () => {
    store = memoryHistoryStore({ lots, spots, reservations: [], sessions: [] });
    const res = await request(appAs(ANNA)).get("/api/history");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

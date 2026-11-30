import express, { type RequestHandler } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import type { ParkingSessionRecord } from "../reservations/reservation.store.js";
import {
  type ParkingLotRecord,
  type ReservationStore,
} from "../reservations/reservation.store.js";
import { memoryReservationStore } from "../reservations/memory-reservation-store.js";
import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import type { ReservationRecord } from "../parks/reservation.types.js";
import type { User } from "../users/user.js";
import type { PaymentDeps } from "./payment.routes.js";
import { createPaymentRouter } from "./payment.routes.js";
import type { PaymentRecord, PaymentStore } from "./payment.store.js";
import { memoryPaymentStore } from "./payment.store.js";
import { memorySessionStore } from "./session.store.js";
import type { SessionStore } from "./session.store.js";
import type {
  MockPaymentOutcome,
  PaymentProvider,
  PaymentResolution,
} from "./payment.provider.js";

const id = (n: number) => n.toString(16).padStart(24, "0");
const LOT = id(1);
const ANNA = id(10);
const PETR = id(11);
const SPOT = id(100);
const VEHICLE = id(20);
const RESERVATION = id(30);
const SESSION = id(40);

const NOW = new Date("2026-11-30T10:00:00Z");
const ENTRY = new Date("2026-11-30T08:00:00Z");
const EXIT = new Date("2026-11-30T11:30:00Z"); // 3h30m → 4 full hours → 400 CZK

const session = (
  overrides: Partial<ParkingSessionRecord> = {},
): ParkingSessionRecord => ({
  id: SESSION,
  spotId: SPOT,
  vehicleId: VEHICLE,
  reservationId: RESERVATION,
  entryTime: ENTRY,
  exitTime: EXIT,
  ...overrides,
});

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
];

const reservations: ReservationRecord[] = [
  {
    id: RESERVATION,
    userId: ANNA,
    vehicleId: VEHICLE,
    spotId: SPOT,
    lotId: LOT,
    status: "completed",
    startTime: new Date("2026-11-30T07:00:00Z"),
    endTime: EXIT,
  },
];

const PAID_PAYMENT: PaymentRecord = {
  id: id(50),
  sessionId: SESSION,
  reservationId: RESERVATION,
  userId: ANNA,
  amountDue: 400,
  currency: "CZK",
  status: "paid",
  attempts: 2,
  providerRef: "ref-9",
  paidAt: new Date("2026-11-30T09:00:00Z"),
  createdAt: new Date("2026-11-30T08:30:00Z"),
  updatedAt: new Date("2026-11-30T09:00:00Z"),
};

class FakeProvider implements PaymentProvider {
  calls: { outcome: MockPaymentOutcome; amount: number; currency: string }[] =
    [];

  async pay(input: {
    outcome: MockPaymentOutcome;
    amount: number;
    currency: string;
  }): Promise<PaymentResolution> {
    this.calls.push(input);
    if (input.outcome === "success") {
      return { paid: true, providerRef: `ref-${this.calls.length}` };
    }
    return {
      paid: false,
      error:
        input.outcome === "failure" ? "Payment failed" : "Payment cancelled",
    };
  }
}

let store: PaymentStore;
let sessions: SessionStore;
let reservationsStore: ReservationStore;
let provider: FakeProvider;
let clock: Date;
let sessionSeed: ParkingSessionRecord;

beforeEach(() => {
  clock = NOW;
  store = memoryPaymentStore();
  sessionSeed = session();
  sessions = memorySessionStore({ sessions: [sessionSeed] });
  reservationsStore = memoryReservationStore({
    lots,
    spots,
    reservations,
  });
  provider = new FakeProvider();
});

function appAs(userId?: string, role: User["role"] = "user") {
  const deps: Partial<PaymentDeps> = {
    store,
    sessions,
    reservations: reservationsStore,
    provider,
    now: () => clock,
  };
  const signIn: RequestHandler = (req, _res, next) => {
    if (userId) Object.assign(req, { user: { id: userId, role } });
    next();
  };
  const app = express();
  app.use(express.json());
  app.use(signIn);
  app.use("/api/payments", createPaymentRouter(deps));
  return app;
}

describe("GET /api/payments/sessions/:sessionId", () => {
  it("lists the charge for a completed session", async () => {
    const res = await request(appAs(ANNA)).get(
      `/api/payments/sessions/${SESSION}`,
    );
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      sessionId: SESSION,
      reservationId: RESERVATION,
      lot: { id: LOT, name: "Main lot" },
      spot: { id: SPOT, spotNumber: "A1" },
      amountDue: 400,
      currency: "CZK",
      status: "unpaid",
      attempts: 0,
      providerRef: null,
      paidAt: null,
    });
    expect(res.body.entryTime).toBe(ENTRY.toISOString());
    expect(res.body.exitTime).toBe(EXIT.toISOString());
  });

  it("reports an already-paid payment", async () => {
    store = memoryPaymentStore({ payments: [PAID_PAYMENT] });
    const res = await request(appAs(ANNA)).get(
      `/api/payments/sessions/${SESSION}`,
    );
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "paid",
      attempts: 2,
      providerRef: "ref-9",
      paidAt: "2026-11-30T09:00:00.000Z",
      amountDue: 400,
    });
  });

  it("rounds the charge up to a full hour", async () => {
    sessions = memorySessionStore({
      sessions: [
        session({
          entryTime: new Date("2026-11-30T08:00:00Z"),
          exitTime: new Date("2026-11-30T09:30:00Z"),
        }),
      ],
    });
    const res = await request(appAs(ANNA)).get(
      `/api/payments/sessions/${SESSION}`,
    );
    expect(res.status).toBe(200);
    expect(res.body.amountDue).toBe(200); // 1h30m → 2 full hours
  });

  it("returns 404 for an unknown session", async () => {
    const res = await request(appAs(ANNA)).get(
      `/api/payments/sessions/${id(99)}`,
    );
    expect(res.status).toBe(404);
  });

  it("returns 404 when the session has no reservation record", async () => {
    sessions = memorySessionStore({
      sessions: [session({ reservationId: id(99) })],
    });
    const res = await request(appAs(ANNA)).get(
      `/api/payments/sessions/${SESSION}`,
    );
    expect(res.status).toBe(404);
  });

  it("returns 403 for another user's session", async () => {
    const res = await request(appAs(PETR)).get(
      `/api/payments/sessions/${SESSION}`,
    );
    expect(res.status).toBe(403);
  });

  it("returns 400 for a malformed id", async () => {
    const res = await request(appAs(ANNA)).get("/api/payments/sessions/nope");
    expect(res.status).toBe(400);
  });

  it("returns 409 for a session that is not completed", async () => {
    sessions = memorySessionStore({ sessions: [session({ exitTime: null })] });
    const res = await request(appAs(ANNA)).get(
      `/api/payments/sessions/${SESSION}`,
    );
    expect(res.status).toBe(409);
  });

  it("returns 401 when not signed in", async () => {
    const res = await request(appAs()).get(`/api/payments/sessions/${SESSION}`);
    expect(res.status).toBe(401);
  });
});

describe("POST /api/payments/sessions/:sessionId/pay", () => {
  it("pays a completed session", async () => {
    const res = await request(appAs(ANNA))
      .post(`/api/payments/sessions/${SESSION}/pay`)
      .send({ outcome: "success" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      outcome: "success",
      status: "paid",
      providerRef: "ref-1",
      attempts: 1,
      amountDue: 400,
      currency: "CZK",
    });
    expect(res.body.paidAt).toBe(NOW.toISOString());
    expect(provider.calls).toEqual([
      { outcome: "success", amount: 400, currency: "CZK" },
    ]);
  });

  it("keeps a failed charge unpaid and counts the attempt", async () => {
    const res = await request(appAs(ANNA))
      .post(`/api/payments/sessions/${SESSION}/pay`)
      .send({ outcome: "failure" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      outcome: "failure",
      status: "unpaid",
      attempts: 1,
      providerRef: null,
      error: "Payment failed",
    });
  });

  it("keeps a cancelled charge unpaid", async () => {
    const res = await request(appAs(ANNA))
      .post(`/api/payments/sessions/${SESSION}/pay`)
      .send({ outcome: "cancel" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      outcome: "cancel",
      status: "unpaid",
      error: "Payment cancelled",
    });
  });

  it("lets the user retry after a failure, then persists the paid state", async () => {
    const app = appAs(ANNA);
    await request(app)
      .post(`/api/payments/sessions/${SESSION}/pay`)
      .send({ outcome: "failure" });
    const res = await request(app)
      .post(`/api/payments/sessions/${SESSION}/pay`)
      .send({ outcome: "success" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "paid",
      attempts: 2,
      outcome: "success",
    });

    const paid = await request(app).get(`/api/payments/sessions/${SESSION}`);
    expect(paid.body.status).toBe("paid");
  });

  it("returns 409 when the session is already paid", async () => {
    store = memoryPaymentStore({ payments: [PAID_PAYMENT] });
    const res = await request(appAs(ANNA))
      .post(`/api/payments/sessions/${SESSION}/pay`)
      .send({ outcome: "success" });
    expect(res.status).toBe(409);
    expect(provider.calls).toHaveLength(0);
  });

  it("returns 400 when outcome is missing or invalid", async () => {
    const app = appAs(ANNA);
    for (const body of [{}, { outcome: "pending" }, { outcome: 42 }]) {
      const res = await request(app)
        .post(`/api/payments/sessions/${SESSION}/pay`)
        .send(body);
      expect(res.status).toBe(400);
    }
    expect(provider.calls).toHaveLength(0);
  });

  it("returns 409 for a session that is not completed", async () => {
    sessions = memorySessionStore({ sessions: [session({ exitTime: null })] });
    const res = await request(appAs(ANNA))
      .post(`/api/payments/sessions/${SESSION}/pay`)
      .send({ outcome: "success" });
    expect(res.status).toBe(409);
  });

  it("returns 403 for another user's session", async () => {
    const res = await request(appAs(PETR))
      .post(`/api/payments/sessions/${SESSION}/pay`)
      .send({ outcome: "success" });
    expect(res.status).toBe(403);
  });

  it("returns 404 for an unknown session", async () => {
    const res = await request(appAs(ANNA))
      .post(`/api/payments/sessions/${id(99)}/pay`)
      .send({ outcome: "success" });
    expect(res.status).toBe(404);
  });

  it("returns 400 for a malformed id", async () => {
    const res = await request(appAs(ANNA))
      .post("/api/payments/sessions/nope/pay")
      .send({ outcome: "success" });
    expect(res.status).toBe(400);
  });

  it("returns 401 when not signed in", async () => {
    const res = await request(appAs())
      .post(`/api/payments/sessions/${SESSION}/pay`)
      .send({ outcome: "success" });
    expect(res.status).toBe(401);
  });
});

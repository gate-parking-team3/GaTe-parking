import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { ReservationRecord } from "../parks/reservation.types.js";
import { memoryReservationStore } from "./memory-reservation-store.js";
import { settleDueParkings, settleMiddleware } from "./settle.js";
import type {
  ParkingSessionRecord,
  ReservationStore,
} from "./reservation.store.js";

const id = (n: number) => n.toString(16).padStart(24, "0");
const LOT = id(1);
const USER = id(2);
const at = (hhmm: string) => new Date(`2026-11-10T${hhmm}:00.000Z`);

function booking(
  n: number,
  start: string,
  end: string,
  over: Partial<ReservationRecord> = {},
): ReservationRecord {
  return {
    id: id(100 + n),
    userId: USER,
    vehicleId: id(200 + n),
    spotId: id(300 + n),
    lotId: LOT,
    status: "reserved",
    startTime: at(start),
    endTime: at(end),
    ...over,
  };
}

const session = (
  r: ReservationRecord,
  entry: string,
  exit: string | null,
): ParkingSessionRecord => ({
  id: id(900 + Number(r.id.slice(-2))),
  spotId: r.spotId,
  vehicleId: r.vehicleId,
  reservationId: r.id,
  entryTime: at(entry),
  exitTime: exit ? at(exit) : null,
});

describe("settleDueParkings", () => {
  it("starts a booking whose window has begun, entry at its start time", async () => {
    const r = booking(1, "09:00", "11:00");
    const store = memoryReservationStore({ reservations: [r] });

    expect(await settleDueParkings(store, at("09:30"))).toBe(1);

    expect((await store.findById(r.id))?.status).toBe("active");
    const [current] = await store.listCurrentByUser(USER, at("09:30"));
    expect(current?.status).toBe("active");
  });

  it("leaves a future booking alone", async () => {
    const r = booking(1, "12:00", "13:00");
    const store = memoryReservationStore({ reservations: [r] });

    expect(await settleDueParkings(store, at("09:30"))).toBe(0);
    expect((await store.findById(r.id))?.status).toBe("reserved");
  });

  it("ends an active parking after its window, exit at its end time", async () => {
    const r = booking(1, "09:00", "11:00", { status: "active" });
    const store = memoryReservationStore({
      reservations: [r],
      sessions: [session(r, "09:05", null)],
    });

    expect(await settleDueParkings(store, at("11:00"))).toBe(1);

    expect((await store.findById(r.id))?.status).toBe("completed");
    const ended = await store.endParking(r.id, at("12:00"));
    expect(ended.ok).toBe(false);
  });

  it("starts and ends a booking that elapsed unseen, entry at start, exit at end", async () => {
    const r = booking(1, "09:00", "11:00");
    const store = memoryReservationStore({ reservations: [r] });

    expect(await settleDueParkings(store, at("15:00"))).toBe(1);

    expect((await store.findById(r.id))?.status).toBe("completed");
  });

  it("hands a spot over between back-to-back bookings", async () => {
    const first = booking(1, "09:00", "10:00");
    const second = booking(2, "10:00", "11:00", { spotId: first.spotId });
    const store = memoryReservationStore({ reservations: [second, first] });

    await settleDueParkings(store, at("10:30"));

    expect((await store.findById(first.id))?.status).toBe("completed");
    expect((await store.findById(second.id))?.status).toBe("active");
  });

  it("does not restart a parking the user already ended early", async () => {
    const r = booking(1, "09:00", "11:00", { status: "completed" });
    const store = memoryReservationStore({
      reservations: [r],
      sessions: [session(r, "09:00", "09:40")],
    });

    expect(await settleDueParkings(store, at("09:50"))).toBe(0);
    expect((await store.findById(r.id))?.status).toBe("completed");
  });

  it("is safe to run twice", async () => {
    const r = booking(1, "09:00", "11:00");
    const store = memoryReservationStore({ reservations: [r] });

    expect(await settleDueParkings(store, at("09:30"))).toBe(1);
    expect(await settleDueParkings(store, at("09:30"))).toBe(0);
  });

  it("skips a booking that cannot start because its spot is still taken", async () => {
    const r = booking(1, "09:00", "11:00");
    const other = booking(2, "08:00", "12:00", {
      status: "active",
      spotId: r.spotId,
    });
    const store = memoryReservationStore({
      reservations: [r, other],
      sessions: [session(other, "08:00", null)],
    });

    expect(await settleDueParkings(store, at("09:30"))).toBe(0);
    expect((await store.findById(r.id))?.status).toBe("reserved");
  });
});

describe("settleMiddleware", () => {
  const appWith = (store: ReservationStore, dbReady = () => true) => {
    const app = express();
    app.use(settleMiddleware(store, () => at("09:30"), dbReady));
    app.get("/ping", ((_req, res) => {
      res.json({ ok: true });
    }) as RequestHandler);
    return app;
  };

  it("settles before the route runs", async () => {
    const r = booking(1, "09:00", "11:00");
    const store = memoryReservationStore({ reservations: [r] });

    await request(appWith(store)).get("/ping").expect(200);

    expect((await store.findById(r.id))?.status).toBe("active");
  });

  it("does not touch the store while the database is down", async () => {
    const r = booking(1, "09:00", "11:00");
    const store = memoryReservationStore({ reservations: [r] });

    await request(appWith(store, () => false))
      .get("/ping")
      .expect(200);

    expect((await store.findById(r.id))?.status).toBe("reserved");
  });

  it("still answers the request when settling fails", async () => {
    const store = {
      ...memoryReservationStore(),
      listDueForSettle: async () => {
        throw new Error("db down");
      },
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await request(appWith(store)).get("/ping").expect(200);

    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

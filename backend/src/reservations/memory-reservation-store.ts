import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import type { ReservationRecord } from "../parks/reservation.types.js";
import {
  BLOCKING_STATUSES,
  windowsOverlap,
  type TimeWindow,
} from "./reservation.rules.js";
import type {
  ParkingLotRecord,
  ParkingSessionRecord,
  ReservationStore,
} from "./reservation.store.js";

type Seed = {
  lots?: ParkingLotRecord[];
  spots?: ParkingSpotRecord[];
  reservations?: ReservationRecord[];
  sessions?: ParkingSessionRecord[];
};

// In-memory ReservationStore for tests. Ids are 24 hex characters like MongoDB ids.
export function memoryReservationStore(seed: Seed = {}): ReservationStore {
  const lots = [...(seed.lots ?? [])];
  const spots = [...(seed.spots ?? [])];
  const reservations = (seed.reservations ?? []).map((r) => ({ ...r }));
  const sessions = (seed.sessions ?? []).map((s) => ({ ...s }));
  let nextId = 1;
  const newId = () => (nextId++).toString(16).padStart(24, "e");

  const blocking = (r: ReservationRecord) =>
    BLOCKING_STATUSES.includes(r.status);
  // Same rule as the MongoDB store (sessionOverlapping): an open session blocks its spot
  // for windows that start by now.
  const sessionBlocks = (
    s: ParkingSessionRecord,
    window: TimeWindow,
    now: Date,
  ) =>
    s.entryTime < window.end &&
    (s.exitTime ? s.exitTime > window.start : window.start <= now);
  const openSessionOf = (r: ReservationRecord) =>
    sessions.find((s) => s.reservationId === r.id && s.exitTime === null);

  return {
    async listLots() {
      return [...lots];
    },
    async findLot(id) {
      return lots.find((lot) => lot.id === id) ?? null;
    },
    async listSpots(lotId) {
      return spots.filter((spot) => spot.lotId === lotId);
    },
    async findOccupiedSpotIds(spotIds, now) {
      const wanted = new Set(spotIds);
      return new Set(
        sessions
          .filter(
            (session) =>
              wanted.has(session.spotId) &&
              session.exitTime === null &&
              session.entryTime <= now,
          )
          .map((session) => session.spotId),
      );
    },
    async findSpot(id) {
      return spots.find((spot) => spot.id === id) ?? null;
    },
    async findSpotsByIds(ids) {
      const wanted = new Set(ids);
      return spots.filter((spot) => wanted.has(spot.id));
    },
    async findBusySpotIds(lotId, window, now) {
      const lotSpotIds = new Set(
        spots.filter((s) => s.lotId === lotId).map((s) => s.id),
      );
      return new Set([
        ...reservations
          .filter(
            (r) =>
              r.lotId === lotId &&
              blocking(r) &&
              windowsOverlap(window, { start: r.startTime, end: r.endTime }),
          )
          .map((r) => r.spotId),
        ...sessions
          .filter(
            (s) => lotSpotIds.has(s.spotId) && sessionBlocks(s, window, now),
          )
          .map((s) => s.spotId),
      ]);
    },
    async createIfFree(input, now) {
      const window = { start: input.startTime, end: input.endTime };
      const taken = reservations.some(
        (r) =>
          blocking(r) &&
          (r.spotId === input.spotId || r.vehicleId === input.vehicleId) &&
          windowsOverlap(window, { start: r.startTime, end: r.endTime }),
      );
      const parked = sessions.some(
        (s) => s.spotId === input.spotId && sessionBlocks(s, window, now),
      );
      if (taken || parked) return null;
      const id = newId();
      const created: ReservationRecord = { id, ...input, status: "reserved" };
      reservations.push(created);
      return { ...created };
    },
    async findClash(booking, now, exceptId) {
      const window = { start: booking.startTime, end: booking.endTime };
      const overlaps = (r: ReservationRecord) =>
        r.id !== exceptId &&
        blocking(r) &&
        windowsOverlap(window, { start: r.startTime, end: r.endTime });
      if (
        reservations.some(
          (r) => overlaps(r) && r.vehicleId === booking.vehicleId,
        )
      ) {
        return "vehicle";
      }
      const spotTaken =
        reservations.some((r) => overlaps(r) && r.spotId === booking.spotId) ||
        sessions.some(
          (s) => s.spotId === booking.spotId && sessionBlocks(s, window, now),
        );
      return spotTaken ? "spot" : null;
    },
    async updateIfFree(read, changes, now) {
      // Like the MongoDB store: only if the reservation is still exactly as the caller read it.
      const id = read.id;
      const reservation = reservations.find((r) => r.id === id);
      if (
        !reservation ||
        reservation.status !== "reserved" ||
        reservation.vehicleId !== read.vehicleId ||
        reservation.spotId !== read.spotId ||
        reservation.startTime.getTime() !== read.startTime.getTime() ||
        reservation.endTime.getTime() !== read.endTime.getTime()
      ) {
        return { ok: false, conflict: "wrong-status" };
      }
      const window = { start: changes.startTime, end: changes.endTime };
      const taken = reservations.some(
        (r) =>
          r.id !== id &&
          blocking(r) &&
          (r.spotId === changes.spotId || r.vehicleId === changes.vehicleId) &&
          windowsOverlap(window, { start: r.startTime, end: r.endTime }),
      );
      const parked = sessions.some(
        (s) => s.spotId === changes.spotId && sessionBlocks(s, window, now),
      );
      if (taken || parked) return { ok: false, conflict: "taken" };
      Object.assign(reservation, changes);
      return { ok: true, value: { ...reservation } };
    },
    async deleteIfUnchanged(read) {
      // Like the MongoDB store: only if the reservation is still exactly as the caller read it.
      const index = reservations.findIndex((r) => r.id === read.id);
      const reservation = reservations[index];
      if (
        !reservation ||
        reservation.status !== read.status ||
        reservation.vehicleId !== read.vehicleId ||
        reservation.spotId !== read.spotId ||
        reservation.startTime.getTime() !== read.startTime.getTime() ||
        reservation.endTime.getTime() !== read.endTime.getTime()
      ) {
        return "changed";
      }
      if (reservation.status === "active" || openSessionOf(reservation)) {
        return "parked";
      }
      reservations.splice(index, 1);
      return "deleted";
    },
    async listByUser(userId) {
      return reservations
        .filter((r) => r.userId === userId)
        .sort((a, b) => b.startTime.getTime() - a.startTime.getTime());
    },
    async listCurrentByUser(userId, now) {
      return reservations
        .filter(
          (reservation) =>
            reservation.userId === userId &&
            (reservation.status === "active" ||
              (reservation.status === "reserved" &&
                reservation.endTime.getTime() > now.getTime())),
        )
        .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
    },
    async findById(id) {
      return reservations.find((r) => r.id === id) ?? null;
    },
    async listAll({ status, lotId, limit, skip }) {
      return reservations
        .filter(
          (r) =>
            (!status || r.status === status) && (!lotId || r.lotId === lotId),
        )
        .sort((a, b) => b.startTime.getTime() - a.startTime.getTime())
        .slice(skip, skip + limit)
        .map((r) => ({ ...r }));
    },
    async countOverlapping(window) {
      return reservations.filter(
        (r) =>
          r.status !== "cancelled" &&
          windowsOverlap(window, { start: r.startTime, end: r.endTime }),
      ).length;
    },
    async listActive() {
      return reservations
        .filter((r) => r.status === "active")
        .map((r) => ({ ...r }));
    },
    async listDueForSettle(now) {
      return reservations
        .filter(
          (r) =>
            (r.status === "reserved" && r.startTime <= now) ||
            (r.status === "active" && r.endTime <= now),
        )
        .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
        .map((r) => ({ ...r }));
    },
    async startParking(id, entryTime) {
      const reservation = reservations.find((r) => r.id === id);
      if (!reservation || reservation.status !== "reserved") {
        return { ok: false, conflict: "wrong-status" };
      }
      // Like the MongoDB store: reuse a session left by an attempt that stopped halfway,
      // otherwise refuse a second open session on the spot or the vehicle.
      let session = openSessionOf(reservation);
      if (!session) {
        const parked = sessions.some(
          (s) =>
            s.exitTime === null &&
            (s.spotId === reservation.spotId ||
              s.vehicleId === reservation.vehicleId),
        );
        if (parked) return { ok: false, conflict: "already-parked" };
        session = {
          id: newId(),
          spotId: reservation.spotId,
          vehicleId: reservation.vehicleId,
          reservationId: reservation.id,
          entryTime,
          exitTime: null,
        };
        sessions.push(session);
      }
      reservation.status = "active";
      return {
        ok: true,
        value: { reservation: { ...reservation }, session: { ...session } },
      };
    },
    async endParking(id, exitTime) {
      const reservation = reservations.find((r) => r.id === id);
      if (!reservation || reservation.status !== "active") {
        return { ok: false, conflict: "wrong-status" };
      }
      const open = openSessionOf(reservation);
      if (open) open.exitTime = exitTime;
      reservation.status = "completed";
      const session = sessions
        .filter((s) => s.reservationId === id)
        .sort((a, b) => b.entryTime.getTime() - a.entryTime.getTime())[0];
      if (!session) {
        throw new Error(
          `Reservation ${id} was active without a parking session`,
        );
      }
      return {
        ok: true,
        value: { reservation: { ...reservation }, session: { ...session } },
      };
    },
  };
}

import { ParkingLotModel } from "../parks/parkingLot.model.js";
import { ParkingSessionModel } from "../parks/parkingSession.model.js";
import { ParkingSpotModel } from "../parks/parkingSpot.model.js";
import { ReservationModel } from "../parks/reservation.model.js";
import type { ParkingLotRecord } from "../reservations/reservation.store.js";
import type { ParkingSessionRecord } from "../reservations/reservation.store.js";
import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import type { ReservationRecord } from "../parks/reservation.types.js";
import { amountDueFor } from "../payments/payment.js";
import { PaymentModel } from "../payments/payment.model.js";
import type { PaymentRecord } from "../payments/payment.store.js";

// US 2: one row per completed or cancelled parking for the caller.
// A completed parking shows its session and the joined spot/lot/payment; a
// cancelled one shows only the reservation's own dates. A broken link never
// fails the list, it renders the missing fields as null.
export type HistoryRecord = {
  reservationId: string;
  sessionId: string | null;
  status: "completed" | "cancelled";
  date: Date;
  entryTime: Date | null;
  exitTime: Date | null;
  spotId: string | null;
  spotNumber: string | null;
  lotId: string | null;
  lotName: string | null;
  amountDue: number | null;
  pricePaid: number;
  paymentStatus: "paid" | "unpaid" | null;
};

export interface HistoryStore {
  listRecords(userId: string): Promise<HistoryRecord[]>;
}

function toSession(doc: {
  _id: unknown;
  spotId: string;
  vehicleId: string;
  reservationId?: string | null;
  entryTime: Date;
  exitTime?: Date | null;
}): ParkingSessionRecord {
  return {
    id: String(doc._id),
    spotId: doc.spotId,
    vehicleId: doc.vehicleId,
    reservationId: doc.reservationId ?? "",
    entryTime: doc.entryTime,
    exitTime: doc.exitTime ?? null,
  };
}

function toSpot(doc: {
  _id: unknown;
  spotNumber: string;
  lotId: string;
  type: ParkingSpotRecord["type"];
  size: ParkingSpotRecord["size"];
  status: ParkingSpotRecord["status"];
}): ParkingSpotRecord {
  return {
    id: String(doc._id),
    spotNumber: doc.spotNumber,
    lotId: doc.lotId,
    type: doc.type,
    size: doc.size,
    status: doc.status,
  };
}

function toLot(doc: {
  _id: unknown;
  name: string;
  address: string;
  totalCapacity: number;
  evCapacity: number;
  disabledCapacity: number;
}): ParkingLotRecord {
  return {
    id: String(doc._id),
    name: doc.name,
    address: doc.address,
    totalCapacity: doc.totalCapacity,
    evCapacity: doc.evCapacity,
    disabledCapacity: doc.disabledCapacity,
  };
}

function toReservation(doc: {
  _id: unknown;
  userId: string;
  vehicleId: string;
  spotId: string;
  lotId: string;
  status: ReservationRecord["status"];
  startTime: Date;
  endTime: Date;
}): ReservationRecord {
  return {
    id: String(doc._id),
    userId: doc.userId,
    vehicleId: doc.vehicleId,
    spotId: doc.spotId,
    lotId: doc.lotId,
    status: doc.status,
    startTime: doc.startTime,
    endTime: doc.endTime,
  };
}

function toPayment(doc: {
  _id: unknown;
  sessionId: string;
  reservationId: string;
  userId: string;
  amountDue: number;
  currency: string;
  status: PaymentRecord["status"];
  attempts: number;
  providerRef?: string | null;
  paidAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): PaymentRecord {
  return {
    id: String(doc._id),
    sessionId: doc.sessionId,
    reservationId: doc.reservationId,
    userId: doc.userId,
    amountDue: doc.amountDue,
    currency: doc.currency,
    status: doc.status,
    attempts: doc.attempts,
    providerRef: doc.providerRef ?? null,
    paidAt: doc.paidAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function representativeSession(
  sessions: ParkingSessionRecord[],
  reservationId: string,
): ParkingSessionRecord | null {
  const matching = sessions.filter((s) => s.reservationId === reservationId);
  if (matching.length === 0) return null;
  return (
    matching
      .sort((a, b) => b.entryTime.getTime() - a.entryTime.getTime())
      .at(0) ?? null
  );
}

function toHistoryRecord(
  reservation: ReservationRecord,
  sessions: ParkingSessionRecord[],
  spots: ParkingSpotRecord[],
  lots: ParkingLotRecord[],
  payments: PaymentRecord[],
): HistoryRecord {
  const session = representativeSession(sessions, reservation.id);
  const spot = session
    ? (spots.find((s) => s.id === session.spotId) ?? null)
    : (spots.find((s) => s.id === reservation.spotId) ?? null);
  const lot = spot
    ? (lots.find((l) => l.id === spot.lotId) ?? null)
    : (lots.find((l) => l.id === reservation.lotId) ?? null);
  const payment = session
    ? (payments.find((p) => p.sessionId === session.id) ?? null)
    : null;

  let amountDue: number | null = null;
  if (payment) {
    amountDue = payment.amountDue;
  } else if (session && session.exitTime) {
    amountDue = amountDueFor(session.entryTime, session.exitTime);
  }

  return {
    reservationId: reservation.id,
    sessionId: session?.id ?? null,
    status: reservation.status as HistoryRecord["status"],
    date: session ? session.entryTime : reservation.startTime,
    entryTime: session?.entryTime ?? null,
    exitTime: session?.exitTime ?? null,
    spotId: spot?.id ?? null,
    spotNumber: spot?.spotNumber ?? null,
    lotId: lot?.id ?? null,
    lotName: lot?.name ?? null,
    amountDue,
    pricePaid: payment?.status === "paid" ? payment.amountDue : 0,
    paymentStatus: payment?.status ?? null,
  };
}

export const mongoHistoryStore: HistoryStore = {
  async listRecords(userId) {
    const reservationDocs = await ReservationModel.find({
      userId,
      status: { $in: ["completed", "cancelled"] },
    }).lean();
    const reservations = reservationDocs.map(toReservation);
    if (reservations.length === 0) return [];

    const sessionDocs = await ParkingSessionModel.find({
      reservationId: { $in: reservations.map((r) => r.id) },
    }).lean();
    const sessions = sessionDocs.map(toSession);

    const spotIds = [
      ...new Set([
        ...reservations.map((r) => r.spotId),
        ...sessions.map((s) => s.spotId),
      ]),
    ];
    const spotDocs = await ParkingSpotModel.find({
      _id: { $in: spotIds },
    }).lean();
    const spots = spotDocs.map(toSpot);

    const lotIds = [...new Set(spots.map((s) => s.lotId))];
    const lotDocs = await ParkingLotModel.find({
      _id: { $in: lotIds },
    }).lean();
    const lots = lotDocs.map(toLot);

    const sessionIds = [...new Set(sessions.map((s) => s.id))];
    const paymentDocs = sessionIds.length
      ? await PaymentModel.find({ sessionId: { $in: sessionIds } }).lean()
      : [];
    const payments = paymentDocs.map(toPayment);

    return reservations
      .map((reservation) =>
        toHistoryRecord(reservation, sessions, spots, lots, payments),
      )
      .sort((a, b) => b.date.getTime() - a.date.getTime());
  },
};

/** In-memory HistoryStore for route tests, without a MongoDB server. */
export function memoryHistoryStore(
  seed: {
    reservations?: ReservationRecord[];
    sessions?: ParkingSessionRecord[];
    spots?: ParkingSpotRecord[];
    lots?: ParkingLotRecord[];
    payments?: PaymentRecord[];
  } = {},
): HistoryStore {
  const reservations = (seed.reservations ?? []).map((r) => ({ ...r }));
  const sessions = (seed.sessions ?? []).map((s) => ({ ...s }));
  const spots = (seed.spots ?? []).map((s) => ({ ...s }));
  const lots = (seed.lots ?? []).map((l) => ({ ...l }));
  const payments = (seed.payments ?? []).map((p) => ({ ...p }));

  return {
    async listRecords(userId) {
      return reservations
        .filter(
          (r) =>
            r.userId === userId &&
            (r.status === "completed" || r.status === "cancelled"),
        )
        .map((reservation) =>
          toHistoryRecord(reservation, sessions, spots, lots, payments),
        )
        .sort((a, b) => b.date.getTime() - a.date.getTime());
    },
  };
}

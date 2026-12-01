import mongoose from "mongoose";
import { ParkingSessionModel } from "../parks/parkingSession.model.js";
import type { ParkingSessionRecord } from "../reservations/reservation.store.js";

/**
 * Session lookup for payments (US 9). The reservation store does not expose
 * sessions, and US 3 owns the model, so this stays a read-only, small surface
 * rather than extending that shared interface.
 */
export interface SessionStore {
  findById(id: string): Promise<ParkingSessionRecord | null>;
  findByIds(ids: string[]): Promise<ParkingSessionRecord[]>;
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

export const mongoSessionStore: SessionStore = {
  async findById(id) {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await ParkingSessionModel.findById(id).lean();
    return doc ? toSession(doc) : null;
  },
  async findByIds(ids) {
    const valid = [...new Set(ids)].filter((id) =>
      mongoose.isValidObjectId(id),
    );
    if (valid.length === 0) return [];
    const docs = await ParkingSessionModel.find({ _id: { $in: valid } }).lean();
    return docs.map(toSession);
  },
};

/** In-memory SessionStore for route tests, without a MongoDB server. */
export function memorySessionStore(
  seed: {
    sessions?: ParkingSessionRecord[];
  } = {},
): SessionStore {
  const sessions = (seed.sessions ?? []).map((session) => ({ ...session }));
  return {
    async findById(id) {
      const session = sessions.find((s) => s.id === id);
      return session ? { ...session } : null;
    },
    async findByIds(ids) {
      const wanted = new Set(ids);
      return sessions.filter((s) => wanted.has(s.id)).map((s) => ({ ...s }));
    },
  };
}

import mongoose from "mongoose";
import { PaymentModel, type PaymentStatus } from "./payment.model.js";

export type PaymentRecord = {
  id: string;
  sessionId: string;
  reservationId: string;
  userId: string;
  amountDue: number;
  currency: string;
  status: PaymentStatus;
  attempts: number;
  providerRef: string | null;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

// What a new charge needs. amountDue is computed by the caller (US 9).
export type NewPayment = {
  sessionId: string;
  reservationId: string;
  userId: string;
  amountDue: number;
  currency: string;
};

export interface PaymentStore {
  findBySessionId(sessionId: string): Promise<PaymentRecord | null>;
  findBySessionIds(sessionIds: string[]): Promise<PaymentRecord[]>;
  /**
   * Returns the payment for the session, creating it as unpaid if none exists.
   * Safe when two pay requests race: at least one of them wins the unique
   * sessionId constraint and the other sees the row they both want.
   */
  ensure(input: NewPayment): Promise<PaymentRecord>;
  /** Marks an unpaid payment paid. Returns null when it is already paid. */
  markPaid(
    id: string,
    providerRef: string,
    at: Date,
  ): Promise<PaymentRecord | null>;
  /** Adds one attempt to an unpaid payment. Returns null when already paid. */
  markFailedAttempt(id: string, at: Date): Promise<PaymentRecord | null>;
}

function toRecord(doc: {
  _id: unknown;
  sessionId: string;
  reservationId: string;
  userId: string;
  amountDue: number;
  currency: string;
  status: string;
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
    status: doc.status as PaymentStatus,
    attempts: doc.attempts,
    providerRef: doc.providerRef ?? null,
    paidAt: doc.paidAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const mongoPaymentStore: PaymentStore = {
  async findBySessionId(sessionId) {
    const doc = await PaymentModel.findOne({ sessionId }).lean();
    return doc ? toRecord(doc) : null;
  },
  async findBySessionIds(sessionIds) {
    if (sessionIds.length === 0) return [];
    const docs = await PaymentModel.find({
      sessionId: { $in: sessionIds },
    }).lean();
    return docs.map(toRecord);
  },
  async ensure(input) {
    const existing = await PaymentModel.findOne({
      sessionId: input.sessionId,
    }).lean();
    if (existing) return toRecord(existing);
    try {
      const doc = await PaymentModel.create({
        ...input,
        status: "unpaid",
        attempts: 0,
      });
      return toRecord(doc.toObject());
    } catch (error) {
      // A racing request created the same payment; read what it wrote.
      if ((error as { code?: number }).code === 11000) {
        const doc = await PaymentModel.findOne({
          sessionId: input.sessionId,
        }).lean();
        if (!doc) throw error;
        return toRecord(doc);
      }
      throw error;
    }
  },
  async markPaid(id, providerRef, at) {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await PaymentModel.findOneAndUpdate(
      { _id: id, status: "unpaid" },
      { status: "paid", providerRef, paidAt: at, $inc: { attempts: 1 } },
      { new: true },
    ).lean();
    return doc ? toRecord(doc) : null;
  },
  async markFailedAttempt(id, at) {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await PaymentModel.findOneAndUpdate(
      { _id: id, status: "unpaid" },
      { $inc: { attempts: 1 }, updatedAt: at },
      { new: true },
    ).lean();
    return doc ? toRecord(doc) : null;
  },
};

/** In-memory PaymentStore for route tests, without a MongoDB server. */
export function memoryPaymentStore(
  seed: {
    payments?: PaymentRecord[];
  } = {},
): PaymentStore {
  const payments = (seed.payments ?? []).map((payment) => ({ ...payment }));
  let nextId = 1;
  const newId = () => (nextId++).toString(16).padStart(24, "e");

  return {
    async findBySessionId(sessionId) {
      const payment = payments.find((p) => p.sessionId === sessionId);
      return payment ? { ...payment } : null;
    },
    async findBySessionIds(sessionIds) {
      const wanted = new Set(sessionIds);
      return payments
        .filter((p) => wanted.has(p.sessionId))
        .map((p) => ({ ...p }));
    },
    async ensure(input) {
      const existing = payments.find((p) => p.sessionId === input.sessionId);
      if (existing) return { ...existing };
      const now = new Date();
      const record: PaymentRecord = {
        id: newId(),
        sessionId: input.sessionId,
        reservationId: input.reservationId,
        userId: input.userId,
        amountDue: input.amountDue,
        currency: input.currency,
        status: "unpaid",
        attempts: 0,
        providerRef: null,
        paidAt: null,
        createdAt: now,
        updatedAt: now,
      };
      payments.push(record);
      return { ...record };
    },
    async markPaid(id, providerRef, at) {
      const payment = payments.find((p) => p.id === id);
      if (!payment || payment.status !== "unpaid") return null;
      payment.status = "paid";
      payment.providerRef = providerRef;
      payment.paidAt = at;
      payment.attempts += 1;
      payment.updatedAt = at;
      return { ...payment };
    },
    async markFailedAttempt(id, at) {
      const payment = payments.find((p) => p.id === id);
      if (!payment || payment.status !== "unpaid") return null;
      payment.attempts += 1;
      payment.updatedAt = at;
      return { ...payment };
    },
  };
}

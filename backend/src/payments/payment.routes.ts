import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  mongoReservationStore,
  type ParkingSessionRecord,
  type ReservationStore,
} from "../reservations/reservation.store.js";
import type { ReservationRecord } from "../parks/reservation.types.js";
import { amountDueFor, PAYMENT_CURRENCY } from "./payment.js";
import {
  mongoPaymentStore,
  type PaymentRecord,
  type PaymentStore,
} from "./payment.store.js";
import {
  mockPaymentProvider,
  type MockPaymentOutcome,
  type PaymentProvider,
} from "./payment.provider.js";
import { mongoSessionStore } from "./session.store.js";
import type { SessionStore } from "./session.store.js";

const ID_PATTERN = /^[a-fA-F0-9]{24}$/;

export type PaymentDeps = {
  store: PaymentStore;
  sessions: SessionStore;
  reservations: ReservationStore;
  provider: PaymentProvider;
  now: () => Date;
};

const defaults: PaymentDeps = {
  store: mongoPaymentStore,
  sessions: mongoSessionStore,
  reservations: mongoReservationStore,
  provider: mockPaymentProvider(),
  now: () => new Date(),
};

/** Mounted at /api/payments. Needs requireAuth in front. */
export function createPaymentRouter(deps: Partial<PaymentDeps> = {}): Router {
  const { store, sessions, reservations, provider, now } = {
    ...defaults,
    ...deps,
  };
  const router = Router();

  function readId(value: unknown): string | null {
    return typeof value === "string" && ID_PATTERN.test(value) ? value : null;
  }

  // Loads the session and its owning reservation, or sends the error and
  // returns null. Only the owner can see or pay a session.
  async function load(
    req: Request,
    res: Response,
  ): Promise<{
    session: ParkingSessionRecord;
    reservation: ReservationRecord;
  } | null> {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: "Not signed in" });
      return null;
    }
    const sessionId = readId(req.params.sessionId);
    if (!sessionId) {
      res.status(400).json({ error: "Invalid parking session id" });
      return null;
    }
    const session = await sessions.findById(sessionId);
    const reservationId = session?.reservationId;
    if (!session || !reservationId || !ID_PATTERN.test(reservationId)) {
      res.status(404).json({ error: "Parking session not found" });
      return null;
    }
    const reservation = await reservations.findById(reservationId);
    if (!reservation) {
      res.status(404).json({ error: "Parking session not found" });
      return null;
    }
    if (reservation.userId !== user.id) {
      res.status(403).json({ error: "You can only pay for your own session" });
      return null;
    }
    return { session, reservation };
  }

  async function chargeView(
    session: ParkingSessionRecord,
    reservation: ReservationRecord,
    payment: PaymentRecord | null,
  ) {
    const [lot, spot] = await Promise.all([
      reservations.findLot(reservation.lotId),
      reservations.findSpot(session.spotId),
    ]);
    return {
      sessionId: session.id,
      reservationId: reservation.id,
      lot: lot ? { id: lot.id, name: lot.name } : null,
      spot: spot ? { id: spot.id, spotNumber: spot.spotNumber } : null,
      entryTime: session.entryTime,
      exitTime: session.exitTime,
      amountDue:
        payment?.amountDue ??
        (session.exitTime
          ? amountDueFor(session.entryTime, session.exitTime)
          : 0),
      currency: PAYMENT_CURRENCY,
      status: payment?.status ?? "unpaid",
      attempts: payment?.attempts ?? 0,
      providerRef: payment?.providerRef ?? null,
      paidAt: payment?.paidAt ?? null,
    };
  }

  // Completed session: what the user pays for, and what they already paid.
  router.get(
    "/sessions/:sessionId",
    handle(async (req, res) => {
      const loaded = await load(req, res);
      if (!loaded) return;
      const { session, reservation } = loaded;
      if (!session.exitTime) {
        res.status(409).json({ error: "Only a completed session can be paid" });
        return;
      }
      const payment = await store.findBySessionId(session.id);
      res.json(await chargeView(session, reservation, payment));
    }),
  );

  // US 9: pay for a completed session. The mock provider is asked to produce
  // the outcome the client names, so the demo and the tests can walk both.
  router.post(
    "/sessions/:sessionId/pay",
    handle(async (req, res) => {
      const loaded = await load(req, res);
      if (!loaded) return;
      const { session, reservation } = loaded;
      if (!session.exitTime) {
        res.status(409).json({ error: "Only a completed session can be paid" });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const outcome = body.outcome;
      if (
        outcome !== "success" &&
        outcome !== "failure" &&
        outcome !== "cancel"
      ) {
        res.status(400).json({
          error: "Send outcome as success, failure or cancel",
        });
        return;
      }

      const at = now();
      const payment = await store.ensure({
        sessionId: session.id,
        reservationId: reservation.id,
        userId: reservation.userId,
        amountDue: amountDueFor(session.entryTime, session.exitTime),
        currency: PAYMENT_CURRENCY,
      });
      if (payment.status === "paid") {
        res.status(409).json({ error: "This session is already paid" });
        return;
      }

      const result = await provider.pay({
        outcome: outcome as MockPaymentOutcome,
        amount: payment.amountDue,
        currency: payment.currency,
      });
      if (result.paid) {
        const paid = await store.markPaid(payment.id, result.providerRef, at);
        if (!paid) {
          res.status(409).json({ error: "This session is already paid" });
          return;
        }
        res.json({
          ...(await chargeView(session, reservation, paid)),
          outcome: "success",
        });
        return;
      }
      const failed = await store.markFailedAttempt(payment.id, at);
      if (!failed) {
        res.status(409).json({ error: "This session is already paid" });
        return;
      }
      res.json({
        ...(await chargeView(session, reservation, failed)),
        outcome,
        error: result.error,
      });
    }),
  );

  return router;
}

// Unexpected errors go to the app's JSON error handler.
function handle(
  action: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req, res, next: NextFunction) => {
    action(req, res).catch(next);
  };
}

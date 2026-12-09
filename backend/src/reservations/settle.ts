import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ReservationStore } from "./reservation.store.js";

/**
 * Parking starts and ends by itself with the booking: at `startTime` the car is parked, at
 * `endTime` it leaves and the amount is due (US 3, US 9). There is no background worker on
 * Vercel, so this catches up whenever someone reads parking data (see settleMiddleware).
 *
 * - A `reserved` booking whose window has begun becomes `active`, entry at its `startTime`.
 * - An `active` or fully elapsed booking whose window has ended becomes `completed`, exit at its `endTime`.
 *
 * Ending comes first so a spot freed by an earlier booking can be taken by the next one.
 * A booking that cannot be moved (another request got there first, or the spot is still held)
 * is skipped and retried on the next read. Returns how many reservations were moved.
 */
export async function settleDueParkings(
  store: ReservationStore,
  now: Date,
): Promise<number> {
  const due = await store.listDueForSettle(now);
  let moved = 0;
  const ended = due.filter((r) => r.endTime <= now);
  const started = due.filter((r) => r.endTime > now);

  for (const reservation of ended) {
    if (reservation.status === "reserved") {
      const start = await store.startParking(
        reservation.id,
        reservation.startTime,
      );
      if (!start.ok) continue;
    }
    const end = await store.endParking(reservation.id, reservation.endTime);
    if (end.ok) moved += 1;
  }
  for (const reservation of started) {
    const start = await store.startParking(
      reservation.id,
      reservation.startTime,
    );
    if (start.ok) moved += 1;
  }
  return moved;
}

/**
 * Settles due parkings before the request is handled, so every screen sees them started or
 * ended. Skipped while the database is down. A failure is logged and never fails the request.
 */
export function settleMiddleware(
  store: ReservationStore,
  now: () => Date,
  dbReady: () => boolean,
): RequestHandler {
  return (_req: Request, _res: Response, next: NextFunction) => {
    if (!dbReady()) {
      next();
      return;
    }
    settleDueParkings(store, now())
      .catch((error: unknown) => {
        console.error("Could not settle due parkings", error);
      })
      .finally(next);
  };
}

import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import type { TimeWindow } from "./reservation.rules.js";
import type { ReservationStore } from "./reservation.store.js";

export type SpotState = "free" | "reserved" | "occupied";

/** Every spot of the lot with its state for the window: occupied (car parked now), reserved (held in the window) or free. */
export async function spotStates(
  store: ReservationStore,
  lotId: string,
  window: TimeWindow,
  now: Date,
): Promise<{ spot: ParkingSpotRecord; state: SpotState }[]> {
  const spots = await store.listSpots(lotId);
  const [busy, occupied] = await Promise.all([
    store.findBusySpotIds(lotId, window, now),
    store.findOccupiedSpotIds(
      spots.map((spot) => spot.id),
      now,
    ),
  ]);
  return spots.map((spot) => ({
    spot,
    state:
      spot.status === "occupied" || occupied.has(spot.id)
        ? "occupied"
        : spot.status === "reserved" || busy.has(spot.id)
          ? "reserved"
          : "free",
  }));
}

/** The window "right now" used for the current state of a lot. */
export function nowWindow(now: Date): TimeWindow {
  return { start: now, end: new Date(now.getTime() + 60 * 1000) };
}

// Stores the session entryTime from POST /api/reservations/:id/start per
// reservation id so the "Parked for" timer survives navigation and reload.
// GET /api/reservations/active does not return entryTime (docs/api/reservations.md).
const ENTRY_KEY_PREFIX = "gate-parking:entry:";

function entryKey(reservationId: string): string {
  return `${ENTRY_KEY_PREFIX}${reservationId}`;
}

function isValidIsoDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    !Number.isNaN(Date.parse(value))
  );
}

export function getParkingEntryTime(reservationId: string): string | null {
  try {
    const raw = localStorage.getItem(entryKey(reservationId));
    return isValidIsoDate(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function setParkingEntryTime(
  reservationId: string,
  entryTime: string,
): void {
  if (!isValidIsoDate(entryTime)) return;
  try {
    localStorage.setItem(entryKey(reservationId), entryTime);
  } catch {
    // Storage can be blocked (private mode); the timer is simply omitted.
  }
}

export function removeParkingEntryTime(reservationId: string): void {
  try {
    localStorage.removeItem(entryKey(reservationId));
  } catch {
    // Ignore blocked storage.
  }
}

/** Removes stored entry times for reservations that are no longer active. */
export function pruneParkingEntryTimes(activeIds: Iterable<string>): void {
  const active = new Set(activeIds);
  try {
    const staleKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(ENTRY_KEY_PREFIX)) continue;
      const reservationId = key.slice(ENTRY_KEY_PREFIX.length);
      if (!active.has(reservationId)) {
        staleKeys.push(key);
      }
    }
    for (const key of staleKeys) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore blocked storage.
  }
}

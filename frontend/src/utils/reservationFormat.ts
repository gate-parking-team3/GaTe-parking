import type { Reservation, ReservationStatus } from "../types/reservation";

// Status labels and pill colours from docs/design-system.md.
export const statusPills: Record<ReservationStatus, [string, string]> = {
  reserved: ["Booked", "pill blue"],
  active: ["Parked", "pill green"],
  completed: ["Done", "pill gray"],
  cancelled: ["Cancelled", "pill gray"],
};

function formatClock(date: Date): string {
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "Mon 16 Nov, 09:00–17:00"; the end is left out when it is not known. */
export function formatWindow(startTime: string, endTime?: string | null) {
  const start = new Date(startTime);
  const day = start.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const range = endTime
    ? `${formatClock(start)}–${formatClock(new Date(endTime))}`
    : formatClock(start);
  return `${day}, ${range}`;
}

export function formatCzk(amount: number): string {
  return `${amount.toLocaleString("en-GB")} Kč`;
}

// US 3: start is allowed only while reserved and inside [startTime, endTime).
export function canStartParking(
  reservation: Pick<Reservation, "status" | "startTime" | "endTime">,
  now: Date = new Date(),
): boolean {
  if (reservation.status !== "reserved") return false;
  const at = now.getTime();
  return (
    at >= new Date(reservation.startTime).getTime() &&
    at < new Date(reservation.endTime).getTime()
  );
}

export function startWindowHint(
  startTime: string,
  endTime: string,
  now: Date = new Date(),
): string {
  const start = new Date(startTime);
  const end = new Date(endTime);
  if (now.getTime() >= end.getTime()) return "Booking window has ended";
  const time = formatClock(start);
  if (start.toDateString() === now.toDateString()) {
    return `Starts automatically at ${time}`;
  }
  const day = start.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  return `Starts automatically at ${time}, ${day}`;
}

export function formatElapsed(
  entryTime: string,
  now: Date = new Date(),
): string {
  const mins = Math.max(
    0,
    Math.floor((now.getTime() - new Date(entryTime).getTime()) / 60000),
  );
  const hours = Math.floor(mins / 60);
  const rem = String(mins % 60).padStart(2, "0");
  return `${hours} h ${rem} min`;
}

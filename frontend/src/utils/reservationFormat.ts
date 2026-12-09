import type { ReservationStatus } from "../types/reservation";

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

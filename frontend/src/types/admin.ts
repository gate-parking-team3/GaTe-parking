import type { ReservationStatus } from "./reservation";

export interface OverviewLot {
  id: string;
  name: string;
  total: number;
  free: number;
  reserved: number;
  occupied: number;
  evFree: number;
}

export type AttentionType =
  "pending_account" | "pending_permit" | "overdue_parking";

export interface AttentionItem {
  type: AttentionType;
  message: string;
  refId: string;
}

// GET /api/admin/overview
export interface AdminOverview {
  now: string;
  totals: {
    spots: number;
    free: number;
    reserved: number;
    occupied: number;
    evFree: number;
  };
  perLot: OverviewLot[];
  todayBookings: number;
  parkedNow: number;
  attention: AttentionItem[];
}

// One row of GET /api/admin/reservations; linked records can be null.
export interface AdminReservation {
  id: string;
  status: ReservationStatus;
  startTime: string;
  endTime: string;
  userId: string;
  vehicleId: string;
  spotId: string;
  lotId: string;
  user: { id: string; name: string; email: string } | null;
  vehicle: { licensePlate: string; brand: string; model: string } | null;
  spot: { spotNumber: string } | null;
  lot: { id: string; name: string } | null;
}

export interface AdminReservationQuery {
  status?: ReservationStatus;
  lotId?: string;
  limit?: number;
  skip?: number;
}

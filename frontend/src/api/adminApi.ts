import type {
  AdminOverview,
  AdminReservation,
  AdminReservationQuery,
} from "../types/admin";
import type { AuditLogEntry } from "../types/audit";
import type { CreateSpotInput, ParkingLot, ParkingSpot } from "../types/spot";
import type { Vehicle } from "../types/vehicle";
import { apiClient } from "./client";

export const adminApi = {
  listLots: () => apiClient.get<ParkingLot[]>("/lots"),
  listSpots: (lotId?: string) =>
    apiClient.get<{ spots: ParkingSpot[] }>(
      lotId
        ? `/admin/spots?lotId=${encodeURIComponent(lotId)}`
        : "/admin/spots",
    ),
  createSpot: (spot: CreateSpotInput) =>
    apiClient.post<{ spot: ParkingSpot }>("/admin/spots", spot),
  overview: () => apiClient.get<AdminOverview>("/admin/overview"),
  listReservations: (query: AdminReservationQuery = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== "") params.set(key, String(value));
    }
    const qs = params.toString();
    return apiClient.get<AdminReservation[]>(
      qs ? `/admin/reservations?${qs}` : "/admin/reservations",
    );
  },
  listEmployeeVehicles: (userId: string) =>
    apiClient.get<Vehicle[]>(
      `/admin/employees/${encodeURIComponent(userId)}/vehicles`,
    ),
  listAuditLogs: () =>
    apiClient.get<{ logs: AuditLogEntry[] }>("/admin/audit-logs"),
};

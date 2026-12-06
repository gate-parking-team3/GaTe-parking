import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  RESERVATION_STATUSES,
  type ReservationStatus,
} from "../parks/reservation.types.js";
import {
  mongoReservationStore,
  type ReservationStore,
} from "../reservations/reservation.store.js";
import { mongoPermitStore, type PermitStore } from "../permits/permit.store.js";
import { nowWindow, spotStates } from "../reservations/spot-state.js";
import type { UserStore } from "../users/user.js";
import {
  mongoVehicleRepository,
  type VehicleRepository,
} from "../vehicles/vehicle.repository.js";

const ID_PATTERN = /^[a-fA-F0-9]{24}$/;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

type Deps = {
  store: ReservationStore;
  vehicles: VehicleRepository;
  users: UserStore;
  permits: Pick<PermitStore, "list">;
  now: () => Date;
};

const defaults = {
  store: mongoReservationStore,
  vehicles: mongoVehicleRepository,
  permits: mongoPermitStore,
  now: () => new Date(),
};

/** Mounted at /api/admin/reservations. Needs requireAuth and requireRole("admin") in front. */
export function createAdminReservationsRouter(
  deps: Pick<Deps, "users"> & Partial<Deps>,
): Router {
  const { store, vehicles, users } = { ...defaults, ...deps };
  const router = Router();

  router.get(
    "/",
    handle(async (req, res) => {
      const { status, lotId } = req.query;
      if (
        status !== undefined &&
        !RESERVATION_STATUSES.includes(status as ReservationStatus)
      ) {
        res.status(400).json({
          error: `status must be one of: ${RESERVATION_STATUSES.join(", ")}`,
        });
        return;
      }
      if (
        lotId !== undefined &&
        !(typeof lotId === "string" && ID_PATTERN.test(lotId))
      ) {
        res.status(400).json({ error: "Invalid parking lot id" });
        return;
      }
      const limit = readInt(req.query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
      const skip = readInt(req.query.skip, 0, 0, Number.MAX_SAFE_INTEGER);
      if (limit === null || skip === null) {
        res.status(400).json({
          error: `limit must be 1-${MAX_LIMIT} and skip a non-negative integer`,
        });
        return;
      }

      const reservations = await store.listAll({
        status: status as ReservationStatus | undefined,
        lotId: lotId as string | undefined,
        limit,
        skip,
      });
      const unique = (ids: string[]) => [...new Set(ids)];
      const [userList, vehicleList, spotList, lotList] = await Promise.all([
        Promise.all(
          unique(reservations.map((r) => r.userId)).map((id) =>
            users.findById(id),
          ),
        ),
        Promise.all(
          unique(reservations.map((r) => r.vehicleId)).map((id) =>
            ID_PATTERN.test(id) ? vehicles.findById(id) : null,
          ),
        ),
        store.findSpotsByIds(reservations.map((r) => r.spotId)),
        store.listLots(),
      ]);
      const userById = new Map(userList.flatMap((u) => (u ? [[u.id, u]] : [])));
      const vehicleById = new Map(
        vehicleList.flatMap((v) => (v ? [[v.id, v]] : [])),
      );
      const spotById = new Map(spotList.map((s) => [s.id, s]));
      const lotById = new Map(lotList.map((l) => [l.id, l]));

      res.json(
        reservations.map((r) => {
          const user = userById.get(r.userId);
          const vehicle = vehicleById.get(r.vehicleId);
          const spot = spotById.get(r.spotId);
          const lot = lotById.get(r.lotId);
          return {
            id: r.id,
            status: r.status,
            startTime: r.startTime,
            endTime: r.endTime,
            userId: r.userId,
            vehicleId: r.vehicleId,
            spotId: r.spotId,
            lotId: r.lotId,
            user: user
              ? { id: user.id, name: user.name, email: user.email }
              : null,
            vehicle: vehicle
              ? {
                  licensePlate: vehicle.licensePlate,
                  brand: vehicle.brand,
                  model: vehicle.model,
                }
              : null,
            spot: spot ? { spotNumber: spot.spotNumber } : null,
            lot: lot ? { id: lot.id, name: lot.name } : null,
          };
        }),
      );
    }),
  );

  return router;
}

type AttentionItem = {
  type: "pending_account" | "pending_permit" | "overdue_parking";
  message: string;
  refId: string;
};

/** Mounted at /api/admin/overview. Needs requireAuth and requireRole("admin") in front. */
export function createAdminOverviewRouter(
  deps: Pick<Deps, "users"> & Partial<Deps>,
): Router {
  const { store, users, permits, now } = { ...defaults, ...deps };
  const router = Router();

  router.get(
    "/",
    handle(async (_req, res) => {
      const at = now();
      const dayStart = new Date(at);
      dayStart.setUTCHours(0, 0, 0, 0);
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

      const lots = await store.listLots();
      const perLot = await Promise.all(
        lots.map(async (lot) => {
          const states = await spotStates(store, lot.id, nowWindow(at), at);
          const count = (state: string) =>
            states.filter((s) => s.state === state).length;
          return {
            id: lot.id,
            name: lot.name,
            total: states.length,
            free: count("free"),
            reserved: count("reserved"),
            occupied: count("occupied"),
            evFree: states.filter(
              (s) => s.state === "free" && s.spot.type === "ev",
            ).length,
          };
        }),
      );
      const sum = (
        key: "total" | "free" | "reserved" | "occupied" | "evFree",
      ) => perLot.reduce((total, lot) => total + lot[key], 0);

      const [todayBookings, active, allUsers, permitList] = await Promise.all([
        store.countOverlapping({ start: dayStart, end: dayEnd }),
        store.listActive(),
        users.list(),
        permits.list(),
      ]);
      const overdue = active.filter((r) => r.endTime < at);
      const overdueSpots = new Map(
        (await store.findSpotsByIds(overdue.map((r) => r.spotId))).map((s) => [
          s.id,
          s,
        ]),
      );

      const userNames = new Map(allUsers.map((u) => [u.id, u.name]));
      const attention: AttentionItem[] = [
        ...allUsers
          .filter((u) => u.status === "pending")
          .map((u) => ({
            type: "pending_account" as const,
            message: `${u.name} (${u.email}) is waiting for approval`,
            refId: u.id,
          })),
        ...permitList
          .filter((p) => p.status === "pending")
          .map((p) => ({
            type: "pending_permit" as const,
            message: `${userNames.get(p.userId) ?? "A user"} submitted permit ${p.number} for review`,
            refId: p.userId,
          })),
        ...overdue.map((r) => ({
          type: "overdue_parking" as const,
          message: `Spot ${overdueSpots.get(r.spotId)?.spotNumber ?? "?"} is still occupied after the reservation ended at ${r.endTime.toISOString()}`,
          refId: r.id,
        })),
      ];

      res.json({
        now: at,
        totals: {
          spots: sum("total"),
          free: sum("free"),
          reserved: sum("reserved"),
          occupied: sum("occupied"),
          evFree: sum("evFree"),
        },
        perLot,
        todayBookings,
        parkedNow: active.length,
        attention,
      });
    }),
  );

  return router;
}

/** Reads an optional integer query value. Returns null when present but invalid or out of range. */
function readInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number | null {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

function handle(
  action: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req, res, next: NextFunction) => {
    action(req, res).catch(next);
  };
}

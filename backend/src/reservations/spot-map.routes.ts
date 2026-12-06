import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import {
  mongoVehicleRepository,
  type VehicleRepository,
} from "../vehicles/vehicle.repository.js";
import type { VehicleRecord } from "../vehicles/vehicle.types.js";
import { parseTimeWindow, spotSuitsVehicle } from "./reservation.rules.js";
import { isEntitled } from "../permits/permit.js";
import { mongoPermitStore, type PermitStore } from "../permits/permit.store.js";
import { nowWindow, spotStates, type SpotState } from "./spot-state.js";
import {
  mongoReservationStore,
  type ReservationStore,
} from "./reservation.store.js";

const ID_PATTERN = /^[a-fA-F0-9]{24}$/;

export type SpotReason = "taken" | "ev_only" | "too_small" | "permit_needed";

type Deps = {
  store: ReservationStore;
  vehicles: VehicleRepository;
  permits: Pick<PermitStore, "get">;
  now: () => Date;
};

const defaults: Deps = {
  store: mongoReservationStore,
  vehicles: mongoVehicleRepository,
  permits: mongoPermitStore,
  now: () => new Date(),
};

/** Mounted at /api/lots, before the lot router. Needs requireAuth in front. */
export function createSpotMapRouter(deps: Partial<Deps> = {}): Router {
  const { store, vehicles, permits, now } = { ...defaults, ...deps };
  const router = Router();

  // Spot map: all spots of the lot with their state and whether they suit the vehicle in the window.
  router.get(
    "/:lotId/spots",
    handle(async (req, res) => {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: "Not signed in" });
        return;
      }
      const lotId = readId(req.params.lotId);
      if (!lotId) {
        res.status(400).json({ error: "Invalid parking lot id" });
        return;
      }
      const { start, end, vehicleId } = req.query;
      if ((start === undefined) !== (end === undefined)) {
        res.status(400).json({ error: "Send both start and end, or neither" });
        return;
      }
      const at = now();
      let window = nowWindow(at);
      if (start !== undefined) {
        const parsed = parseTimeWindow(start, end, at);
        if (!parsed.ok) {
          res.status(400).json({ error: parsed.error });
          return;
        }
        window = parsed.value;
      }
      let vehicle: VehicleRecord | null = null;
      if (vehicleId !== undefined) {
        const vid = readId(vehicleId);
        if (!vid) {
          res.status(400).json({ error: "Invalid vehicle id" });
          return;
        }
        vehicle = await vehicles.findById(vid);
        if (!vehicle || vehicle.userId !== user.id) {
          res.status(404).json({ error: "Vehicle not found" });
          return;
        }
      }
      if (!(await store.findLot(lotId))) {
        res.status(404).json({ error: "Parking lot not found" });
        return;
      }

      const [entitled, states] = await Promise.all([
        permits.get(user.id).then((permit) => isEntitled(permit, at)),
        spotStates(store, lotId, window, at),
      ]);
      res.json(
        states.map(({ spot, state }) => {
          const reason = spotReason(spot, state, vehicle, entitled);
          return {
            id: spot.id,
            spotNumber: spot.spotNumber,
            lotId: spot.lotId,
            type: spot.type,
            size: spot.size,
            state,
            available: reason === null,
            reason,
          };
        }),
      );
    }),
  );

  return router;
}

function spotReason(
  spot: ParkingSpotRecord,
  state: SpotState,
  vehicle: VehicleRecord | null,
  entitled: boolean,
): SpotReason | null {
  if (state !== "free") return "taken";
  if (spot.type === "disabled" && !entitled) return "permit_needed";
  if (!vehicle) return null;
  if (spot.type === "ev" && vehicle.engineType !== "electric") {
    return "ev_only";
  }
  if (!spotSuitsVehicle(spot, vehicle, { disabledAllowed: entitled })) {
    return "too_small";
  }
  return null;
}

function readId(value: unknown): string | null {
  return typeof value === "string" && ID_PATTERN.test(value) ? value : null;
}

function handle(
  action: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req, res, next: NextFunction) => {
    action(req, res).catch(next);
  };
}

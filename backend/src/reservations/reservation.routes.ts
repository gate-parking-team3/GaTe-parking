import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  mongoVehicleRepository,
  type VehicleRepository,
} from "../vehicles/vehicle.repository.js";
import { parseTimeWindow, spotSuitsVehicle } from "./reservation.rules.js";
import {
  mongoReservationStore,
  type BookingClash,
  type ParkingOutcome,
  type ReservationStore,
} from "./reservation.store.js";
import type { ParkingSpotRecord } from "../parks/parkingSpot.types.js";
import type { ReservationRecord } from "../parks/reservation.types.js";
import type { VehicleRecord } from "../vehicles/vehicle.types.js";
import { notifyReservationDeleted } from "../notifications/notification.worker.js";
import { isEntitled } from "../permits/permit.js";
import type { PermitStore } from "../permits/permit.store.js";

const ID_PATTERN = /^[a-fA-F0-9]{24}$/;

type Deps = {
  store: ReservationStore;
  vehicles: VehicleRepository;
  now: () => Date;
  // US 8: tells the owner that their reservation was deleted.
  onDeleted: (reservation: ReservationRecord) => Promise<void>;
  // Disabled-parking permits. The default grants nobody access to disabled spots.
  permits: Pick<PermitStore, "get">;
};

const defaults: Deps = {
  permits: { get: async () => null },
  store: mongoReservationStore,
  vehicles: mongoVehicleRepository,
  now: () => new Date(),
  onDeleted: (reservation) => notifyReservationDeleted(reservation),
};

// Disabled spots are only for users with an approved, unexpired permit.
// Looks the permit up only when a disabled spot is actually in play.
async function entitledToDisabled(
  permits: Pick<PermitStore, "get">,
  userId: string,
  at: Date,
): Promise<boolean> {
  return isEntitled(await permits.get(userId), at);
}

/** Mounted at /api/lots. Needs requireAuth in front. */
export function createLotRouter(deps: Partial<Deps> = {}): Router {
  const { store, vehicles, now, permits } = { ...defaults, ...deps };
  const router = Router();

  router.get(
    "/",
    handle(async (_req, res) => {
      const at = now();
      const lots = await store.listLots();
      res.json(
        await Promise.all(
          lots.map(async (lot) => {
            const availability = await lotAvailability(store, lot.id, at);
            return {
              ...lot,
              availability: availability.counts,
              evAvailable: availability.evAvailable,
            };
          }),
        ),
      );
    }),
  );

  router.get(
    "/:lotId",
    handle(async (req, res) => {
      const lotId = readId(req.params.lotId);
      if (!lotId) {
        res.status(400).json({ error: "Invalid parking lot id" });
        return;
      }
      const lot = await store.findLot(lotId);
      if (!lot) {
        res.status(404).json({ error: "Parking lot not found" });
        return;
      }
      const availability = await lotAvailability(store, lotId, now());
      res.json({
        ...lot,
        availability: availability.counts,
        evAvailable: availability.evAvailable,
        spots: availability.spots,
      });
    }),
  );

  // US 4: spots in the lot that suit the vehicle and are free for the whole window.
  router.get(
    "/:lotId/available-spots",
    handle(async (req, res) => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: "Not signed in" });
        return;
      }
      const lotId = readId(req.params.lotId);
      const vehicleId = readId(req.query.vehicleId);
      if (!lotId || !vehicleId) {
        res.status(400).json({ error: "Invalid lot or vehicle id" });
        return;
      }
      const window = parseTimeWindow(req.query.start, req.query.end, now());
      if (!window.ok) {
        res.status(400).json({ error: window.error });
        return;
      }

      const [lot, vehicle] = await Promise.all([
        store.findLot(lotId),
        vehicles.findById(vehicleId),
      ]);
      if (!lot) {
        res.status(404).json({ error: "Parking lot not found" });
        return;
      }
      // Admins may look up spots for any user's vehicle (to edit their booking).
      const isAdmin = req.user?.role === "admin";
      if (!vehicle || (vehicle.userId !== userId && !isAdmin)) {
        res.status(404).json({ error: "Vehicle not found" });
        return;
      }

      const evOnly = req.query.evOnly === "true";
      const [spots, busy] = await Promise.all([
        store.listSpots(lotId),
        store.findBusySpotIds(lotId, window.value, now()),
      ]);
      const disabledAllowed = spots.some((spot) => spot.type === "disabled")
        ? await entitledToDisabled(permits, vehicle.userId, now())
        : false;
      res.json({
        lotId,
        start: window.value.start,
        end: window.value.end,
        spots: spots.filter(
          (spot) =>
            !busy.has(spot.id) &&
            spotSuitsVehicle(spot, vehicle, {
              disabledAllowed,
              evOnly,
            }),
        ),
      });
    }),
  );

  return router;
}

/** The 409 text for a refused booking: says exactly what is taken and what to do about it. */
function clashMessage(
  clash: BookingClash | null,
  vehicle: Pick<VehicleRecord, "brand" | "model" | "licensePlate">,
  spot: Pick<ParkingSpotRecord, "spotNumber">,
): string {
  if (clash === "vehicle") {
    return `${vehicle.brand} ${vehicle.model} (${vehicle.licensePlate}) already has a booking at this time. Pick another time or vehicle.`;
  }
  if (clash === "spot") {
    return `Spot ${spot.spotNumber} is already taken at this time. Pick another spot.`;
  }
  // A rival booking was undone while we looked, so nothing is in the way any more.
  return `Spot ${spot.spotNumber} was just taken by another booking. Please try again.`;
}

async function lotAvailability(
  store: ReservationStore,
  lotId: string,
  at: Date,
) {
  const window = { start: at, end: new Date(at.getTime() + 1) };
  const spots = await store.listSpots(lotId);
  const [busy, occupied] = await Promise.all([
    store.findBusySpotIds(lotId, window, at),
    store.findOccupiedSpotIds(
      spots.map((spot) => spot.id),
      at,
    ),
  ]);
  const currentSpots = spots.map((spot) => ({
    ...spot,
    status:
      spot.status === "occupied" || occupied.has(spot.id)
        ? "occupied"
        : spot.status === "reserved" || busy.has(spot.id)
          ? "reserved"
          : "free",
  }));
  const occupiedCount = currentSpots.filter(
    (spot) => spot.status === "occupied",
  ).length;
  const reservedCount = currentSpots.filter(
    (spot) => spot.status === "reserved",
  ).length;
  return {
    spots: currentSpots,
    evAvailable: currentSpots.filter(
      (spot) => spot.type === "ev" && spot.status === "free",
    ).length,
    counts: {
      total: currentSpots.length,
      available: currentSpots.length - occupiedCount - reservedCount,
      occupied: occupiedCount,
      reserved: reservedCount,
    },
  };
}

/** Mounted at /api/reservations. Needs requireAuth in front. */
export function createReservationRouter(deps: Partial<Deps> = {}): Router {
  const { store, vehicles, now, onDeleted, permits } = {
    ...defaults,
    ...deps,
  };
  const router = Router();

  // US 4: book a spot for a vehicle and a time window.
  router.post(
    "/",
    handle(async (req, res) => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: "Not signed in" });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const vehicleId = readId(body.vehicleId);
      const spotId = readId(body.spotId);
      if (!vehicleId || !spotId) {
        res.status(400).json({ error: "Invalid vehicle or spot id" });
        return;
      }
      const window = parseTimeWindow(body.startTime, body.endTime, now());
      if (!window.ok) {
        res.status(400).json({ error: window.error });
        return;
      }

      const [vehicle, spot] = await Promise.all([
        vehicles.findById(vehicleId),
        store.findSpot(spotId),
      ]);
      if (!vehicle || vehicle.userId !== userId) {
        res.status(404).json({ error: "Vehicle not found" });
        return;
      }
      if (!spot) {
        res.status(404).json({ error: "Parking spot not found" });
        return;
      }
      const disabledAllowed =
        spot.type === "disabled" &&
        (await entitledToDisabled(permits, userId, now()));
      if (!spotSuitsVehicle(spot, vehicle, { disabledAllowed })) {
        res
          .status(422)
          .json({ error: "This spot is not suitable for the vehicle" });
        return;
      }

      const created = await store.createIfFree(
        {
          userId,
          vehicleId,
          spotId,
          lotId: spot.lotId,
          startTime: window.value.start,
          endTime: window.value.end,
        },
        now(),
      );
      if (!created) {
        const clash = await store.findClash(
          {
            vehicleId,
            spotId,
            startTime: window.value.start,
            endTime: window.value.end,
          },
          now(),
        );
        res.status(409).json({ error: clashMessage(clash, vehicle, spot) });
        return;
      }
      res.status(201).json(created);
    }),
  );

  // The caller's reservations, newest start first (all statuses).
  router.get(
    "/mine",
    handle(async (req, res) => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: "Not signed in" });
        return;
      }
      res.json(await store.listByUser(userId));
    }),
  );

  // US 7: upcoming (`reserved`, end still ahead) and in-progress (`active`) reservations.
  // Registered before /:id so "active" is not read as a reservation id.
  router.get(
    "/active",
    handle(async (req, res) => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: "Not signed in" });
        return;
      }
      const at = now();
      const reservations = await store.listCurrentByUser(userId, at);
      const [vehicleList, spotList] = await Promise.all([
        vehicles.findByIds(
          reservations.map((reservation) => reservation.vehicleId),
          userId,
        ),
        store.findSpotsByIds(
          reservations.map((reservation) => reservation.spotId),
        ),
      ]);
      const vehicleById = new Map(
        vehicleList.map((vehicle) => [vehicle.id, vehicle]),
      );
      const spotById = new Map(spotList.map((spot) => [spot.id, spot]));
      res.json(
        reservations.map((reservation) =>
          toCurrentReservation(
            reservation,
            vehicleById.get(reservation.vehicleId),
            spotById.get(reservation.spotId),
          ),
        ),
      );
    }),
  );

  // One reservation: its owner or an admin.
  router.get(
    "/:id",
    handle(async (req, res) => {
      const reservation = await loadReservation(req, res, store, {
        adminAllowed: true,
        forbidden: "You can only view your own reservation",
      });
      if (reservation) res.json(reservation);
    }),
  );

  // US 11: edit an upcoming reservation (window, vehicle, spot). Its owner or an admin.
  router.patch(
    "/:id",
    handle(async (req, res) => {
      const reservation = await loadReservation(req, res, store, {
        adminAllowed: true,
        forbidden: "You can only edit your own reservation",
      });
      if (!reservation) return;
      const at = now();
      if (reservation.status !== "reserved" || reservation.startTime <= at) {
        res
          .status(409)
          .json({ error: "Only an upcoming reservation can be edited" });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      if (EDITABLE_FIELDS.every((field) => body[field] === undefined)) {
        res.status(400).json({
          error: "Send at least one of startTime, endTime, vehicleId, spotId",
        });
        return;
      }
      // Missing fields keep their current value, then the merged result is checked like a new booking.
      const merged = (
        field: (typeof EDITABLE_FIELDS)[number],
        current: string,
      ) => (body[field] === undefined ? current : body[field]);
      const vehicleId = readId(merged("vehicleId", reservation.vehicleId));
      const spotId = readId(merged("spotId", reservation.spotId));
      if (!vehicleId || !spotId) {
        res.status(400).json({ error: "Invalid vehicle or spot id" });
        return;
      }
      const window = parseTimeWindow(
        merged("startTime", reservation.startTime.toISOString()),
        merged("endTime", reservation.endTime.toISOString()),
        at,
      );
      if (!window.ok) {
        res.status(400).json({ error: window.error });
        return;
      }

      const [vehicle, spot] = await Promise.all([
        vehicles.findById(vehicleId),
        store.findSpot(spotId),
      ]);
      // The vehicle must be the reservation owner's, also when an admin edits it.
      if (!vehicle || vehicle.userId !== reservation.userId) {
        res.status(404).json({ error: "Vehicle not found" });
        return;
      }
      if (!spot) {
        res.status(404).json({ error: "Parking spot not found" });
        return;
      }
      // The reservation owner's permit counts, also when an admin edits it.
      const disabledAllowed =
        spot.type === "disabled" &&
        (await entitledToDisabled(permits, reservation.userId, at));
      if (!spotSuitsVehicle(spot, vehicle, { disabledAllowed })) {
        res
          .status(422)
          .json({ error: "This spot is not suitable for the vehicle" });
        return;
      }

      const outcome = await store.updateIfFree(
        reservation,
        {
          vehicleId,
          spotId,
          lotId: spot.lotId,
          startTime: window.value.start,
          endTime: window.value.end,
        },
        at,
      );
      if (outcome.ok) {
        res.json(outcome.value);
        return;
      }
      if (outcome.conflict !== "taken") {
        res.status(409).json({
          error:
            "The reservation changed in the meantime, reload it and try again",
        });
        return;
      }
      const clash = await store.findClash(
        {
          vehicleId,
          spotId,
          startTime: window.value.start,
          endTime: window.value.end,
        },
        at,
        reservation.id,
      );
      res.status(409).json({ error: clashMessage(clash, vehicle, spot) });
    }),
  );

  // US 3: check in. Only the owner, only a `reserved` reservation, only inside its window.
  router.post(
    "/:id/start",
    handle(async (req, res) => {
      const reservation = await loadReservation(req, res, store, OWNER_ONLY);
      if (!reservation) return;
      if (reservation.status !== "reserved") {
        res
          .status(409)
          .json({ error: "Only a reserved reservation can be started" });
        return;
      }
      const at = now();
      if (at < reservation.startTime || at >= reservation.endTime) {
        res.status(422).json({
          error: "Parking can only start within the reservation window",
        });
        return;
      }
      sendOutcome(res, await store.startParking(reservation.id, at));
    }),
  );

  // US 3: check out. Only the owner, only an `active` reservation (also after its end time).
  router.post(
    "/:id/end",
    handle(async (req, res) => {
      const reservation = await loadReservation(req, res, store, OWNER_ONLY);
      if (!reservation) return;
      if (reservation.status !== "active") {
        res
          .status(409)
          .json({ error: "Only an active reservation can be ended" });
        return;
      }
      sendOutcome(res, await store.endParking(reservation.id, now()));
    }),
  );

  // US 6: delete a reservation that is not in progress. Its owner or an admin.
  router.delete(
    "/:id",
    handle(async (req, res) => {
      const reservation = await loadReservation(req, res, store, {
        adminAllowed: true,
        forbidden: "You can only delete your own reservation",
      });
      if (!reservation) return;
      const outcome =
        reservation.status === "active"
          ? "parked"
          : await store.deleteIfUnchanged(reservation);
      if (outcome === "deleted") {
        // The reservation is gone either way, so a failed notification does not fail the request.
        try {
          await onDeleted(reservation);
        } catch (error) {
          console.error("Reservation deleted notification failed", error);
        }
        res.status(204).end();
        return;
      }
      res.status(409).json({
        error:
          outcome === "parked"
            ? "Parking is in progress, end it before deleting the reservation"
            : "The reservation changed in the meantime, reload it and try again",
      });
    }),
  );

  return router;
}

// US 11: what PATCH /api/reservations/:id may change.
const EDITABLE_FIELDS = [
  "startTime",
  "endTime",
  "vehicleId",
  "spotId",
] as const;

type Access = { adminAllowed: boolean; forbidden: string };

const OWNER_ONLY: Access = {
  adminAllowed: false,
  forbidden: "Only the owner can start or end parking",
};

// Loads the reservation in :id for its owner (or an admin when allowed),
// or sends the error response and returns null.
async function loadReservation(
  req: Request,
  res: Response,
  store: ReservationStore,
  access: Access,
): Promise<ReservationRecord | null> {
  const user = req.user;
  if (!user) {
    res.status(401).json({ error: "Not signed in" });
    return null;
  }
  const id = readId(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid reservation id" });
    return null;
  }
  const reservation = await store.findById(id);
  if (!reservation) {
    res.status(404).json({ error: "Reservation not found" });
    return null;
  }
  const isAdmin = access.adminAllowed && user.role === "admin";
  if (reservation.userId !== user.id && !isAdmin) {
    res.status(403).json({ error: access.forbidden });
    return null;
  }
  return reservation;
}

function sendOutcome(res: Response, outcome: ParkingOutcome): void {
  if (outcome.ok) {
    res.json(outcome.value);
    return;
  }
  res.status(409).json({
    error:
      outcome.conflict === "already-parked"
        ? "The spot or the vehicle is already in use by another parking session"
        : "The reservation changed in the meantime, reload it and try again",
  });
}

// US 7 view. A missing vehicle or spot stays null so one broken link does not fail the list.
function toCurrentReservation(
  reservation: ReservationRecord,
  vehicle: VehicleRecord | undefined,
  spot: ParkingSpotRecord | undefined,
) {
  return {
    id: reservation.id,
    status: reservation.status,
    startTime: reservation.startTime,
    endTime: reservation.endTime,
    vehicle: vehicle
      ? {
          id: vehicle.id,
          licensePlate: vehicle.licensePlate,
          brand: vehicle.brand,
          model: vehicle.model,
          engineType: vehicle.engineType,
          size: vehicle.size,
        }
      : null,
    parkingSpot: spot
      ? {
          id: spot.id,
          spotNumber: spot.spotNumber,
          type: spot.type,
          size: spot.size,
          lotId: spot.lotId,
        }
      : null,
  };
}

function readId(value: unknown): string | null {
  return typeof value === "string" && ID_PATTERN.test(value) ? value : null;
}

// Unexpected errors go to the app's JSON error handler.
function handle(
  action: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    action(req, res).catch(next);
  };
}

import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { reservationApi } from "../api/reservationApi";
import { vehicleApi } from "../api/vehicleApi";
import type {
  LotSpot,
  ParkingLot,
  Reservation,
  SpotReason,
} from "../types/reservation";
import type { Vehicle } from "../types/vehicle";
import Icon from "./Icon";
import Plate from "./Plate";
import { FormSkeleton } from "./Skeleton";

type ReservationCreateFormProps = {
  onCreated: (reservation: Reservation) => void;
};

type SpotsResult = { key: string; spots?: LotSpot[]; error?: string };

// Why a tile is greyed out, as shown on it.
const reasonLabels: Record<SpotReason, string> = {
  taken: "Taken",
  ev_only: "EV only",
  too_small: "Too small",
  permit_needed: "Permit needed",
};

// A booking can start up to five minutes ago, so "now" in the form is forgiving.
const GRACE_MS = 5 * 60 * 1000;

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Local date as the value of an <input type="date">. */
export function toDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Combine the date and time inputs into one moment, or null if either is empty. */
export function toMoment(date: string, time: string): Date | null {
  if (!date || !time) return null;
  const moment = new Date(`${date}T${time}`);
  return Number.isNaN(moment.getTime()) ? null : moment;
}

function formatDay(date: string): string {
  return new Date(`${date}T00:00`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** "2 Dec, 08:00–12:00", with the end's own day when the booking spans midnight. */
function formatRange(startTime: string, endTime: string): string {
  const start = new Date(startTime);
  const end = new Date(endTime);
  const day = (value: Date) =>
    value.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const time = (value: Date) =>
    value.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return day(start) === day(end)
    ? `${day(start)}, ${time(start)}–${time(end)}`
    : `${day(start)}, ${time(start)} – ${day(end)}, ${time(end)}`;
}

function defaultDate(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return toDateInput(tomorrow);
}

// US 4: pick a vehicle, a time and one of the suitable free spots.
export default function ReservationCreateForm({
  onCreated,
}: ReservationCreateFormProps) {
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [lots, setLots] = useState<ParkingLot[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The caller's own bookings, to warn early when the vehicle is already booked then.
  const [mine, setMine] = useState<Reservation[]>([]);
  // Re-read every half minute so "already passed" stays right on a page left open.
  const [now, setNow] = useState(() => Date.now());
  const [vehicleId, setVehicleId] = useState("");
  const [lotId, setLotId] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [from, setFrom] = useState("08:00");
  const [to, setTo] = useState("17:00");
  const [spotId, setSpotId] = useState("");
  const [spotsResult, setSpotsResult] = useState<SpotsResult | null>(null);
  // Bumped after a failed booking so the free spots are loaded again.
  const [spotsVersion, setSpotsVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  // An error belongs to the choices it was shown for and disappears as soon as one of them changes.
  const [errorState, setErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);

  // Until the user picks something, the first vehicle and lot are selected.
  const selectedVehicle =
    vehicles?.find((vehicle) => vehicle.id === vehicleId) ?? vehicles?.[0];
  const selectedLot = lots?.find((lot) => lot.id === lotId) ?? lots?.[0];
  const selectedLotId = selectedLot?.id;

  const startMoment = toMoment(date, from);
  const endMoment = toMoment(date, to);
  const startIso = startMoment?.toISOString() ?? null;
  const endIso = endMoment?.toISOString() ?? null;
  const windowValid =
    startMoment !== null && endMoment !== null && endMoment > startMoment;
  const windowProblem =
    startMoment === null || endMoment === null
      ? "Enter a date and both times."
      : endMoment <= startMoment
        ? "The end time must be after the start time."
        : startMoment.getTime() < now - GRACE_MS
          ? "That time has already passed. Pick a later time."
          : null;

  const clashOf = (id: string) =>
    startMoment && endMoment && windowValid
      ? mine.find(
          (booking) =>
            booking.vehicleId === id &&
            (booking.status === "reserved" || booking.status === "active") &&
            new Date(booking.startTime) < endMoment &&
            new Date(booking.endTime) > startMoment,
        )
      : undefined;
  const vehicleClash = selectedVehicle
    ? clashOf(selectedVehicle.id)
    : undefined;

  const formKey = `${selectedVehicle?.id}|${selectedLotId}|${spotId}|${startIso}|${endIso}`;
  const error = errorState?.key === formKey ? errorState.message : null;
  const showError = (message: string) =>
    setErrorState({ key: formKey, message });

  // The spots shown always belong to the current vehicle, lot and time.
  const spotsKey =
    selectedVehicle && selectedLotId && windowValid
      ? `${selectedVehicle.id}|${selectedLotId}|${startIso}|${endIso}|${spotsVersion}`
      : null;
  const currentSpots = spotsResult?.key === spotsKey ? spotsResult : null;
  const loadingSpots = spotsKey !== null && currentSpots === null;
  const allSpots = currentSpots?.spots ?? [];
  const availableSpots = allSpots.filter((spot) => spot.available);
  const selectedSpot = vehicleClash
    ? undefined
    : availableSpots.find((spot) => spot.id === spotId);

  useEffect(() => {
    let ignore = false;
    Promise.all([vehicleApi.list(), reservationApi.lots()]).then(
      ([vehicleList, lotList]) => {
        if (ignore) return;
        setVehicles(vehicleList);
        setLots(lotList);
      },
      (err: unknown) => {
        if (!ignore) {
          setLoadError(errorMessage(err, "Loading your vehicles failed."));
        }
      },
    );
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let ignore = false;
    // Only a hint: if this fails, the server still refuses a double booking.
    reservationApi.mine().then(
      (list) => {
        if (!ignore) setMine(list);
      },
      () => undefined,
    );
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    if (
      spotsKey === null ||
      !selectedVehicle ||
      !selectedLotId ||
      startIso === null ||
      endIso === null
    ) {
      return;
    }
    let ignore = false;
    reservationApi
      .lotSpots(selectedLotId, {
        vehicleId: selectedVehicle.id,
        start: startIso,
        end: endIso,
      })
      .then(
        (spots) => {
          if (!ignore) setSpotsResult({ key: spotsKey, spots });
        },
        (err: unknown) => {
          if (!ignore) {
            setSpotsResult({
              key: spotsKey,
              error: errorMessage(err, "Loading free spots failed."),
            });
          }
        },
      );
    return () => {
      ignore = true;
    };
  }, [spotsKey, selectedVehicle, selectedLotId, startIso, endIso]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (windowProblem || startIso === null || endIso === null) {
      showError(windowProblem ?? "Enter a date and both times.");
      return;
    }
    if (!selectedVehicle || !selectedSpot) {
      showError("Tap a free spot first.");
      return;
    }

    setSaving(true);
    setErrorState(null);
    try {
      onCreated(
        await reservationApi.create({
          vehicleId: selectedVehicle.id,
          spotId: selectedSpot.id,
          startTime: startIso,
          endTime: endIso,
        }),
      );
    } catch (err) {
      showError(errorMessage(err, "Booking failed. Please try again."));
      // The spot may have been taken meanwhile, so ask for fresh free spots.
      setSpotsVersion((version) => version + 1);
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div role="alert" className="err">
        {loadError}
      </div>
    );
  }
  if (vehicles === null || lots === null) {
    return <FormSkeleton label="Loading…" />;
  }
  if (vehicles.length === 0 || !selectedVehicle) {
    return (
      <section className="card">
        <div className="empty">
          <h3>Add your vehicle first</h3>
          <p>You book parking for a specific vehicle.</p>
          <Link className="btn btn-primary" to="/vehicles">
            Add a vehicle
          </Link>
        </div>
      </section>
    );
  }
  if (lots.length === 0) {
    return (
      <section className="card">
        <div className="empty">
          <h3>No parking lots yet</h3>
          <p>An administrator needs to add a parking lot first.</p>
        </div>
      </section>
    );
  }

  const vehicle = selectedVehicle;

  return (
    <form className="card" onSubmit={handleSubmit} noValidate>
      <div className="step">
        <div className="step-h">
          <span className="step-n">1</span>Vehicle
        </div>
        {vehicles.length === 1 ? (
          <div className="item-t">
            <Plate plate={vehicle.licensePlate} />
            <span>
              {vehicle.brand} {vehicle.model}
            </span>
            {vehicle.engineType === "electric" && (
              <span className="ev">
                <Icon name="bolt" />
                Electric
              </span>
            )}
          </div>
        ) : (
          <div className="choice cars" role="radiogroup" aria-label="Vehicle">
            {vehicles.map((item) => (
              <label key={item.id}>
                <input
                  type="radio"
                  name="vehicle"
                  value={item.id}
                  checked={item.id === vehicle.id}
                  onChange={() => setVehicleId(item.id)}
                />
                <Plate plate={item.licensePlate} />
                <span className="small">
                  {item.brand} {item.model}
                </span>
                {clashOf(item.id) && (
                  <span className="pill amber">Booked then</span>
                )}
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="step">
        <div className="step-h">
          <span className="step-n">2</span>When
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="book-date">Date</label>
            <input
              id="book-date"
              className="input"
              type="date"
              min={toDateInput(new Date())}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="book-from">From</label>
            <input
              id="book-from"
              className="input"
              type="time"
              step={900}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="book-to">To</label>
            <input
              id="book-to"
              className="input"
              type="time"
              step={900}
              value={to}
              onChange={(event) => setTo(event.target.value)}
              required
            />
          </div>
        </div>
      </div>

      <div className="step">
        <div className="step-h">
          <span className="step-n">3</span>Spot
        </div>
        <div className="seg" role="group" aria-label="Parking lot">
          {lots.map((lot) => (
            <button
              key={lot.id}
              type="button"
              aria-pressed={lot.id === selectedLotId}
              onClick={() => setLotId(lot.id)}
            >
              {lot.name}
            </button>
          ))}
        </div>

        {windowProblem ? (
          <div className="err">{windowProblem}</div>
        ) : vehicleClash ? (
          <div role="alert" className="err">
            {vehicle.brand} {vehicle.model} ({vehicle.licensePlate}) is already
            booked {formatRange(vehicleClash.startTime, vehicleClash.endTime)}.
            Pick another time or vehicle.
          </div>
        ) : loadingSpots ? (
          <p className="muted small">Looking for free spots…</p>
        ) : currentSpots?.error ? (
          <div role="alert" className="err">
            {currentSpots.error}
          </div>
        ) : allSpots.length === 0 ? (
          <p className="muted small">
            Nothing free for your vehicle at this time. Try the other lot or
            another time.
          </p>
        ) : (
          <>
            <p className="muted small">
              {availableSpots.length === 0
                ? "Nothing free for your vehicle at this time. Try the other lot or another time."
                : `${availableSpots.length} spot${availableSpots.length === 1 ? "" : "s"} free for your vehicle.`}
            </p>
            <div className="tiles">
              {allSpots.map((spot) => {
                const selected = spot.id === selectedSpot?.id;
                const reason = spot.available
                  ? null
                  : reasonLabels[spot.reason ?? "taken"];
                return (
                  <button
                    key={spot.id}
                    type="button"
                    className={selected ? "tile sel" : "tile"}
                    aria-pressed={selected}
                    aria-label={`Spot ${spot.spotNumber}${spot.type === "ev" ? ", EV" : ""}${reason ? `, ${reason}` : ""}`}
                    disabled={!spot.available}
                    onClick={() => setSpotId(spot.id)}
                  >
                    <span className="tile-n">
                      {spot.spotNumber}
                      {spot.type === "ev" && <Icon name="bolt" />}
                    </span>
                    <span className="tile-m">
                      {reason ?? (selected ? "Selected" : "Free")}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="faint small">
              Greyed-out spots can't be booked for this vehicle and time: taken,
              EV only, too small or permit needed.
            </p>
          </>
        )}
      </div>

      <div className="confirm">
        {error ? (
          <span role="alert" className="err">
            {error}
          </span>
        ) : selectedSpot ? (
          <span>
            <b>Spot {selectedSpot.spotNumber}</b>, {selectedLot?.name} ·{" "}
            {formatDay(date)} {from}–{to}
          </span>
        ) : vehicleClash ? (
          <span className="muted">Choose another vehicle or time</span>
        ) : (
          <span className="muted">Tap a free spot</span>
        )}
        <button
          type="submit"
          className="btn btn-primary btn-lg"
          disabled={saving || !selectedSpot}
        >
          {saving
            ? "Booking…"
            : selectedSpot
              ? `Book spot ${selectedSpot.spotNumber}`
              : "Book"}
        </button>
      </div>
    </form>
  );
}

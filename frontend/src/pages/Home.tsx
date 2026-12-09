import { useEffect, useState } from "react";
import { Link } from "react-router";
import { historyApi } from "../api/historyApi";
import { lotApi } from "../api/lotApi";
import { reservationApi } from "../api/reservationApi";
import PayModal from "../components/PayModal";
import Plate from "../components/Plate";
import { useAuth } from "../context/AuthContext";
import type { HistoryRecord } from "../types/history";
import type { ParkingLot } from "../types/lot";
import type { CurrentReservation } from "../types/reservation";
import { HeroSkeleton, LotRowsSkeleton } from "../components/Skeleton";
import { formatCzk } from "../utils/reservationFormat";

function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDay(date: Date, now: Date): string {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (sameDay(date, now)) return "Today";
  if (sameDay(date, tomorrow)) return "Tomorrow";
  return date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

type UnpaidRecord = HistoryRecord & { sessionId: string; amountDue: number };

function unpaidParkings(records: HistoryRecord[]): UnpaidRecord[] {
  return records
    .filter(
      (record): record is UnpaidRecord =>
        record.status === "completed" &&
        record.amountDue !== null &&
        record.paymentStatus !== "paid" &&
        record.sessionId !== null,
    )
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

/**
 * The bookings to feature: every one in progress (one per parked vehicle),
 * else the soonest upcoming one. `later` counts the upcoming bookings not shown.
 */
function pickFeatured(bookings: CurrentReservation[]) {
  const parked = bookings.filter((b) => b.status === "active");
  const next = bookings
    .filter((b) => b.status === "reserved")
    .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
  const featured = parked.length > 0 ? parked : next ? [next] : [];
  const later = bookings.filter(
    (b) => b.status === "reserved" && !featured.includes(b),
  ).length;
  return { featured, later };
}

function Hero({
  booking,
  lots,
  now,
}: {
  booking: CurrentReservation | null;
  lots: ParkingLot[];
  now: Date;
}) {
  if (!booking) {
    return (
      <section className="hero" aria-label="Your next booking">
        <div className="hero-body">
          <div className="hero-lot">Nothing booked yet.</div>
          <p className="muted">
            Pick a spot now and it will be waiting for you when you arrive.
          </p>
          <div>
            <Link className="btn btn-primary btn-lg" to="/book">
              Book a spot
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const spot = booking.parkingSpot;
  const lot = lots.find((item) => item.id === spot?.lotId);
  const start = new Date(booking.startTime);
  const end = new Date(booking.endTime);
  const parked = booking.status === "active";
  const isEv = spot?.type === "ev";
  const [label, pillClass] = parked
    ? ["Parked", "pill green"]
    : ["Booked", "pill blue"];

  return (
    <section className="hero" aria-label="Your next booking">
      {spot && (
        <div
          className={`hero-num ${isEv ? "is-ev" : ""}`}
          aria-label={`Spot ${spot.spotNumber}`}
        >
          {spot.spotNumber}
        </div>
      )}
      <div className="hero-body">
        <div className="eyebrow">
          {parked
            ? "You're parked here"
            : sameDay(start, now)
              ? "Your spot today"
              : "Your next spot"}
          <span className={pillClass}>{label}</span>
        </div>
        {lot && (
          <div>
            <div className="hero-lot">{lot.name}</div>
            <div className="muted">
              {lot.address}
              {isEv && " · with a charger for your vehicle"}
            </div>
          </div>
        )}
        <dl className="facts">
          <div>
            <dt>Time</dt>
            <dd className="tabular">
              {formatDay(start, now)}, {formatTime(start)}–{formatTime(end)}
            </dd>
          </div>
          {booking.vehicle && (
            <div>
              <dt>Your vehicle</dt>
              <dd>
                <Plate plate={booking.vehicle.licensePlate} />
                {booking.vehicle.brand} {booking.vehicle.model}
              </dd>
            </div>
          )}
        </dl>
        <div className="hero-acts">
          <Link
            className="btn btn-primary btn-lg"
            to={`/reservations/${encodeURIComponent(booking.id)}`}
          >
            Details
          </Link>
        </div>
      </div>
    </section>
  );
}

// Home: your current or next booking, then how many spots are free right now.
export default function Home() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState<CurrentReservation[] | null>(null);
  const [bookingsError, setBookingsError] = useState<string | null>(null);
  const [lots, setLots] = useState<ParkingLot[] | null>(null);
  const [lotsError, setLotsError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [historyReloadCount, setHistoryReloadCount] = useState(0);
  const [payingSessionId, setPayingSessionId] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let ignore = false;
    reservationApi.current().then(
      (data) => {
        if (!ignore) setBookings(Array.isArray(data) ? data : []);
      },
      (err: unknown) => {
        if (!ignore) {
          setBookingsError(
            errorMessage(err, "Loading your booking failed. Please try again."),
          );
        }
      },
    );
    lotApi.list().then(
      (data) => {
        if (!ignore) setLots(Array.isArray(data) ? data : []);
      },
      (err: unknown) => {
        if (!ignore) {
          setLotsError(errorMessage(err, "Loading failed. Please try again."));
        }
      },
    );
    return () => {
      ignore = true;
    };
  }, [reloadCount]);

  useEffect(() => {
    let ignore = false;
    historyApi.list().then(
      (data) => {
        if (!ignore) setHistory(Array.isArray(data) ? data : []);
      },
      () => {
        if (!ignore) setHistory([]);
      },
    );
    return () => {
      ignore = true;
    };
  }, [reloadCount, historyReloadCount]);

  function retry() {
    setBookingsError(null);
    setLotsError(null);
    setReloadCount((count) => count + 1);
  }

  const firstName = user?.name.split(/\s+/)[0] ?? "";
  const { featured, later } = pickFeatured(bookings ?? []);
  const unpaid = unpaidParkings(history);
  const totalDue = unpaid.reduce((sum, record) => sum + record.amountDue, 0);
  const oldestUnpaid = unpaid[0] ?? null;
  const date = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const subtitle = `${date}${
    later > 0
      ? ` · ${later} more booking${later === 1 ? "" : "s"} coming up`
      : ""
  }`;

  return (
    <div className="page" aria-label="Home">
      <div className="head">
        <div>
          <h1>
            {greeting(now)}
            {firstName && `, ${firstName}`}
          </h1>
          <p>{subtitle}</p>
        </div>
      </div>

      {bookingsError ? (
        <div role="alert" className="err">
          <p>{bookingsError}</p>
          <button type="button" className="btn btn-sm" onClick={retry}>
            Try again
          </button>
        </div>
      ) : bookings === null ? (
        <HeroSkeleton label="Loading your booking…" />
      ) : (
        <div className="stack">
          {featured.length === 0 ? (
            <Hero booking={null} lots={lots ?? []} now={now} />
          ) : (
            featured.map((booking) => (
              <Hero
                key={booking.id}
                booking={booking}
                lots={lots ?? []}
                now={now}
              />
            ))
          )}
        </div>
      )}

      {oldestUnpaid && (
        <div className="due">
          <span>
            You still owe <b className="tabular">{formatCzk(totalDue)}</b> for{" "}
            {unpaid.length === 1
              ? "a past parking"
              : `${unpaid.length} past parkings`}
            .
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPayingSessionId(oldestUnpaid.sessionId)}
          >
            Pay now
          </button>
        </div>
      )}

      <div className="stack">
        <h2 className="section-title">Free right now</h2>
        {lotsError ? (
          <div role="alert" className="err">
            <p>{lotsError}</p>
            <button type="button" className="btn btn-sm" onClick={retry}>
              Try again
            </button>
          </div>
        ) : lots === null ? (
          <LotRowsSkeleton label="Loading parking lots…" />
        ) : lots.length === 0 ? (
          <section className="card open">
            <div className="empty">
              <h3>No parking lots available.</h3>
              <p>An administrator needs to configure parking lots first.</p>
            </div>
          </section>
        ) : (
          <section className="card open" aria-label="Available lots list">
            {lots.map((lot) => {
              const total = lot.availability.total;
              const percent = Math.min(
                100,
                Math.round((lot.availability.available / (total || 1)) * 100),
              );
              return (
                <Link
                  key={lot.id}
                  to={`/lots/${encodeURIComponent(lot.id)}`}
                  className="lot-row"
                  aria-label={`View details for ${lot.name}`}
                >
                  <div className="grow">
                    <div className="lot-name">{lot.name}</div>
                    <div className="faint small">
                      {lot.address}
                      {lot.evCapacity > 0 &&
                        ` · ${lot.evAvailable} charger${lot.evAvailable === 1 ? "" : "s"} free`}
                    </div>
                    <div className="bar" aria-hidden="true">
                      <i style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                  <div className="free-n">
                    {lot.availability.available}
                    <span> / {total}</span>
                  </div>
                </Link>
              );
            })}
          </section>
        )}
      </div>

      {payingSessionId && (
        <PayModal
          key={payingSessionId}
          sessionId={payingSessionId}
          onClose={() => setPayingSessionId(null)}
          onPaid={() => setHistoryReloadCount((count) => count + 1)}
        />
      )}
    </div>
  );
}

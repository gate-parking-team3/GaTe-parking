import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "../api/client";
import { lotApi } from "../api/lotApi";
import { paymentApi } from "../api/paymentApi";
import { reservationApi } from "../api/reservationApi";
import PayModal from "../components/PayModal";
import { PageSkeleton } from "../components/Skeleton";
import { useAuth } from "../context/AuthContext";
import type { Reservation } from "../types/reservation";
import {
  getParkingEntryTime,
  removeParkingEntryTime,
  setParkingEntryTime,
} from "../utils/parkingEntryStorage";
import {
  canStartParking,
  formatCzk,
  formatElapsed,
  formatWindow,
  startWindowHint,
  statusPills,
} from "../utils/reservationFormat";

function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export default function ReservationDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(!id);
  const [place, setPlace] = useState<{ lot: string; spot: string | null }>();
  const [reloadCount, setReloadCount] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [busy, setBusy] = useState<"start" | "end" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    text: string;
    sessionId?: string;
  } | null>(null);
  const [payingSessionId, setPayingSessionId] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    // Parking starts and ends with the booking on the server, so look again every minute.
    const timer = setInterval(() => {
      setNow(new Date());
      setReloadCount((count) => count + 1);
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!id) return;

    let ignore = false;
    reservationApi.get(id).then(
      (data) => {
        if (!ignore) {
          if (data.status !== "active") {
            removeParkingEntryTime(data.id);
          }
          setReservation(data);
          setError(null);
          setLoading(false);
          lotApi.get(data.lotId).then(
            (lot) => {
              if (ignore) return;
              const spot = lot.spots.find((item) => item.id === data.spotId);
              setPlace({ lot: lot.name, spot: spot?.spotNumber ?? null });
            },
            () => {
              // Names are optional: without them the place rows stay hidden.
            },
          );
        }
      },
      (err: unknown) => {
        if (!ignore) {
          if (
            err &&
            typeof err === "object" &&
            "status" in err &&
            (err as { status: number }).status === 404
          ) {
            removeParkingEntryTime(id);
            setNotFound(true);
          } else {
            setError(
              err instanceof Error
                ? err.message
                : "Failed to load reservation details.",
            );
          }
          setLoading(false);
        }
      },
    );

    return () => {
      ignore = true;
    };
  }, [id, reloadCount]);

  async function handleStart() {
    if (!reservation || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy("start");
    setActionError(null);
    try {
      const result = await reservationApi.start(reservation.id);
      setParkingEntryTime(reservation.id, result.session.entryTime);
      setNow(new Date());
      setReservation(result.reservation);
      setNotice({
        text: `Parking started at ${formatClock(result.session.entryTime)}.`,
      });
      setReloadCount((count) => count + 1);
    } catch (err) {
      setActionError(
        errorMessage(err, "Starting parking failed. Please try again."),
      );
      if (
        err instanceof ApiError &&
        (err.status === 409 || err.status === 422)
      ) {
        setReloadCount((count) => count + 1);
      }
    } finally {
      inFlightRef.current = false;
      setBusy(null);
    }
  }

  async function handleEnd() {
    if (!reservation || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy("end");
    setActionError(null);
    try {
      const result = await reservationApi.end(reservation.id);
      removeParkingEntryTime(reservation.id);
      setReservation(result.reservation);
      setReloadCount((count) => count + 1);

      let amountDue: number | null = null;
      try {
        const payment = await paymentApi.get(result.session.id);
        amountDue = payment.amountDue;
      } catch {
        // Still offer Pay now so the user can retry loading the receipt in PayModal.
      }
      setNotice({
        text:
          amountDue !== null
            ? `Parking ended. ${formatCzk(amountDue)} to pay.`
            : "Parking ended.",
        sessionId: result.session.id,
      });
    } catch (err) {
      setActionError(
        errorMessage(err, "Ending parking failed. Please try again."),
      );
      if (
        err instanceof ApiError &&
        (err.status === 409 || err.status === 422)
      ) {
        setReloadCount((count) => count + 1);
      }
    } finally {
      inFlightRef.current = false;
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <PageSkeleton label="Loading reservation…" />
      </div>
    );
  }

  const back = (
    <Link to="/notifications" className="btn btn-ghost">
      ← Back to Notifications
    </Link>
  );

  if (notFound) {
    return (
      <div className="page" aria-label="Reservation Details">
        <div className="head">
          <div>
            <h1>Reservation Details</h1>
          </div>
        </div>
        <div role="alert" className="err">
          <p>Reservation not found or has been deleted.</p>
        </div>
        <div>{back}</div>
      </div>
    );
  }

  if (error || !reservation) {
    return (
      <div className="page" aria-label="Reservation Details">
        <div className="head">
          <div>
            <h1>Reservation Details</h1>
          </div>
        </div>
        <div role="alert" className="err">
          <p>{error ?? "Reservation not found."}</p>
        </div>
        <div>{back}</div>
      </div>
    );
  }

  const isOwner = user?.id === reservation.userId;
  const canStart = canStartParking(reservation, now);
  const entryTime =
    reservation.status === "active"
      ? (getParkingEntryTime(reservation.id) ?? reservation.startTime)
      : null;

  return (
    <div className="page" aria-label="Reservation Details">
      <div className="head">
        <div>
          <h1>Reservation Details</h1>
        </div>
      </div>
      <section className="card">
        <dl className="kv">
          {place && (
            <>
              <dt>Parking lot</dt>
              <dd>{place.lot}</dd>
            </>
          )}
          {place?.spot && (
            <>
              <dt>Spot</dt>
              <dd>{place.spot}</dd>
            </>
          )}
          <dt>Status</dt>
          <dd>
            <span className={statusPills[reservation.status][1]}>
              {statusPills[reservation.status][0]}
            </span>
          </dd>
          <dt>When</dt>
          <dd className="tabular">
            {formatWindow(reservation.startTime, reservation.endTime)}
          </dd>
          {entryTime && (
            <>
              <dt>Parked for</dt>
              <dd className="tabular">{formatElapsed(entryTime, now)}</dd>
            </>
          )}
        </dl>
      </section>

      {actionError && (
        <div role="alert" className="err">
          {actionError}
        </div>
      )}

      {isOwner &&
        (reservation.status === "reserved" ||
          reservation.status === "active") && (
          <div className="hero-acts">
            {reservation.status === "active" ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy !== null}
                onClick={() => void handleEnd()}
              >
                {busy === "end" ? "Ending…" : "End parking"}
              </button>
            ) : (
              <>
                {canStart || busy === "start" ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy !== null}
                    onClick={() => void handleStart()}
                  >
                    {busy === "start" ? "Starting…" : "Start parking"}
                  </button>
                ) : (
                  <span className="faint small">
                    {startWindowHint(
                      reservation.startTime,
                      reservation.endTime,
                      now,
                    )}
                  </span>
                )}
              </>
            )}
          </div>
        )}

      <div>{back}</div>

      {payingSessionId && (
        <PayModal
          key={payingSessionId}
          sessionId={payingSessionId}
          onClose={() => setPayingSessionId(null)}
          onPaid={() => {
            setNotice((current) =>
              current?.sessionId === payingSessionId ? null : current,
            );
            setReloadCount((count) => count + 1);
          }}
        />
      )}

      {notice && (
        <div className="toast" role="status">
          <span>{notice.text}</span>
          {notice.sessionId && (
            <button
              type="button"
              onClick={() => setPayingSessionId(notice.sessionId!)}
            >
              Pay now
            </button>
          )}
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

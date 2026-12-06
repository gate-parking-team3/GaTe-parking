import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { lotApi } from "../api/lotApi";
import { reservationApi } from "../api/reservationApi";
import type { Reservation } from "../types/reservation";
import { PageSkeleton } from "../components/Skeleton";
import { formatWindow, statusPills } from "../utils/reservationFormat";

export default function ReservationDetail() {
  const { id } = useParams<{ id: string }>();
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(!id);
  const [place, setPlace] = useState<{ lot: string; spot: string | null }>();

  useEffect(() => {
    if (!id) return;

    let ignore = false;
    reservationApi.get(id).then(
      (data) => {
        if (!ignore) {
          setReservation(data);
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
  }, [id]);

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
        </dl>
      </section>
      <div>{back}</div>
    </div>
  );
}

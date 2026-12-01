import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { lotApi } from "../api/lotApi";
import Icon from "../components/Icon";
import type { ParkingLotDetail } from "../types/lot";
import type { ParkingSpot } from "../types/reservation";
import { LotDetailSkeleton } from "../components/Skeleton";

type SpotFilter = "all" | "free" | "occupied" | "reserved";

// US 1: every spot of one lot with its status, reached from the home page.
export default function LotDetail() {
  const { lotId = "" } = useParams();
  const [lotDetail, setLotDetail] = useState<ParkingLotDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [spotFilter, setSpotFilter] = useState<SpotFilter>("all");

  useEffect(() => {
    let ignore = false;
    lotApi.get(lotId).then(
      (data) => {
        if (!ignore) setLotDetail(data);
      },
      (err: unknown) => {
        if (!ignore) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load parking lot details.",
          );
        }
      },
    );
    return () => {
      ignore = true;
    };
  }, [lotId, reloadCount]);

  function retry() {
    setError(null);
    setLotDetail(null);
    setReloadCount((count) => count + 1);
  }

  return (
    <div className="page" aria-label="Parking Lot Detail">
      <div>
        <Link to="/" className="btn btn-ghost" aria-label="Back to all lots">
          &larr; Back to all lots
        </Link>
      </div>

      {error ? (
        <section className="card">
          <div role="alert" className="err">
            <p>{error}</p>
            <button type="button" className="btn btn-sm" onClick={retry}>
              Try again
            </button>
          </div>
        </section>
      ) : lotDetail === null ? (
        <LotDetailSkeleton label="Loading lot details…" />
      ) : (
        <>
          <div className="head">
            <div>
              <h1>{lotDetail.name}</h1>
              <p>{lotDetail.address}</p>
            </div>
            <Link className="btn btn-primary" to="/book">
              Book a spot
            </Link>
          </div>

          {/* Availability Breakdown */}
          <div className="figures" aria-label="Availability breakdown">
            <div>
              <b>{lotDetail.availability.available}</b>
              <span>Available</span>
            </div>
            <div>
              <b>{lotDetail.availability.occupied}</b>
              <span>Occupied</span>
            </div>
            <div>
              <b>{lotDetail.availability.reserved}</b>
              <span>Reserved</span>
            </div>
            <div>
              <b>{lotDetail.availability.total}</b>
              <span>Total capacity</span>
            </div>
          </div>

          {/* Filter by spot status */}
          <div className="row">
            <span className="eyebrow">Filter spots</span>
            <div
              className="seg"
              role="group"
              aria-label="Filter spots by status"
            >
              <button
                type="button"
                aria-pressed={spotFilter === "all"}
                onClick={() => setSpotFilter("all")}
              >
                All ({lotDetail.spots.length})
              </button>
              <button
                type="button"
                aria-pressed={spotFilter === "free"}
                onClick={() => setSpotFilter("free")}
              >
                Available ({lotDetail.availability.available})
              </button>
              <button
                type="button"
                aria-pressed={spotFilter === "occupied"}
                onClick={() => setSpotFilter("occupied")}
              >
                Occupied ({lotDetail.availability.occupied})
              </button>
              <button
                type="button"
                aria-pressed={spotFilter === "reserved"}
                onClick={() => setSpotFilter("reserved")}
              >
                Reserved ({lotDetail.availability.reserved})
              </button>
            </div>
          </div>

          {/* Individual Spot Tiles Map */}
          {lotDetail.spots.length === 0 ? (
            <section className="card">
              <div className="empty">
                <h3>No spots found in this parking lot.</h3>
              </div>
            </section>
          ) : (
            <div className="tiles">
              {lotDetail.spots
                .filter(
                  (spot) => spotFilter === "all" || spot.status === spotFilter,
                )
                .map((spot) => (
                  <SpotTile key={spot.id} spot={spot} />
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SpotTile({ spot }: { spot: ParkingSpot }) {
  const statusClass =
    spot.status === "occupied"
      ? "tile st-occupied"
      : spot.status === "reserved"
        ? "tile st-reserved"
        : "tile";

  const statusLabel =
    spot.status === "free"
      ? "Available"
      : spot.status === "occupied"
        ? "Occupied"
        : "Reserved";

  return (
    <div
      className={statusClass}
      data-testid={`spot-${spot.spotNumber}`}
      aria-label={`Spot ${spot.spotNumber}, ${statusLabel}${spot.type === "ev" ? ", EV" : ""}`}
    >
      <span className="tile-n">
        {spot.spotNumber}
        {spot.type === "ev" && <Icon name="bolt" small />}
      </span>
      <span className="tile-m">{statusLabel}</span>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router";
import { adminApi } from "../api/adminApi";
import { Loading, Skel } from "../components/Skeleton";
import type { AdminOverview as Overview, OverviewLot } from "../types/admin";

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function share(part: number, total: number): string {
  return `${Math.round((part / (total || 1)) * 100)}%`;
}

function LotBar({ lot }: { lot: OverviewLot }) {
  return (
    <div
      className="bar split"
      role="img"
      aria-label={`${lot.free} free, ${lot.reserved} reserved, ${lot.occupied} occupied`}
    >
      <i style={{ width: share(lot.free, lot.total) }} />
      <i
        className="is-reserved"
        style={{ width: share(lot.reserved, lot.total) }}
      />
      <i
        className="is-occupied"
        style={{ width: share(lot.occupied, lot.total) }}
      />
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <Loading label="Loading overview…">
      <div className="figures">
        {Array.from({ length: 3 }, (_, i) => (
          <Skel className="skel-free" key={i} />
        ))}
      </div>
      <div className="card open">
        {Array.from({ length: 2 }, (_, i) => (
          <div className="lot-row" key={i}>
            <div className="grow stack">
              <Skel className="skel-title w-30" />
              <Skel className="skel-bar" />
            </div>
            <Skel className="skel-free" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

// The admin's first screen: how full the lots are and what needs a decision.
export default function AdminOverview() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let ignore = false;
    adminApi.overview().then(
      (data) => {
        if (!ignore) setOverview(data);
      },
      (err: unknown) => {
        if (!ignore) {
          setError(errorMessage(err, "Loading failed. Please try again."));
        }
      },
    );
    return () => {
      ignore = true;
    };
  }, [reloadCount]);

  function retry() {
    setError(null);
    setReloadCount((count) => count + 1);
  }

  if (error) {
    return (
      <div role="alert" className="err">
        <p>{error}</p>
        <button type="button" className="btn btn-sm" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }
  if (overview === null) return <OverviewSkeleton />;

  return (
    <div className="stack">
      <div className="figures" aria-label="Today at a glance">
        <div>
          <b>{overview.totals.free}</b>
          <span>Free now</span>
        </div>
        <div>
          <b>{overview.parkedNow}</b>
          <span>Parked now</span>
        </div>
        <div>
          <b>{overview.todayBookings}</b>
          <span>Bookings today</span>
        </div>
      </div>

      <h2 className="section-title">Parking lots</h2>
      {overview.perLot.length === 0 ? (
        <section className="card">
          <div className="empty">
            <h3>No parking lots yet</h3>
            <p>Add a lot and its spots on the Spots tab.</p>
          </div>
        </section>
      ) : (
        <section className="card open" aria-label="Parking lots">
          {overview.perLot.map((lot) => (
            <div key={lot.id} className="lot-row">
              <div className="grow">
                <div className="lot-name">{lot.name}</div>
                <div className="faint small">
                  {lot.reserved} reserved · {lot.occupied} occupied
                  {lot.evFree > 0 &&
                    ` · ${lot.evFree} charger${lot.evFree === 1 ? "" : "s"} free`}
                </div>
                <LotBar lot={lot} />
              </div>
              <div className="free-n">
                {lot.free}
                <span> / {lot.total}</span>
              </div>
            </div>
          ))}
        </section>
      )}

      <h2 className="section-title">Needs attention</h2>
      {overview.attention.length === 0 ? (
        <section className="card">
          <div className="empty">
            <p>Nothing needs your attention.</p>
          </div>
        </section>
      ) : (
        <section className="card" aria-label="Needs attention">
          {overview.attention.map((item) => (
            <div key={`${item.type}-${item.refId}`} className="item">
              <div className="grow item-t">{item.message}</div>
              {item.type !== "overdue_parking" && (
                <Link className="btn btn-sm" to="/admin/employees">
                  {item.type === "pending_permit"
                    ? "Review permit"
                    : "Review account"}
                </Link>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

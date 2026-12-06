import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import { type AdminPermit, permitApi } from "../api/permitApi";
import PermitStatusPill from "./PermitStatusPill";
import { ListSkeleton } from "./Skeleton";

/** Admin card: permits waiting for review with Approve, Reject and View file. */
export default function PermitReview() {
  const [permits, setPermits] = useState<AdminPermit[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let ignore = false;
    permitApi.list().then(
      (data) => {
        if (ignore) return;
        setPermits(data.permits.filter((p) => p.status === "pending"));
        setIsLoading(false);
      },
      (err: unknown) => {
        if (ignore) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Could not load permits. Please try again.",
        );
        setIsLoading(false);
      },
    );
    return () => {
      ignore = true;
    };
  }, [reloadKey]);

  function retry() {
    setError(null);
    setIsLoading(true);
    setReloadKey((k) => k + 1);
  }

  async function review(userId: string, status: "approved" | "rejected") {
    setBusyId(userId);
    setActionError(null);
    try {
      await permitApi.review(userId, status);
      setPermits((list) => list.filter((p) => p.userId !== userId));
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Could not update the permit. Please try again.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function viewFile(userId: string) {
    setBusyId(userId);
    setActionError(null);
    try {
      const blob = await permitApi.file(userId);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener");
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Could not open the file. Please try again.",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-labelledby="permit-review-title">
      <h2 className="section-title" id="permit-review-title">
        Disabled-parking permits to review
      </h2>
      {isLoading ? (
        <ListSkeleton label="Loading permits…" rows={2} trail="pill" />
      ) : error ? (
        <div className="err" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn-sm" onClick={retry}>
            Retry
          </button>
        </div>
      ) : (
        <>
          {actionError && (
            <div className="err" role="alert">
              {actionError}
            </div>
          )}
          {permits.length === 0 ? (
            <div className="card">
              <div className="empty">
                <h3>No permits waiting for review.</h3>
              </div>
            </div>
          ) : (
            <div className="card">
              {permits.map((p) => (
                <div className="item" key={p.userId}>
                  <div className="grow">
                    <div className="item-t">{p.name}</div>
                    <div className="item-s">
                      {p.email} · Permit {p.number} · valid until {p.validUntil}
                    </div>
                  </div>
                  <PermitStatusPill status={p.status} />
                  <div className="acts">
                    {p.hasFile && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyId === p.userId}
                        aria-label={`View file for ${p.name}`}
                        onClick={() => viewFile(p.userId)}
                      >
                        View file
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={busyId === p.userId}
                      aria-label={`Approve permit of ${p.name}`}
                      onClick={() => review(p.userId, "approved")}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busyId === p.userId}
                      aria-label={`Reject permit of ${p.name}`}
                      onClick={() => review(p.userId, "rejected")}
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

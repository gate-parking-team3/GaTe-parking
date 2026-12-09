import { useEffect, useState } from "react";
import { historyApi } from "../api/historyApi";
import PayModal from "../components/PayModal";
import type { HistoryRecord } from "../types/history";
import { ListSkeleton } from "../components/Skeleton";
import { formatCzk } from "../utils/reservationFormat";

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function where(record: HistoryRecord): string {
  if (!record.spotNumber) return record.lotName ?? "Unknown spot";
  return `${record.lotName ? `${record.lotName}, ` : ""}spot ${record.spotNumber}`;
}

// Completed: the real entry and exit. Cancelled: only the planned day.
function when(record: HistoryRecord): string {
  const day = formatDay(record.date);
  if (record.status === "cancelled" || !record.entryTime) return day;
  const exit = record.exitTime ? formatTime(record.exitTime) : "now";
  return `${day}, ${formatTime(record.entryTime)}–${exit}`;
}

// Status labels and pill colours from docs/design-system.md.
function Outcome({
  record,
  onPay,
}: {
  record: HistoryRecord;
  onPay: (sessionId: string) => void;
}) {
  if (record.status === "cancelled") {
    return <span className="pill gray">Cancelled</span>;
  }
  if (record.amountDue === null) return <span className="pill gray">Done</span>;
  if (record.paymentStatus === "paid") {
    return (
      <span className="faint small">{formatCzk(record.amountDue)} · Paid</span>
    );
  }
  if (record.sessionId === null) {
    return (
      <>
        <span className="small tabular">{formatCzk(record.amountDue)}</span>
        <span className="pill amber">Not paid</span>
      </>
    );
  }
  const sessionId = record.sessionId;
  return (
    <button
      type="button"
      className="btn btn-primary btn-sm"
      onClick={() => onPay(sessionId)}
    >
      Pay {formatCzk(record.amountDue)}
    </button>
  );
}

// US 2: the user's finished parkings, newest first.
export default function History() {
  const [records, setRecords] = useState<HistoryRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [payingSessionId, setPayingSessionId] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    historyApi.list().then(
      (list) => {
        if (!ignore) {
          setRecords(list);
          setError(null);
        }
      },
      (err: unknown) => {
        if (!ignore) {
          setError(
            err instanceof Error
              ? err.message
              : "Loading failed. Please try again.",
          );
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

  function handlePaid() {
    setReloadCount((count) => count + 1);
  }

  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Parking history</h1>
          <p>Your finished and cancelled parkings, newest first.</p>
        </div>
      </div>

      {error ? (
        <div role="alert" className="err">
          <p>{error}</p>
          <button type="button" className="btn btn-sm" onClick={retry}>
            Try again
          </button>
        </div>
      ) : records === null ? (
        <ListSkeleton label="Loading history…" rows={4} trail="pill" />
      ) : records.length === 0 ? (
        <section className="card">
          <div className="empty">
            <p>Your finished parkings will show up here.</p>
          </div>
        </section>
      ) : (
        <section className="card" aria-label="Parking history">
          {records.map((record) => (
            <div key={record.reservationId} className="item">
              <div className="grow">
                <div className="item-t">{where(record)}</div>
                <div className="item-s tabular">{when(record)}</div>
              </div>
              <Outcome record={record} onPay={setPayingSessionId} />
            </div>
          ))}
        </section>
      )}

      {payingSessionId && (
        <PayModal
          key={payingSessionId}
          sessionId={payingSessionId}
          onClose={() => setPayingSessionId(null)}
          onPaid={handlePaid}
        />
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { adminApi } from "../api/adminApi";
import type { AuditLogEntry } from "../types/audit";
import { TableSkeleton } from "../components/Skeleton";

export default function ActivityHistory() {
  const [logs, setLogs] = useState<AuditLogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let ignore = false;
    adminApi.listAuditLogs().then(
      (data) => {
        if (!ignore) {
          setLogs(data.logs);
        }
      },
      (err: unknown) => {
        if (!ignore) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load activity history.",
          );
        }
      },
    );
    return () => {
      ignore = true;
    };
  }, [reloadKey]);

  function handleRetry() {
    setError(null);
    setLogs(null);
    setReloadKey((k) => k + 1);
  }

  if (error) {
    return (
      <div role="alert" className="err">
        <p>{error}</p>
        <button type="button" className="btn btn-sm" onClick={handleRetry}>
          Try again
        </button>
      </div>
    );
  }

  if (logs === null) {
    return <TableSkeleton label="Loading activity history…" />;
  }

  if (logs.length === 0) {
    return (
      <section className="card" aria-label="Activity">
        <div className="empty">
          <p>No activity logs recorded yet.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="card" aria-label="Activity">
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id}>
                <td className="tabular nowrap">
                  {new Date(log.createdAt).toLocaleString("en-GB", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td>
                  <b>{log.user.name}</b>
                  <div className="sub">{log.user.email}</div>
                </td>
                <td>
                  <b>{log.action}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

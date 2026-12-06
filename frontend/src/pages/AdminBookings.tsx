import { useEffect, useState } from "react";
import { adminApi } from "../api/adminApi";
import { reservationApi } from "../api/reservationApi";
import Modal from "../components/Modal";
import Plate from "../components/Plate";
import ReservationEditForm from "../components/ReservationEditForm";
import { TableSkeleton } from "../components/Skeleton";
import type { AdminReservation } from "../types/admin";
import type { ParkingLot } from "../types/spot";
import {
  isEditableReservation,
  type ReservationStatus,
} from "../types/reservation";

const PAGE_SIZE = 20;
const TOAST_MS = 4000;

// Status labels and pill colours from docs/design-system.md.
const statusPills: Record<ReservationStatus, [string, string]> = {
  reserved: ["Booked", "pill blue"],
  active: ["Parked", "pill green"],
  completed: ["Done", "pill gray"],
  cancelled: ["Cancelled", "pill gray"],
};

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function formatWindow(startTime: string, endTime: string): string {
  const start = new Date(startTime);
  const end = new Date(endTime);
  const day = start.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const time = (date: Date) =>
    date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time(start)}–${time(end)}`;
}

function where(booking: AdminReservation): string {
  const spot = booking.spot
    ? `spot ${booking.spot.spotNumber}`
    : "unknown spot";
  return booking.lot ? `${booking.lot.name}, ${spot}` : spot;
}

// All bookings of all users, filtered and paged; upcoming ones can be deleted.
export default function AdminBookings() {
  const [status, setStatus] = useState<ReservationStatus | "">("");
  const [lotId, setLotId] = useState("");
  const [page, setPage] = useState(0);
  const [lots, setLots] = useState<ParkingLot[]>([]);
  const [bookings, setBookings] = useState<AdminReservation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [editing, setEditing] = useState<AdminReservation | null>(null);
  const [deleting, setDeleting] = useState<AdminReservation | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    // Only feeds the lot filter; the table works without it.
    adminApi.listLots().then(
      (list) => {
        if (!ignore) setLots(list);
      },
      () => undefined,
    );
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    adminApi
      .listReservations({
        status: status || undefined,
        lotId: lotId || undefined,
        limit: PAGE_SIZE,
        skip: page * PAGE_SIZE,
      })
      .then(
        (list) => {
          if (!ignore) setBookings(list);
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
  }, [status, lotId, page, reloadCount]);

  useEffect(() => {
    if (toast === null) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  function reload() {
    setError(null);
    setBookings(null);
    setReloadCount((count) => count + 1);
  }

  function changeFilter(apply: () => void) {
    apply();
    setPage(0);
    setError(null);
    setBookings(null);
  }

  function goTo(next: number) {
    setPage(next);
    setError(null);
    setBookings(null);
  }

  function closeDelete() {
    setDeleting(null);
    setDeleteError(null);
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await reservationApi.remove(deleting.id);
      setDeleting(null);
      setToast("Booking deleted.");
      reload();
    } catch (err) {
      setDeleteError(errorMessage(err, "Deleting failed. Please try again."));
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="row">
        <div className="field">
          <label htmlFor="bookings-status">Status</label>
          <select
            id="bookings-status"
            className="select"
            value={status}
            onChange={(event) =>
              changeFilter(() =>
                setStatus(event.target.value as ReservationStatus | ""),
              )
            }
          >
            <option value="">All statuses</option>
            <option value="reserved">Booked</option>
            <option value="active">Parked</option>
            <option value="completed">Done</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="bookings-lot">Parking lot</label>
          <select
            id="bookings-lot"
            className="select"
            value={lotId}
            onChange={(event) =>
              changeFilter(() => setLotId(event.target.value))
            }
          >
            <option value="">All lots</option>
            {lots.map((lot) => (
              <option key={lot.id} value={lot.id}>
                {lot.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div role="alert" className="err">
          <p>{error}</p>
          <button type="button" className="btn btn-sm" onClick={reload}>
            Try again
          </button>
        </div>
      ) : bookings === null ? (
        <TableSkeleton label="Loading bookings…" cols={5} />
      ) : bookings.length === 0 ? (
        <section className="card">
          <div className="empty">
            <h3>No bookings found</h3>
            <p>
              {page > 0
                ? "There are no more bookings."
                : "Try another status or parking lot."}
            </p>
          </div>
        </section>
      ) : (
        <section className="card tbl-wrap">
          <table className="tbl" aria-label="Bookings">
            <thead>
              <tr>
                <th>When</th>
                <th>Person</th>
                <th>Vehicle</th>
                <th>Spot</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {bookings.map((booking) => {
                const [label, pillClass] = statusPills[booking.status];
                return (
                  <tr key={booking.id}>
                    <td className="tabular">
                      {formatWindow(booking.startTime, booking.endTime)}
                    </td>
                    <td>
                      {booking.user ? (
                        <>
                          {booking.user.name}
                          <div className="sub">{booking.user.email}</div>
                        </>
                      ) : (
                        "Unknown"
                      )}
                    </td>
                    <td>
                      {booking.vehicle ? (
                        <>
                          <Plate plate={booking.vehicle.licensePlate} />
                          <div className="sub">
                            {booking.vehicle.brand} {booking.vehicle.model}
                          </div>
                        </>
                      ) : (
                        "Unknown"
                      )}
                    </td>
                    <td>{where(booking)}</td>
                    <td>
                      <span className={pillClass}>{label}</span>
                    </td>
                    <td className="acts">
                      {isEditableReservation(booking) && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setEditing(booking)}
                          aria-label={`Change booking for ${where(booking)}`}
                        >
                          Change
                        </button>
                      )}
                      {isEditableReservation(booking) && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setDeleting(booking)}
                          aria-label={`Delete booking for ${where(booking)}`}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {bookings !== null &&
        !error &&
        (page > 0 || bookings.length === PAGE_SIZE) && (
          <div className="row">
            <button
              type="button"
              className="btn btn-sm"
              disabled={page === 0}
              onClick={() => goTo(page - 1)}
            >
              Previous
            </button>
            <span className="muted small">Page {page + 1}</span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={bookings.length < PAGE_SIZE}
              onClick={() => goTo(page + 1)}
            >
              Next
            </button>
          </div>
        )}

      {editing && (
        <ReservationEditForm
          reservation={{
            ...editing,
            spotNumber: editing.spot?.spotNumber ?? "",
          }}
          ownerId={editing.userId}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setToast("Booking changed.");
            reload();
          }}
        />
      )}

      {deleting && (
        <Modal
          title="Delete this booking?"
          onClose={closeDelete}
          busy={deleteBusy}
        >
          <div className="modal-b">
            {deleteError && (
              <div role="alert" className="err">
                {deleteError}
              </div>
            )}
            <p>
              {where(deleting)} on{" "}
              {formatWindow(deleting.startTime, deleting.endTime)}
              {deleting.user ? ` for ${deleting.user.name}` : ""} will be free
              again. The person is notified.
            </p>
          </div>
          <div className="modal-f">
            <button
              type="button"
              className="btn"
              onClick={closeDelete}
              disabled={deleteBusy}
            >
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => void confirmDelete()}
              disabled={deleteBusy}
            >
              {deleteBusy ? "Deleting…" : "Delete booking"}
            </button>
          </div>
        </Modal>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

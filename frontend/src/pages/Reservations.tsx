import { useEffect, useState } from "react";
import { Link } from "react-router";
import { historyApi } from "../api/historyApi";
import { reservationApi } from "../api/reservationApi";
import Icon from "../components/Icon";
import Modal from "../components/Modal";
import PayModal from "../components/PayModal";
import Plate from "../components/Plate";
import ReservationEditForm, {
  type EditableReservation,
} from "../components/ReservationEditForm";
import {
  isEditableReservation,
  type CurrentReservation,
  type ParkingLot,
} from "../types/reservation";
import {
  formatCzk,
  formatWindow,
  statusPills,
} from "../utils/reservationFormat";
import { ListSkeleton } from "../components/Skeleton";
import type { HistoryRecord } from "../types/history";

const TOAST_MS = 4000;

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/** The edit form needs the vehicle and spot, which can be missing (null). */
function toEditable(booking: CurrentReservation): EditableReservation | null {
  if (!booking.vehicle || !booking.parkingSpot) return null;
  return {
    id: booking.id,
    status: booking.status,
    startTime: booking.startTime,
    endTime: booking.endTime,
    vehicleId: booking.vehicle.id,
    spotId: booking.parkingSpot.id,
    lotId: booking.parkingSpot.lotId,
    spotNumber: booking.parkingSpot.spotNumber,
  };
}

function pastWindow(record: HistoryRecord): string {
  const start = record.entryTime ?? record.date;
  return formatWindow(start, record.entryTime ? record.exitTime : null);
}

function pastWhere(record: HistoryRecord): string {
  if (!record.spotNumber) return record.lotName ?? "Unknown spot";
  return `${record.lotName ? `${record.lotName}, ` : ""}spot ${record.spotNumber}`;
}

function PastOutcome({
  record,
  onPay,
}: {
  record: HistoryRecord;
  onPay: (sessionId: string) => void;
}) {
  if (record.status === "cancelled") {
    return <span className="pill gray">Cancelled</span>;
  }
  if (record.amountDue === null) {
    return <span className="pill gray">Done</span>;
  }
  if (record.paymentStatus === "paid") {
    return (
      <span className="faint small">{formatCzk(record.amountDue)} · Paid</span>
    );
  }
  if (record.sessionId === null) {
    return <span className="pill gray">Done</span>;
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

// US 6 and US 11: the user's upcoming bookings, each with Change and Delete.
export default function Reservations() {
  const [bookings, setBookings] = useState<CurrentReservation[] | null>(null);
  const [lots, setLots] = useState<ParkingLot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [editing, setEditing] = useState<EditableReservation | null>(null);
  const [deleting, setDeleting] = useState<CurrentReservation | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [past, setPast] = useState<HistoryRecord[] | null>(null);
  const [pastError, setPastError] = useState<string | null>(null);
  const [pastReloadCount, setPastReloadCount] = useState(0);
  const [payingSessionId, setPayingSessionId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    Promise.all([reservationApi.current(), reservationApi.lots()]).then(
      ([bookingList, lotList]) => {
        if (ignore) return;
        setBookings(bookingList);
        setLots(lotList);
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

  useEffect(() => {
    let ignore = false;
    historyApi.list().then(
      (list) => {
        if (!ignore) {
          setPast(list);
          setPastError(null);
        }
      },
      (err: unknown) => {
        if (!ignore) {
          setPastError(errorMessage(err, "Loading failed. Please try again."));
        }
      },
    );
    return () => {
      ignore = true;
    };
  }, [reloadCount, pastReloadCount]);

  useEffect(() => {
    if (toast === null) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  function reload() {
    setError(null);
    setPastError(null);
    setReloadCount((count) => count + 1);
  }

  function where(booking: CurrentReservation): string {
    const spot = booking.parkingSpot;
    if (!spot) return "Unknown spot";
    const lot = lots.find((item) => item.id === spot.lotId);
    return `${lot ? `${lot.name}, ` : ""}spot ${spot.spotNumber}`;
  }

  function handleSaved() {
    setEditing(null);
    setToast("Booking updated.");
    reload();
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
      setBookings(
        (current) =>
          current?.filter((booking) => booking.id !== deleting.id) ?? null,
      );
      setDeleting(null);
      setToast("Booking deleted.");
    } catch (err) {
      setDeleteError(errorMessage(err, "Deleting failed. Please try again."));
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>My bookings</h1>
          <p>Change or delete a booking before it starts.</p>
        </div>
        <Link className="btn btn-primary" to="/book">
          Book a spot
        </Link>
      </div>

      <h2 className="section-title">Upcoming</h2>
      {error ? (
        <div role="alert" className="err">
          <p>{error}</p>
          <button type="button" className="btn btn-sm" onClick={reload}>
            Try again
          </button>
        </div>
      ) : bookings === null ? (
        <ListSkeleton label="Loading bookings…" trail="pill" />
      ) : bookings.length === 0 ? (
        <section className="card">
          <div className="empty">
            <p>No upcoming bookings.</p>
          </div>
        </section>
      ) : (
        <section className="card" aria-label="Upcoming bookings">
          {bookings.map((booking) => {
            const [label, pillClass] = statusPills[booking.status];
            const editable = isEditableReservation(booking)
              ? toEditable(booking)
              : null;
            return (
              <div key={booking.id} className="item">
                <div className="grow">
                  <div className="item-t">
                    <Link to={`/reservations/${booking.id}`}>
                      {where(booking)}
                    </Link>
                    {booking.parkingSpot?.type === "ev" && (
                      <span className="ev">
                        <Icon name="bolt" />
                        EV
                      </span>
                    )}
                  </div>
                  <div className="item-s tabular">
                    <span>
                      {formatWindow(booking.startTime, booking.endTime)}
                    </span>
                    {booking.vehicle && (
                      <Plate plate={booking.vehicle.licensePlate} />
                    )}
                  </div>
                </div>
                <span className={pillClass}>{label}</span>
                {booking.status === "reserved" && (
                  <div className="acts">
                    {editable && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setEditing(editable)}
                        aria-label={`Change booking for ${where(booking)}`}
                      >
                        Change
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setDeleting(booking)}
                      aria-label={`Delete booking for ${where(booking)}`}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      <h2 className="section-title">Past</h2>
      {pastError ? (
        <div role="alert" className="err">
          <p>{pastError}</p>
          <button type="button" className="btn btn-sm" onClick={reload}>
            Try again
          </button>
        </div>
      ) : past === null ? (
        <ListSkeleton label="Loading past bookings" rows={2} trail="pill" />
      ) : past.length === 0 ? (
        <section className="card">
          <div className="empty">
            <p>No past bookings yet.</p>
          </div>
        </section>
      ) : (
        <section className="card" aria-label="Past bookings">
          {past.map((record) => (
            <div key={record.reservationId} className="item">
              <div className="grow">
                <div className="item-t">
                  <Link to={`/reservations/${record.reservationId}`}>
                    {pastWhere(record)}
                  </Link>
                </div>
                <div className="item-s tabular">{pastWindow(record)}</div>
              </div>
              <PastOutcome record={record} onPay={setPayingSessionId} />
            </div>
          ))}
        </section>
      )}

      {editing && (
        <ReservationEditForm
          reservation={editing}
          onSaved={handleSaved}
          onCancel={() => setEditing(null)}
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
              {formatWindow(deleting.startTime, deleting.endTime)} will be free
              again for others.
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

      {payingSessionId && (
        <PayModal
          key={payingSessionId}
          sessionId={payingSessionId}
          onClose={() => setPayingSessionId(null)}
          onPaid={() => setPastReloadCount((count) => count + 1)}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

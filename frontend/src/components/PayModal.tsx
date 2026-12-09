import { type FormEvent, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { paymentApi } from "../api/paymentApi";
import type { Payment, PayOutcome } from "../types/payment";
import { formatCzk } from "../utils/reservationFormat";
import Icon from "./Icon";
import Modal from "./Modal";
import { Loading, Skel } from "./Skeleton";

type PayModalProps = {
  sessionId: string;
  onClose: () => void;
  onPaid: () => void;
};

type Feedback = {
  kind: "err" | "note";
  text: string;
};

const OUTCOMES: { value: PayOutcome; label: string }[] = [
  { value: "success", label: "Success" },
  { value: "failure", label: "Fail" },
  { value: "cancel", label: "Cancel" },
];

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

function formatDuration(entryIso: string, exitIso: string): string {
  const mins = Math.max(
    0,
    Math.floor(
      (new Date(exitIso).getTime() - new Date(entryIso).getTime()) / 60000,
    ),
  );
  const hours = Math.floor(mins / 60);
  const rem = String(mins % 60).padStart(2, "0");
  return `${hours} h ${rem} min`;
}

function where(payment: Payment): string {
  if (!payment.spot) return payment.lot?.name ?? "Unknown spot";
  return `${payment.lot ? `${payment.lot.name}, ` : ""}spot ${payment.spot.spotNumber}`;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

// US 9: pay for a completed parking session using the mocked payment provider.
export default function PayModal({
  sessionId,
  onClose,
  onPaid,
}: PayModalProps) {
  const [payment, setPayment] = useState<Payment | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [outcome, setOutcome] = useState<PayOutcome>("success");
  const [paying, setPaying] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [doneState, setDoneState] = useState<"paid" | "already-paid" | null>(
    null,
  );

  // Keep the latest onPaid callback in a ref so parent re-renders do not re-fetch.
  const onPaidRef = useRef(onPaid);
  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  useEffect(() => {
    let ignore = false;
    paymentApi.get(sessionId).then(
      (data) => {
        if (ignore) return;
        setPayment(data);
        if (data.status === "paid") {
          setDoneState("already-paid");
          onPaidRef.current();
        }
      },
      (err: unknown) => {
        if (ignore) return;
        setLoadError(
          errorMessage(
            err,
            "Could not load payment details. Please try again.",
          ),
        );
      },
    );
    return () => {
      ignore = true;
    };
  }, [sessionId, reloadCount]);

  function retryLoad() {
    setLoadError(null);
    setReloadCount((count) => count + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!payment || paying) return;

    setPaying(true);
    setFeedback(null);
    try {
      const result = await paymentApi.pay(sessionId, outcome);
      setPayment(result);
      if (result.outcome === "success" || result.status === "paid") {
        setDoneState("paid");
        onPaidRef.current();
      } else if (result.outcome === "cancel") {
        setFeedback({
          kind: "note",
          text: "Payment cancelled, nothing was charged",
        });
      } else {
        setFeedback({
          kind: "err",
          text: result.error ?? "Payment failed",
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        if (err.message.toLowerCase().includes("completed")) {
          setFeedback({ kind: "err", text: err.message });
        } else {
          setDoneState("already-paid");
          onPaidRef.current();
        }
      } else {
        setFeedback({
          kind: "err",
          text: errorMessage(err, "Payment failed. Please try again."),
        });
      }
    } finally {
      setPaying(false);
    }
  }

  const title =
    doneState === "paid"
      ? "Paid"
      : doneState === "already-paid"
        ? "Already paid"
        : "Pay for parking";

  return (
    <Modal title={title} onClose={onClose} busy={paying}>
      {loadError ? (
        <>
          <div className="modal-b">
            <div role="alert" className="err">
              {loadError}
            </div>
          </div>
          <div className="modal-f">
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={retryLoad}
            >
              Try again
            </button>
          </div>
        </>
      ) : payment === null ? (
        <>
          <div className="modal-b">
            <Loading label="Loading payment…">
              <div className="form">
                <div className="receipt">
                  <div>
                    <Skel className="w-40" />
                    <Skel className="w-30" />
                  </div>
                  <div>
                    <Skel className="w-60" />
                    <Skel className="w-30" />
                  </div>
                  <div>
                    <Skel className="w-30" />
                    <Skel className="w-30" />
                  </div>
                </div>
                <div className="stack">
                  <Skel className="w-40" />
                  <Skel className="skel-input" />
                </div>
                <div className="row">
                  <Skel className="skel-input" />
                  <Skel className="skel-input" />
                </div>
              </div>
            </Loading>
          </div>
          <div className="modal-f">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
          </div>
        </>
      ) : doneState !== null ? (
        <>
          <div className="modal-b">
            <div className="success">
              <span className="ok">
                <Icon name="check" />
              </span>
              <h3 role="status">
                {doneState === "already-paid"
                  ? "This session is already paid"
                  : `${formatCzk(payment.amountDue)} paid`}
              </h3>
              <p className="muted">
                {where(payment)}, {formatDay(payment.entryTime)}
              </p>
            </div>
          </div>
          <div className="modal-f">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={onClose}
            >
              Done
            </button>
          </div>
        </>
      ) : (
        <form className="form" onSubmit={handleSubmit} noValidate>
          <div className="modal-b">
            <div className="receipt" aria-label="Payment summary">
              <div>
                <span className="muted">{where(payment)}</span>
                <span>{formatDay(payment.entryTime)}</span>
              </div>
              <div>
                <span className="muted tabular">
                  Parked {formatTime(payment.entryTime)}–
                  {payment.exitTime ? formatTime(payment.exitTime) : "now"}
                </span>
                {payment.exitTime && (
                  <span className="tabular">
                    {formatDuration(payment.entryTime, payment.exitTime)}
                  </span>
                )}
              </div>
              <div>
                <span>Total</span>
                <span className="tabular">{formatCzk(payment.amountDue)}</span>
              </div>
            </div>

            {feedback && (
              <div
                role={feedback.kind === "err" ? "alert" : "status"}
                className={feedback.kind}
              >
                {feedback.text}
              </div>
            )}

            <div className="field">
              <label htmlFor="pay-card-number">Card number</label>
              <input
                id="pay-card-number"
                className="input tabular"
                defaultValue="4242 4242 4242 4242"
                inputMode="numeric"
                autoComplete="cc-number"
                disabled={paying}
              />
            </div>

            <div className="row">
              <div className="field">
                <label htmlFor="pay-card-expiry">Expiry</label>
                <input
                  id="pay-card-expiry"
                  className="input tabular"
                  defaultValue="12/28"
                  autoComplete="cc-exp"
                  disabled={paying}
                />
              </div>
              <div className="field">
                <label htmlFor="pay-card-cvc">CVC</label>
                <input
                  id="pay-card-cvc"
                  className="input tabular"
                  defaultValue="123"
                  inputMode="numeric"
                  autoComplete="cc-csc"
                  disabled={paying}
                />
              </div>
            </div>

            <span className="hint">Test mode, no real money</span>

            <div className="field">
              <span id="pay-demo-outcome" className="label">
                Demo outcome
              </span>
              <div
                className="seg"
                role="group"
                aria-labelledby="pay-demo-outcome"
              >
                {OUTCOMES.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    className={outcome === value ? "on" : undefined}
                    aria-pressed={outcome === value}
                    disabled={paying}
                    onClick={() => setOutcome(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="modal-f">
            <button
              type="button"
              className="btn"
              onClick={onClose}
              disabled={paying}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={paying}>
              {paying ? "Paying…" : `Pay ${formatCzk(payment.amountDue)}`}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

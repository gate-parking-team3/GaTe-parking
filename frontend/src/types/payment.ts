// Payment for one completed parking session (US 9, see docs/api/payments.md).
export type PaymentStatus = "unpaid" | "paid";

export type PayOutcome = "success" | "failure" | "cancel";

export interface Payment {
  sessionId: string;
  reservationId: string;
  lot: { id: string; name: string } | null;
  spot: { id: string; spotNumber: string } | null;
  entryTime: string;
  exitTime: string | null;
  // Whole Czech crowns (CZK), computed by the server.
  amountDue: number;
  currency: string;
  status: PaymentStatus;
  attempts: number;
  providerRef: string | null;
  paidAt: string | null;
}

export interface PayResult extends Payment {
  outcome: PayOutcome;
  error?: string;
}

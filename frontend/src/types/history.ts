// One finished parking from GET /api/history (US 2, see docs/api/history.md).
// Joined fields are null when the session, spot, lot or payment is missing.
export interface HistoryRecord {
  reservationId: string;
  sessionId: string | null;
  status: "completed" | "cancelled";
  // Entry time for a completed parking, planned start for a cancelled one.
  date: string;
  entryTime: string | null;
  exitTime: string | null;
  spotId: string | null;
  spotNumber: string | null;
  lotId: string | null;
  lotName: string | null;
  // Whole Czech crowns (CZK).
  amountDue: number | null;
  pricePaid: number | null;
  paymentStatus: "paid" | "unpaid" | null;
}

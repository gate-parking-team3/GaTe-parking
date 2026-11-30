import mongoose, { type InferSchemaType, type Model } from "mongoose";

export const PAYMENT_STATUSES = ["unpaid", "paid"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

// A charge for one completed parking session. At most one exists per session.
// A successful payment freezes amountDue and status; a failure or cancellation
// leaves status "unpaid" and only raises attempts, so the user can retry.
const paymentSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true },
    reservationId: { type: String, required: true },
    userId: { type: String, required: true },
    amountDue: { type: Number, required: true },
    currency: { type: String, required: true, default: "CZK" },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: "unpaid",
      required: true,
    },
    attempts: { type: Number, default: 0, required: true },
    providerRef: { type: String, default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);
paymentSchema.index({ userId: 1, createdAt: -1 });

export type PaymentSchemaFields = InferSchemaType<typeof paymentSchema>;

export const PaymentModel: Model<PaymentSchemaFields> =
  (mongoose.models.Payment as Model<PaymentSchemaFields> | undefined) ??
  mongoose.model<PaymentSchemaFields>("Payment", paymentSchema);

import type { Payment, PayOutcome, PayResult } from "../types/payment";
import { apiClient } from "./client";

export const paymentApi = {
  get: (sessionId: string) =>
    apiClient.get<Payment>(
      `/payments/sessions/${encodeURIComponent(sessionId)}`,
    ),
  pay: (sessionId: string, outcome: PayOutcome) =>
    apiClient.post<PayResult>(
      `/payments/sessions/${encodeURIComponent(sessionId)}/pay`,
      { outcome },
    ),
};

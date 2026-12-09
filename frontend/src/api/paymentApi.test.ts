import type { Payment, PayResult } from "../types/payment";
import { apiClient } from "./client";
import { paymentApi } from "./paymentApi";

const samplePayment: Payment = {
  sessionId: "ses-1",
  reservationId: "res-1",
  lot: { id: "lot-1", name: "Main lot" },
  spot: { id: "spot-1", spotNumber: "A1" },
  entryTime: "2026-11-10T09:02:13.000Z",
  exitTime: "2026-11-10T12:00:00.000Z",
  amountDue: 300,
  currency: "CZK",
  status: "unpaid",
  attempts: 0,
  providerRef: null,
  paidAt: null,
};

describe("paymentApi", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches the payment for a session", async () => {
    const get = vi.spyOn(apiClient, "get").mockResolvedValue(samplePayment);

    const res = await paymentApi.get("ses-1");
    expect(res).toEqual(samplePayment);
    expect(get).toHaveBeenCalledWith("/payments/sessions/ses-1");
  });

  it("encodes sessionId when fetching or paying", async () => {
    const get = vi.spyOn(apiClient, "get").mockResolvedValue(samplePayment);
    const result: PayResult = {
      ...samplePayment,
      status: "paid",
      attempts: 1,
      providerRef: "mock-ref-1",
      paidAt: "2026-11-10T12:05:00.000Z",
      outcome: "success",
    };
    const post = vi.spyOn(apiClient, "post").mockResolvedValue(result);

    await paymentApi.get("a/b");
    expect(get).toHaveBeenCalledWith("/payments/sessions/a%2Fb");

    const paid = await paymentApi.pay("a/b", "success");
    expect(paid).toEqual(result);
    expect(post).toHaveBeenCalledWith("/payments/sessions/a%2Fb/pay", {
      outcome: "success",
    });
  });

  it("posts the requested outcome to pay for a session", async () => {
    const result: PayResult = {
      ...samplePayment,
      attempts: 1,
      outcome: "failure",
      error: "Payment failed",
    };
    const post = vi.spyOn(apiClient, "post").mockResolvedValue(result);

    const res = await paymentApi.pay("ses-1", "failure");
    expect(res).toEqual(result);
    expect(post).toHaveBeenCalledWith("/payments/sessions/ses-1/pay", {
      outcome: "failure",
    });
  });
});

// US 9: the payment provider is mocked (see docs/SCOPE.md — no real money).
// The client passes the outcome it wants the mock to produce, so the demo and
// the tests can both walk the success and failure paths. A real provider would
// replace `pay` with a card gateway call and live behind the same interface.
export type MockPaymentOutcome = "success" | "failure" | "cancel";

export type PaymentResolution =
  { paid: true; providerRef: string } | { paid: false; error: string };

export interface PaymentProvider {
  pay(input: {
    outcome: MockPaymentOutcome;
    amount: number;
    currency: string;
  }): Promise<PaymentResolution>;
}

export function mockPaymentProvider(): PaymentProvider {
  return {
    async pay({ outcome }) {
      if (outcome === "success") {
        return {
          paid: true,
          providerRef: `mock-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        };
      }
      return {
        paid: false,
        error: outcome === "failure" ? "Payment failed" : "Payment cancelled",
      };
    },
  };
}

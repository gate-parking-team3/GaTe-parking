import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../api/client";
import { paymentApi } from "../api/paymentApi";
import type { Payment, PayResult } from "../types/payment";
import PayModal from "./PayModal";

const samplePayment: Payment = {
  sessionId: "ses-1",
  reservationId: "res-1",
  lot: { id: "lot-1", name: "Main lot" },
  spot: { id: "spot-1", spotNumber: "A1" },
  entryTime: new Date("2026-11-10T09:02").toISOString(),
  exitTime: new Date("2026-11-10T12:00").toISOString(),
  amountDue: 300,
  currency: "CZK",
  status: "unpaid",
  attempts: 0,
  providerRef: null,
  paidAt: null,
};

function paidResult(overrides: Partial<PayResult> = {}): PayResult {
  return {
    ...samplePayment,
    status: "paid",
    attempts: 1,
    providerRef: "mock-ref-1",
    paidAt: new Date("2026-11-10T12:05").toISOString(),
    outcome: "success",
    ...overrides,
  };
}

describe("PayModal", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a loading skeleton while fetching payment details", () => {
    vi.spyOn(paymentApi, "get").mockImplementation(() => new Promise(() => {}));

    render(<PayModal sessionId="ses-1" onClose={vi.fn()} onPaid={vi.fn()} />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading payment…");
  });

  it("shows an error when loading fails and retries on click", async () => {
    const get = vi
      .spyOn(paymentApi, "get")
      .mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0))
      .mockResolvedValueOnce(samplePayment);
    const user = userEvent.setup();

    render(<PayModal sessionId="ses-1" onClose={vi.fn()} onPaid={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot reach the server.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Main lot, spot A1")).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("renders receipt, decorative card inputs, and demo outcome control", async () => {
    vi.spyOn(paymentApi, "get").mockResolvedValue(samplePayment);

    render(<PayModal sessionId="ses-1" onClose={vi.fn()} onPaid={vi.fn()} />);

    const summary = await screen.findByLabelText("Payment summary");
    expect(summary).toHaveTextContent("Main lot, spot A1");
    expect(summary).toHaveTextContent("Tue, 10 Nov 2026");
    expect(summary).toHaveTextContent("Parked 09:02–12:00");
    expect(summary).toHaveTextContent("2 h 58 min");
    expect(summary).toHaveTextContent("Total");
    expect(summary).toHaveTextContent("300 Kč");

    expect(screen.getByLabelText("Card number")).toBeInTheDocument();
    expect(screen.getByLabelText("Expiry")).toBeInTheDocument();
    expect(screen.getByLabelText("CVC")).toBeInTheDocument();
    expect(screen.getByText("Test mode, no real money")).toBeInTheDocument();

    const group = screen.getByRole("group", { name: "Demo outcome" });
    expect(
      within(group).getByRole("button", { name: "Success" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "Fail" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(
      within(group).getByRole("button", { name: "Cancel" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("handles missing lot and spot gracefully", async () => {
    vi.spyOn(paymentApi, "get").mockResolvedValue({
      ...samplePayment,
      lot: null,
      spot: null,
    });

    render(<PayModal sessionId="ses-1" onClose={vi.fn()} onPaid={vi.fn()} />);

    expect(await screen.findByText("Unknown spot")).toBeInTheDocument();
  });

  it("disables pay button, controls, and modal closing while payment is in flight", async () => {
    vi.spyOn(paymentApi, "get").mockResolvedValue(samplePayment);
    let resolvePay!: (value: PayResult) => void;
    const paySpy = vi.spyOn(paymentApi, "pay").mockImplementation(
      () =>
        new Promise<PayResult>((resolve) => {
          resolvePay = resolve;
        }),
    );
    const onClose = vi.fn();
    const onPaid = vi.fn();
    const user = userEvent.setup();

    render(<PayModal sessionId="ses-1" onClose={onClose} onPaid={onPaid} />);

    const payBtn = await screen.findByRole("button", { name: "Pay 300 Kč" });
    await user.click(payBtn);

    expect(paySpy).toHaveBeenCalledTimes(1);
    expect(payBtn).toBeDisabled();
    expect(payBtn).toHaveTextContent("Paying…");
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
    expect(screen.getByLabelText("Card number")).toBeDisabled();
    expect(screen.getByLabelText("Expiry")).toBeDisabled();
    expect(screen.getByLabelText("CVC")).toBeDisabled();

    const group = screen.getByRole("group", { name: "Demo outcome" });
    for (const label of ["Success", "Fail", "Cancel"]) {
      expect(within(group).getByRole("button", { name: label })).toBeDisabled();
    }

    // Footer Cancel button is also disabled while busy.
    const cancelButtons = screen.getAllByRole("button", { name: "Cancel" });
    for (const btn of cancelButtons) {
      expect(btn).toBeDisabled();
    }

    // Escape and backdrop clicks do not close the modal while busy.
    await user.keyboard("{Escape}");
    const backdrop = screen.getByRole("dialog").parentElement as HTMLElement;
    await user.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();

    resolvePay(paidResult());
    expect(await screen.findByRole("status")).toHaveTextContent("300 Kč paid");
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("pays successfully, calls onPaid, and closes on Done", async () => {
    vi.spyOn(paymentApi, "get").mockResolvedValue(samplePayment);
    const paySpy = vi.spyOn(paymentApi, "pay").mockResolvedValue(paidResult());
    const onClose = vi.fn();
    const onPaid = vi.fn();
    const user = userEvent.setup();

    render(<PayModal sessionId="ses-1" onClose={onClose} onPaid={onPaid} />);

    await user.click(await screen.findByRole("button", { name: "Pay 300 Kč" }));

    expect(paySpy).toHaveBeenCalledWith("ses-1", "success");
    expect(await screen.findByRole("status")).toHaveTextContent("300 Kč paid");
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows an error on failure, stays open, and allows retry", async () => {
    vi.spyOn(paymentApi, "get").mockResolvedValue(samplePayment);
    const paySpy = vi
      .spyOn(paymentApi, "pay")
      .mockResolvedValueOnce({
        ...samplePayment,
        attempts: 1,
        outcome: "failure",
        error: "Payment failed",
      })
      .mockResolvedValueOnce(paidResult({ attempts: 2 }));
    const onPaid = vi.fn();
    const user = userEvent.setup();

    render(<PayModal sessionId="ses-1" onClose={vi.fn()} onPaid={onPaid} />);

    const group = await screen.findByRole("group", { name: "Demo outcome" });
    await user.click(within(group).getByRole("button", { name: "Fail" }));
    await user.click(screen.getByRole("button", { name: "Pay 300 Kč" }));

    expect(paySpy).toHaveBeenNthCalledWith(1, "ses-1", "failure");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("err");
    expect(alert).toHaveTextContent("Payment failed");
    expect(onPaid).not.toHaveBeenCalled();

    // Retry with Success.
    await user.click(within(group).getByRole("button", { name: "Success" }));
    await user.click(screen.getByRole("button", { name: "Pay 300 Kč" }));

    expect(paySpy).toHaveBeenNthCalledWith(2, "ses-1", "success");
    expect(await screen.findByRole("status")).toHaveTextContent("300 Kč paid");
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("shows a neutral note when payment is cancelled and stays open", async () => {
    vi.spyOn(paymentApi, "get").mockResolvedValue(samplePayment);
    const paySpy = vi.spyOn(paymentApi, "pay").mockResolvedValue({
      ...samplePayment,
      attempts: 1,
      outcome: "cancel",
      error: "Payment cancelled",
    });
    const onPaid = vi.fn();
    const user = userEvent.setup();

    render(<PayModal sessionId="ses-1" onClose={vi.fn()} onPaid={onPaid} />);

    const group = await screen.findByRole("group", { name: "Demo outcome" });
    await user.click(within(group).getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Pay 300 Kč" }));

    expect(paySpy).toHaveBeenCalledWith("ses-1", "cancel");
    const note = await screen.findByRole("status");
    expect(note).toHaveClass("note");
    expect(note).toHaveTextContent("Payment cancelled, nothing was charged");
    expect(onPaid).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Pay 300 Kč" }),
    ).toBeInTheDocument();
  });

  it("shows already paid and calls onPaid on 409 already paid", async () => {
    vi.spyOn(paymentApi, "get").mockResolvedValue(samplePayment);
    vi.spyOn(paymentApi, "pay").mockRejectedValue(
      new ApiError("This session is already paid", 409),
    );
    const onPaid = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(<PayModal sessionId="ses-1" onClose={onClose} onPaid={onPaid} />);

    await user.click(await screen.findByRole("button", { name: "Pay 300 Kč" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "This session is already paid",
    );
    expect(onPaid).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows an error on 409 not completed without calling onPaid", async () => {
    vi.spyOn(paymentApi, "get").mockResolvedValue(samplePayment);
    vi.spyOn(paymentApi, "pay").mockRejectedValue(
      new ApiError("Only a completed session can be paid", 409),
    );
    const onPaid = vi.fn();
    const user = userEvent.setup();

    render(<PayModal sessionId="ses-1" onClose={vi.fn()} onPaid={onPaid} />);

    await user.click(await screen.findByRole("button", { name: "Pay 300 Kč" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Only a completed session can be paid",
    );
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("shows already paid when GET returns a paid session", async () => {
    vi.spyOn(paymentApi, "get").mockResolvedValue({
      ...samplePayment,
      status: "paid",
      paidAt: new Date("2026-11-10T12:05").toISOString(),
    });
    const onPaid = vi.fn();

    render(<PayModal sessionId="ses-1" onClose={vi.fn()} onPaid={onPaid} />);

    expect(
      await screen.findByText("This session is already paid"),
    ).toBeInTheDocument();
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, "You can only pay for your own session"],
    [404, "Parking session not found"],
    [0, "Cannot reach the server. Please try again."],
  ])("shows %i errors in .err without calling onPaid", async (status, msg) => {
    vi.spyOn(paymentApi, "get").mockResolvedValue(samplePayment);
    vi.spyOn(paymentApi, "pay").mockRejectedValue(new ApiError(msg, status));
    const onPaid = vi.fn();
    const user = userEvent.setup();

    render(<PayModal sessionId="ses-1" onClose={vi.fn()} onPaid={onPaid} />);

    await user.click(await screen.findByRole("button", { name: "Pay 300 Kč" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("err");
    expect(alert).toHaveTextContent(msg);
    expect(onPaid).not.toHaveBeenCalled();
  });
});

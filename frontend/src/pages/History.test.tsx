import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../api/client";
import { historyApi } from "../api/historyApi";
import { paymentApi } from "../api/paymentApi";
import type { HistoryRecord } from "../types/history";
import type { Payment, PayResult } from "../types/payment";
import History from "./History";

const paid: HistoryRecord = {
  reservationId: "res-1",
  sessionId: "ses-1",
  status: "completed",
  date: new Date("2026-11-10T09:02").toISOString(),
  entryTime: new Date("2026-11-10T09:02").toISOString(),
  exitTime: new Date("2026-11-10T12:00").toISOString(),
  spotId: "spot-1",
  spotNumber: "A1",
  lotId: "lot-1",
  lotName: "Main lot",
  amountDue: 300,
  pricePaid: 300,
  paymentStatus: "paid",
};

const unpaid: HistoryRecord = {
  ...paid,
  reservationId: "res-2",
  sessionId: "ses-2",
  spotNumber: "A2",
  amountDue: 1200,
  pricePaid: 0,
  paymentStatus: "unpaid",
};

const unpaidNoRecord: HistoryRecord = {
  ...unpaid,
  reservationId: "res-4",
  sessionId: "ses-4",
  spotNumber: "A4",
  amountDue: 400,
  paymentStatus: null,
};

const unpaidWithoutSession: HistoryRecord = {
  ...unpaid,
  reservationId: "res-5",
  sessionId: null,
  spotNumber: "A5",
  amountDue: 500,
  paymentStatus: "unpaid",
};

const cancelled: HistoryRecord = {
  ...paid,
  reservationId: "res-3",
  sessionId: null,
  status: "cancelled",
  date: new Date("2026-11-08T08:00").toISOString(),
  entryTime: null,
  exitTime: null,
  spotNumber: "E1",
  amountDue: null,
  pricePaid: null,
  paymentStatus: null,
};

const unpaidPayment: Payment = {
  sessionId: "ses-2",
  reservationId: "res-2",
  lot: { id: "lot-1", name: "Main lot" },
  spot: { id: "spot-2", spotNumber: "A2" },
  entryTime: unpaid.entryTime!,
  exitTime: unpaid.exitTime!,
  amountDue: 1200,
  currency: "CZK",
  status: "unpaid",
  attempts: 0,
  providerRef: null,
  paidAt: null,
};

function row(name: string): HTMLElement {
  return screen.getByText(name).closest(".item") as HTMLElement;
}

describe("History", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows Pay button only for unpaid completed rows with a sessionId", async () => {
    vi.spyOn(historyApi, "list").mockResolvedValue([
      paid,
      unpaid,
      unpaidNoRecord,
      unpaidWithoutSession,
      cancelled,
    ]);
    render(<History />);

    await screen.findByText("Main lot, spot A1");
    const paidRow = row("Main lot, spot A1");
    expect(paidRow).toHaveTextContent("Tue, 10 Nov 2026, 09:02–12:00");
    expect(paidRow).toHaveTextContent("300 Kč · Paid");
    expect(within(paidRow).queryByRole("button")).not.toBeInTheDocument();

    const due = row("Main lot, spot A2");
    expect(
      within(due).getByRole("button", { name: "Pay 1,200 Kč" }),
    ).toBeInTheDocument();

    const dueNullStatus = row("Main lot, spot A4");
    expect(
      within(dueNullStatus).getByRole("button", { name: "Pay 400 Kč" }),
    ).toBeInTheDocument();

    // Missing sessionId skips the Pay button and falls back to the plain status.
    const noSession = row("Main lot, spot A5");
    expect(within(noSession).queryByRole("button")).not.toBeInTheDocument();
    expect(within(noSession).getByText("500 Kč")).toBeInTheDocument();
    expect(within(noSession).getByText("Not paid")).toBeInTheDocument();

    const gone = row("Main lot, spot E1");
    expect(gone).toHaveTextContent("Sun, 8 Nov 2026");
    expect(within(gone).getByText("Cancelled")).toBeInTheDocument();
    expect(within(gone).queryByRole("button")).not.toBeInTheDocument();
  });

  it("pays an unpaid row, keeps the paid modal open during reload without list skeleton, and flips the row to Paid", async () => {
    const unpaidAfterPaid: HistoryRecord = {
      ...unpaid,
      pricePaid: 1200,
      paymentStatus: "paid",
    };
    let resolveReload!: (records: HistoryRecord[]) => void;
    const listSpy = vi
      .spyOn(historyApi, "list")
      .mockResolvedValueOnce([paid, unpaid])
      .mockImplementationOnce(
        () =>
          new Promise<HistoryRecord[]>((resolve) => {
            resolveReload = resolve;
          }),
      );
    vi.spyOn(paymentApi, "get").mockResolvedValue(unpaidPayment);
    const payResult: PayResult = {
      ...unpaidPayment,
      status: "paid",
      attempts: 1,
      providerRef: "mock-ref-2",
      paidAt: new Date("2026-11-10T12:10").toISOString(),
      outcome: "success",
    };
    vi.spyOn(paymentApi, "pay").mockResolvedValue(payResult);
    const user = userEvent.setup();

    render(<History />);

    const payRowBtn = await screen.findByRole("button", {
      name: "Pay 1,200 Kč",
    });
    await user.click(payRowBtn);

    const dialog = await screen.findByRole("dialog", {
      name: "Pay for parking",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Pay 1,200 Kč" }),
    );

    // Success view stays open while the list reloads in the background.
    expect(await screen.findByRole("status")).toHaveTextContent(
      "1,200 Kč paid",
    );
    expect(listSpy).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Loading history…")).not.toBeInTheDocument();

    resolveReload([paid, unpaidAfterPaid]);

    // Still showing the Paid confirmation until the user clicks Done.
    expect(screen.getByRole("dialog", { name: "Paid" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const updated = row("Main lot, spot A2");
    expect(updated).toHaveTextContent("1,200 Kč · Paid");
    expect(within(updated).queryByRole("button")).not.toBeInTheDocument();
  });

  it("still shows a parking whose spot or charge is missing", async () => {
    vi.spyOn(historyApi, "list").mockResolvedValue([
      { ...paid, spotNumber: null, lotName: null, amountDue: null },
    ]);
    render(<History />);

    await screen.findByText("Unknown spot");
    const item = row("Unknown spot");
    expect(within(item).getByText("Done")).toBeInTheDocument();
    expect(within(item).queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    vi.spyOn(historyApi, "list").mockResolvedValue([]);
    render(<History />);

    expect(
      await screen.findByText("Your finished parkings will show up here."),
    ).toBeInTheDocument();
  });

  it("shows why history could not be loaded and retries", async () => {
    vi.spyOn(historyApi, "list")
      .mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0))
      .mockResolvedValue([paid]);
    const user = userEvent.setup();
    render(<History />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot reach the server.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Main lot, spot A1")).toBeInTheDocument();
  });
});

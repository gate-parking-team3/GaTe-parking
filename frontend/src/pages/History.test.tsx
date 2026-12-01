import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../api/client";
import { historyApi } from "../api/historyApi";
import type { HistoryRecord } from "../types/history";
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

function row(name: string): HTMLElement {
  return screen.getByText(name).closest(".item") as HTMLElement;
}

describe("History", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists finished parkings with time and payment", async () => {
    vi.spyOn(historyApi, "list").mockResolvedValue([paid, unpaid, cancelled]);
    render(<History />);

    await screen.findByText("Main lot, spot A1");
    expect(row("Main lot, spot A1")).toHaveTextContent(
      "Tue, 10 Nov 2026, 09:02–12:00",
    );
    expect(row("Main lot, spot A1")).toHaveTextContent("300 Kč · Paid");

    const due = row("Main lot, spot A2");
    expect(within(due).getByText("1,200 Kč")).toBeInTheDocument();
    expect(within(due).getByText("Not paid")).toBeInTheDocument();

    const gone = row("Main lot, spot E1");
    expect(gone).toHaveTextContent("Sun, 8 Nov 2026");
    expect(within(gone).getByText("Cancelled")).toBeInTheDocument();
  });

  it("still shows a parking whose spot or charge is missing", async () => {
    vi.spyOn(historyApi, "list").mockResolvedValue([
      { ...paid, spotNumber: null, lotName: null, amountDue: null },
    ]);
    render(<History />);

    await screen.findByText("Unknown spot");
    const item = row("Unknown spot");
    expect(within(item).getByText("Done")).toBeInTheDocument();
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

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { ApiError } from "../api/client";
import { historyApi } from "../api/historyApi";
import { paymentApi } from "../api/paymentApi";
import type { HistoryRecord } from "../types/history";
import type { Payment, PayResult } from "../types/payment";
import { reservationApi } from "../api/reservationApi";
import { vehicleApi } from "../api/vehicleApi";
import type { CurrentReservation, ParkingLot } from "../types/reservation";
import Reservations from "./Reservations";

const lots: ParkingLot[] = [
  {
    id: "lot-1",
    name: "Main lot",
    address: "Main street 1",
    totalCapacity: 12,
    evCapacity: 2,
    disabledCapacity: 1,
  },
];

const upcoming: CurrentReservation = {
  id: "res-1",
  status: "reserved",
  startTime: new Date("2099-01-10T09:00").toISOString(),
  endTime: new Date("2099-01-10T11:00").toISOString(),
  vehicle: {
    id: "car-1",
    licensePlate: "1AB2345",
    brand: "Škoda",
    model: "Octavia",
    engineType: "combustion",
    size: "standard",
  },
  parkingSpot: {
    id: "spot-1",
    spotNumber: "E1",
    type: "ev",
    size: "standard",
    lotId: "lot-1",
  },
};

const parked: CurrentReservation = {
  ...upcoming,
  id: "res-2",
  status: "active",
  startTime: new Date("2000-01-10T09:00").toISOString(),
  parkingSpot: {
    id: "spot-2",
    spotNumber: "A2",
    type: "standard",
    size: "standard",
    lotId: "lot-1",
  },
};

const pastRecord: HistoryRecord = {
  reservationId: "res-9",
  sessionId: "s-9",
  status: "completed",
  date: new Date("2025-03-04T09:00").toISOString(),
  entryTime: null,
  exitTime: null,
  spotId: "spot-9",
  spotNumber: "B9",
  lotId: "lot-1",
  lotName: "Main lot",
  amountDue: null,
  pricePaid: null,
  paymentStatus: null,
};

const cancelledRecord: HistoryRecord = {
  ...pastRecord,
  reservationId: "res-10",
  status: "cancelled",
  spotNumber: "C3",
};

function renderPage() {
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Reservations />} />
        <Route path="/reservations/:id" element={<p>Booking detail page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function findRow(spot: string) {
  const text = await screen.findByText(`Main lot, spot ${spot}`);
  return text.closest(".item") as HTMLElement;
}

describe("Reservations", () => {
  beforeEach(() => {
    vi.spyOn(reservationApi, "current").mockResolvedValue([upcoming, parked]);
    vi.spyOn(reservationApi, "lots").mockResolvedValue(lots);
    vi.spyOn(historyApi, "list").mockResolvedValue([
      pastRecord,
      cancelledRecord,
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists upcoming bookings with their status", async () => {
    renderPage();

    const row = await findRow("E1");
    expect(within(row).getByText("Booked")).toBeInTheDocument();
    expect(within(row).getByText("EV")).toBeInTheDocument();
    expect(within(row).getByText("1AB 2345")).toBeInTheDocument();
    expect(within(await findRow("A2")).getByText("Parked")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Book a spot" })).toHaveAttribute(
      "href",
      "/book",
    );
  });

  it("offers Change and Delete only for bookings that are not parked", async () => {
    renderPage();

    const row = await findRow("E1");
    expect(within(row).getByRole("button", { name: /Change/ })).toBeVisible();
    expect(within(row).getByRole("button", { name: /Delete/ })).toBeVisible();
    expect(
      within(await findRow("A2")).queryByRole("button"),
    ).not.toBeInTheDocument();
  });

  it("links each booking to its detail page", async () => {
    renderPage();

    const row = await findRow("E1");
    expect(
      within(row).getByRole("link", { name: "Main lot, spot E1" }),
    ).toHaveAttribute("href", "/reservations/res-1");
  });

  it("lists past bookings with status pills and links", async () => {
    renderPage();

    const done = (await screen.findByText("Main lot, spot B9")).closest(
      ".item",
    ) as HTMLElement;
    expect(within(done).getByText("Done")).toBeInTheDocument();
    expect(
      within(done).getByText(/^\w{3} \d{1,2} \w{3}, \d{2}:\d{2}$/),
    ).toBeInTheDocument();
    expect(within(done).getByRole("link")).toHaveAttribute(
      "href",
      "/reservations/res-9",
    );
    const cancelled = screen
      .getByText("Main lot, spot C3")
      .closest(".item") as HTMLElement;
    expect(within(cancelled).getByText("Cancelled")).toBeInTheDocument();
  });

  it("shows an empty state for past bookings", async () => {
    vi.spyOn(historyApi, "list").mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText("No past bookings yet."),
    ).toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    vi.spyOn(reservationApi, "current").mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText("No upcoming bookings."),
    ).toBeInTheDocument();
  });

  it("deletes a booking after confirmation", async () => {
    const remove = vi.spyOn(reservationApi, "remove").mockResolvedValue();
    const user = userEvent.setup();
    renderPage();

    await user.click(
      within(await findRow("E1")).getByRole("button", { name: /Delete/ }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Delete this booking?",
    });
    expect(dialog).toHaveTextContent("will be free again for others");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete booking" }),
    );

    expect(remove).toHaveBeenCalledWith("res-1");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Booking deleted.",
    );
    expect(screen.queryByText("Main lot, spot E1")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the booking when the user says Keep it", async () => {
    const remove = vi.spyOn(reservationApi, "remove");
    const user = userEvent.setup();
    renderPage();

    await user.click(
      within(await findRow("E1")).getByRole("button", { name: /Delete/ }),
    );
    await user.click(screen.getByRole("button", { name: "Keep it" }));

    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByText("Main lot, spot E1")).toBeInTheDocument();
  });

  it("shows why a delete failed and keeps the dialog open", async () => {
    vi.spyOn(reservationApi, "remove").mockRejectedValue(
      new ApiError("Parking is in progress", 409),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(
      within(await findRow("E1")).getByRole("button", { name: /Delete/ }),
    );
    await user.click(screen.getByRole("button", { name: "Delete booking" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Parking is in progress",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("opens the change dialog and reloads after saving", async () => {
    vi.spyOn(vehicleApi, "list").mockResolvedValue([]);
    vi.spyOn(reservationApi, "availableSpots").mockResolvedValue([]);
    vi.spyOn(reservationApi, "update").mockResolvedValue({
      id: "res-1",
      userId: "user-1",
      vehicleId: "car-1",
      spotId: "spot-1",
      lotId: "lot-1",
      status: "reserved",
      startTime: upcoming.startTime,
      endTime: new Date("2099-01-10T12:00").toISOString(),
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(
      within(await findRow("E1")).getByRole("button", { name: /Change/ }),
    );
    const dialog = screen.getByRole("dialog", { name: "Change booking" });
    fireEvent.change(within(dialog).getByLabelText("To"), {
      target: { value: "12:00" },
    });
    await within(dialog).findByRole("option", { name: "E1 (now)" });
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Booking updated.",
    );
    expect(reservationApi.current).toHaveBeenCalledTimes(2);
  });

  it("shows why bookings could not be loaded and retries", async () => {
    vi.spyOn(reservationApi, "current")
      .mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0))
      .mockResolvedValue([upcoming]);
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot reach the server.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await findRow("E1")).toBeInTheDocument();
  });

  describe("past payments", () => {
    const unpaidPast: HistoryRecord = {
      ...pastRecord,
      reservationId: "res-11",
      sessionId: "ses-11",
      spotNumber: "D1",
      entryTime: new Date("2025-03-05T09:00").toISOString(),
      exitTime: new Date("2025-03-05T13:00").toISOString(),
      amountDue: 400,
      pricePaid: 0,
      paymentStatus: "unpaid",
    };

    const paidPast: HistoryRecord = {
      ...unpaidPast,
      reservationId: "res-12",
      sessionId: "ses-12",
      spotNumber: "D2",
      amountDue: 300,
      pricePaid: 300,
      paymentStatus: "paid",
    };

    const unpaidPayment: Payment = {
      sessionId: "ses-11",
      reservationId: "res-11",
      lot: { id: "lot-1", name: "Main lot" },
      spot: { id: "spot-11", spotNumber: "D1" },
      entryTime: unpaidPast.entryTime!,
      exitTime: unpaidPast.exitTime!,
      amountDue: 400,
      currency: "CZK",
      status: "unpaid",
      attempts: 0,
      providerRef: null,
      paidAt: null,
    };

    it("shows Pay button only for unpaid completed rows and Paid label for paid rows", async () => {
      vi.spyOn(historyApi, "list").mockResolvedValue([
        unpaidPast,
        paidPast,
        {
          ...unpaidPast,
          reservationId: "res-13",
          sessionId: null,
          spotNumber: "D3",
        },
        pastRecord,
        cancelledRecord,
      ]);
      renderPage();

      const dueRow = await findRow("D1");
      expect(
        within(dueRow).getByRole("button", { name: "Pay 400 Kč" }),
      ).toBeInTheDocument();

      const paidRow = await findRow("D2");
      expect(paidRow).toHaveTextContent("300 Kč · Paid");
      expect(within(paidRow).queryByRole("button")).not.toBeInTheDocument();

      const noSessionRow = await findRow("D3");
      expect(within(noSessionRow).getByText("Done")).toBeInTheDocument();
      expect(
        within(noSessionRow).queryByRole("button"),
      ).not.toBeInTheDocument();

      const nullAmountRow = await findRow("B9");
      expect(within(nullAmountRow).getByText("Done")).toBeInTheDocument();
      expect(
        within(nullAmountRow).queryByRole("button"),
      ).not.toBeInTheDocument();

      const cancelledRow = await findRow("C3");
      expect(within(cancelledRow).getByText("Cancelled")).toBeInTheDocument();
      expect(
        within(cancelledRow).queryByRole("button"),
      ).not.toBeInTheDocument();
    });

    it("opens PayModal without navigating when Pay is clicked and updates row to Paid", async () => {
      const historySpy = vi
        .spyOn(historyApi, "list")
        .mockResolvedValueOnce([unpaidPast, paidPast])
        .mockResolvedValueOnce([
          { ...unpaidPast, pricePaid: 400, paymentStatus: "paid" },
          paidPast,
        ]);
      vi.spyOn(paymentApi, "get").mockResolvedValue(unpaidPayment);
      const payResult: PayResult = {
        ...unpaidPayment,
        status: "paid",
        attempts: 1,
        providerRef: "mock-ref-11",
        paidAt: new Date("2025-03-05T13:05").toISOString(),
        outcome: "success",
      };
      vi.spyOn(paymentApi, "pay").mockResolvedValue(payResult);
      const user = userEvent.setup();
      renderPage();

      const dueRow = await findRow("D1");
      await user.click(
        within(dueRow).getByRole("button", { name: "Pay 400 Kč" }),
      );

      // Clicking Pay opens the modal and does not navigate to the detail route.
      expect(screen.queryByText("Booking detail page")).not.toBeInTheDocument();
      const dialog = await screen.findByRole("dialog", {
        name: "Pay for parking",
      });
      await user.click(
        within(dialog).getByRole("button", { name: "Pay 400 Kč" }),
      );

      expect(await screen.findByRole("status")).toHaveTextContent(
        "400 Kč paid",
      );
      expect(historySpy).toHaveBeenCalledTimes(2);
      expect(
        screen.queryByText("Loading past bookings"),
      ).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Done" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      const updatedRow = await findRow("D1");
      expect(updatedRow).toHaveTextContent("400 Kč · Paid");
      expect(within(updatedRow).queryByRole("button")).not.toBeInTheDocument();
    });

    it("keeps the row link navigating to the booking detail page", async () => {
      vi.spyOn(historyApi, "list").mockResolvedValue([unpaidPast]);
      const user = userEvent.setup();
      renderPage();

      const dueRow = await findRow("D1");
      await user.click(
        within(dueRow).getByRole("link", { name: "Main lot, spot D1" }),
      );

      expect(
        await screen.findByText("Booking detail page"),
      ).toBeInTheDocument();
    });
  });
});

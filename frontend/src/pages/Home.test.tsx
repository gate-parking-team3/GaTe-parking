import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { ApiError } from "../api/client";
import { historyApi } from "../api/historyApi";
import { lotApi } from "../api/lotApi";
import { paymentApi } from "../api/paymentApi";
import { reservationApi } from "../api/reservationApi";
import type { HistoryRecord } from "../types/history";
import type { ParkingLot } from "../types/lot";
import type { Payment, PayResult } from "../types/payment";
import type { CurrentReservation } from "../types/reservation";
import Home from "./Home";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { name: "Jana Vesela" } }),
}));

const mockLots: ParkingLot[] = [
  {
    id: "lot-1",
    name: "Main lot",
    address: "Main Street 1",
    totalCapacity: 12,
    evCapacity: 2,
    evAvailable: 1,
    disabledCapacity: 1,
    availability: { total: 12, available: 9, occupied: 2, reserved: 1 },
  },
  {
    id: "lot-2",
    name: "North lot",
    address: "North Street 12",
    totalCapacity: 4,
    evCapacity: 0,
    evAvailable: 0,
    disabledCapacity: 0,
    availability: { total: 4, available: 2, occupied: 1, reserved: 1 },
  },
];

const booking: CurrentReservation = {
  id: "r1",
  status: "active",
  startTime: new Date(2030, 0, 1, 8).toISOString(),
  endTime: new Date(2030, 0, 1, 17).toISOString(),
  vehicle: {
    id: "v1",
    licensePlate: "3AD9012",
    brand: "Toyota",
    model: "Corolla",
    engineType: "combustion",
    size: "standard",
  },
  parkingSpot: {
    id: "s1",
    spotNumber: "A3",
    lotId: "lot-1",
    type: "standard",
    size: "standard",
  },
};

function renderPage() {
  return render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/lots/:lotId" element={<p>Lot page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Home", () => {
  beforeEach(() => {
    vi.spyOn(historyApi, "list").mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("greets the user by first name", async () => {
    vi.spyOn(reservationApi, "current").mockResolvedValue([]);
    vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /^Good (morning|afternoon|evening), Jana$/,
      }),
    ).toBeInTheDocument();
  });

  it("features the booking in progress with spot, lot and vehicle", async () => {
    vi.spyOn(reservationApi, "current").mockResolvedValue([booking]);
    vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
    renderPage();

    expect(await screen.findByLabelText("Spot A3")).toBeInTheDocument();
    expect(screen.getByText("You're parked here")).toBeInTheDocument();
    expect(screen.getByText("Parked")).toBeInTheDocument();
    expect(screen.getByText("Toyota Corolla")).toBeInTheDocument();
    expect(screen.getByText("3AD 9012")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Details" })).toHaveAttribute(
      "href",
      "/reservations/r1",
    );
  });

  it("shows every parked vehicle", async () => {
    const second: CurrentReservation = {
      ...booking,
      id: "r9",
      vehicle: { ...booking.vehicle!, id: "v2", licensePlate: "5AB1234" },
      parkingSpot: { ...booking.parkingSpot!, id: "s2", spotNumber: "B7" },
    };
    const upcoming = { ...booking, id: "r10", status: "reserved" as const };
    vi.spyOn(reservationApi, "current").mockResolvedValue([
      booking,
      upcoming,
      second,
    ]);
    vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
    renderPage();

    expect(await screen.findByLabelText("Spot A3")).toBeInTheDocument();
    expect(screen.getByLabelText("Spot B7")).toBeInTheDocument();
    expect(screen.getAllByText("Parked")).toHaveLength(2);
    expect(screen.getByText(/1 more booking coming up/)).toBeInTheDocument();
  });

  it("features the next booking and counts the others", async () => {
    const next = { ...booking, id: "r2", status: "reserved" as const };
    vi.spyOn(reservationApi, "current").mockResolvedValue([
      next,
      { ...next, id: "r3" },
    ]);
    vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
    renderPage();

    expect(await screen.findByText("Booked")).toBeInTheDocument();
    expect(screen.getByText(/1 more booking coming up/)).toBeInTheDocument();
  });

  it("offers to book when nothing is booked", async () => {
    vi.spyOn(reservationApi, "current").mockResolvedValue([]);
    vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
    renderPage();

    expect(await screen.findByText("Nothing booked yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Book a spot" })).toHaveAttribute(
      "href",
      "/book",
    );
  });

  it("lists the lots with free and total spots", async () => {
    vi.spyOn(reservationApi, "current").mockResolvedValue([]);
    vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
    renderPage();

    expect(await screen.findByText("Main lot")).toBeInTheDocument();
    expect(screen.getByText("North lot")).toBeInTheDocument();
    expect(
      screen.getByText(/Main Street 1 · 1 charger free/),
    ).toBeInTheDocument();
    expect(screen.getByText("North Street 12")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("/ 12")).toBeInTheDocument();
  });

  it("opens the lot detail from a lot row", async () => {
    vi.spyOn(reservationApi, "current").mockResolvedValue([]);
    vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
    renderPage();

    await userEvent.click(
      await screen.findByRole("link", { name: "View details for Main lot" }),
    );

    expect(await screen.findByText("Lot page")).toBeInTheDocument();
  });

  it("shows an empty state when there are no lots", async () => {
    vi.spyOn(reservationApi, "current").mockResolvedValue([]);
    vi.spyOn(lotApi, "list").mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText("No parking lots available."),
    ).toBeInTheDocument();
  });

  it("shows an error and reloads on retry", async () => {
    vi.spyOn(reservationApi, "current").mockResolvedValue([]);
    const list = vi
      .spyOn(lotApi, "list")
      .mockRejectedValueOnce(new ApiError("Failed to fetch lots.", 500))
      .mockResolvedValue(mockLots);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to fetch lots.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Main lot")).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  describe("unpaid parking reminder", () => {
    const olderUnpaid: HistoryRecord = {
      reservationId: "res-old",
      sessionId: "ses-old",
      status: "completed",
      date: new Date("2026-11-08T09:00").toISOString(),
      entryTime: new Date("2026-11-08T09:00").toISOString(),
      exitTime: new Date("2026-11-08T12:00").toISOString(),
      spotId: "spot-1",
      spotNumber: "A1",
      lotId: "lot-1",
      lotName: "Main lot",
      amountDue: 300,
      pricePaid: 0,
      paymentStatus: "unpaid",
    };

    const newerUnpaid: HistoryRecord = {
      ...olderUnpaid,
      reservationId: "res-new",
      sessionId: "ses-new",
      date: new Date("2026-11-10T09:00").toISOString(),
      entryTime: new Date("2026-11-10T09:00").toISOString(),
      exitTime: new Date("2026-11-10T13:00").toISOString(),
      amountDue: 400,
      paymentStatus: null,
    };

    const olderPayment: Payment = {
      sessionId: "ses-old",
      reservationId: "res-old",
      lot: { id: "lot-1", name: "Main lot" },
      spot: { id: "spot-1", spotNumber: "A1" },
      entryTime: olderUnpaid.entryTime!,
      exitTime: olderUnpaid.exitTime!,
      amountDue: 300,
      currency: "CZK",
      status: "unpaid",
      attempts: 0,
      providerRef: null,
      paidAt: null,
    };

    it("shows total owed for multiple unpaid parkings and opens PayModal for the oldest", async () => {
      vi.spyOn(reservationApi, "current").mockResolvedValue([]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      vi.spyOn(historyApi, "list").mockResolvedValue([
        newerUnpaid,
        {
          ...olderUnpaid,
          reservationId: "res-paid",
          sessionId: "ses-paid",
          amountDue: 200,
          pricePaid: 200,
          paymentStatus: "paid",
        },
        {
          ...olderUnpaid,
          reservationId: "res-noses",
          sessionId: null,
          amountDue: 500,
        },
        olderUnpaid,
      ]);
      const getPayment = vi
        .spyOn(paymentApi, "get")
        .mockResolvedValue(olderPayment);
      const user = userEvent.setup();
      renderPage();

      const payNow = await screen.findByRole("button", { name: "Pay now" });
      expect(payNow.closest(".due")).toHaveTextContent(
        "You still owe 700 Kč for 2 past parkings.",
      );

      await user.click(payNow);
      expect(getPayment).toHaveBeenCalledWith("ses-old");
      expect(
        await screen.findByRole("dialog", { name: "Pay for parking" }),
      ).toBeInTheDocument();
    });

    it("uses singular copy for one unpaid parking and reloads quietly after paying", async () => {
      vi.spyOn(reservationApi, "current").mockResolvedValue([]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      const historySpy = vi
        .spyOn(historyApi, "list")
        .mockResolvedValueOnce([olderUnpaid])
        .mockResolvedValueOnce([
          { ...olderUnpaid, pricePaid: 300, paymentStatus: "paid" },
        ]);
      vi.spyOn(paymentApi, "get").mockResolvedValue(olderPayment);
      const result: PayResult = {
        ...olderPayment,
        status: "paid",
        attempts: 1,
        providerRef: "mock-ref-1",
        paidAt: new Date("2026-11-11T10:00").toISOString(),
        outcome: "success",
      };
      vi.spyOn(paymentApi, "pay").mockResolvedValue(result);
      const user = userEvent.setup();
      renderPage();

      const payNow = await screen.findByRole("button", { name: "Pay now" });
      expect(payNow.closest(".due")).toHaveTextContent(
        "You still owe 300 Kč for a past parking.",
      );

      await user.click(payNow);
      const dialog = await screen.findByRole("dialog", {
        name: "Pay for parking",
      });
      await user.click(
        within(dialog).getByRole("button", { name: "Pay 300 Kč" }),
      );

      // Modal stays open on the paid screen while history refreshes quietly.
      expect(await screen.findByRole("status")).toHaveTextContent(
        "300 Kč paid",
      );
      expect(historySpy).toHaveBeenCalledTimes(2);

      await user.click(screen.getByRole("button", { name: "Done" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByText(/You still owe/)).not.toBeInTheDocument();
    });

    it("hides the reminder when nothing is due", async () => {
      vi.spyOn(reservationApi, "current").mockResolvedValue([]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      vi.spyOn(historyApi, "list").mockResolvedValue([
        { ...olderUnpaid, pricePaid: 300, paymentStatus: "paid" },
      ]);
      renderPage();

      expect(await screen.findByText("Main lot")).toBeInTheDocument();
      expect(screen.queryByText(/You still owe/)).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Pay now" }),
      ).not.toBeInTheDocument();
    });

    it("hides the reminder without breaking Home when history fails", async () => {
      vi.spyOn(reservationApi, "current").mockResolvedValue([]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      vi.spyOn(historyApi, "list").mockRejectedValue(
        new ApiError("History unavailable", 500),
      );
      renderPage();

      expect(await screen.findByText("Main lot")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByText(/You still owe/)).not.toBeInTheDocument();
    });
  });
});

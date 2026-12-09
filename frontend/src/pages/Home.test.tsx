import { act, fireEvent, render, screen, within } from "@testing-library/react";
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
import type {
  CurrentReservation,
  ParkingSessionResult,
} from "../types/reservation";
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
    localStorage.clear();
    vi.spyOn(historyApi, "list").mockResolvedValue([]);
  });

  afterEach(() => {
    localStorage.clear();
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

  describe("start and end parking", () => {
    function windowBooking(
      offsetStartMin: number,
      offsetEndMin: number,
      overrides: Partial<CurrentReservation> = {},
    ): CurrentReservation {
      const base = Date.now();
      return {
        ...booking,
        id: "r-win",
        status: "reserved",
        startTime: new Date(base + offsetStartMin * 60_000).toISOString(),
        endTime: new Date(base + offsetEndMin * 60_000).toISOString(),
        ...overrides,
      };
    }

    function sessionResult(
      id: string,
      status: "active" | "completed",
      entryTime: string,
      exitTime: string | null = null,
    ): ParkingSessionResult {
      return {
        reservation: {
          id,
          userId: "u1",
          vehicleId: "v1",
          spotId: "s1",
          lotId: "lot-1",
          status,
          startTime: booking.startTime,
          endTime: booking.endTime,
        },
        session: {
          id: "ses-ended",
          spotId: "s1",
          vehicleId: "v1",
          reservationId: id,
          entryTime,
          exitTime,
        },
      };
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it("shows the automatic start hint with the day, and no Start button, before the window", async () => {
      // Tomorrow at 09:00–12:00 (not today -> includes the day).
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(9, 0, 0, 0);
      const tomorrowEnd = new Date(tomorrow.getTime() + 3 * 3600_000);
      vi.spyOn(reservationApi, "current").mockResolvedValue([
        {
          ...booking,
          id: "r-future",
          status: "reserved",
          startTime: tomorrow.toISOString(),
          endTime: tomorrowEnd.toISOString(),
        },
      ]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      renderPage();

      expect(
        await screen.findByText(/^Starts automatically at 09:00, /),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Start parking" }),
      ).not.toBeInTheDocument();
    });

    it("shows the automatic start time without a day when the booking is later today", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      vi.setSystemTime(new Date(2026, 10, 16, 8, 0, 0));

      vi.spyOn(reservationApi, "current").mockResolvedValue([
        {
          ...booking,
          id: "r-today",
          status: "reserved",
          startTime: new Date(2026, 10, 16, 10, 30, 0).toISOString(),
          endTime: new Date(2026, 10, 16, 12, 0, 0).toISOString(),
        },
      ]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      renderPage();

      await act(async () => {
        await Promise.resolve();
      });

      expect(
        screen.queryByRole("button", { name: "Start parking" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText("Starts automatically at 10:30"),
      ).toBeInTheDocument();
    });

    it("starts parking inside the window, refreshes quietly, and ticks the parked timer", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      const nowTime = new Date(2026, 10, 16, 9, 15, 0);
      vi.setSystemTime(nowTime);

      const inWindow: CurrentReservation = {
        ...booking,
        id: "r-now",
        status: "reserved",
        startTime: new Date(2026, 10, 16, 9, 0, 0).toISOString(),
        endTime: new Date(2026, 10, 16, 12, 0, 0).toISOString(),
      };
      const activeVersion: CurrentReservation = {
        ...inWindow,
        status: "active",
      };
      const currentSpy = vi
        .spyOn(reservationApi, "current")
        .mockResolvedValueOnce([inWindow])
        .mockResolvedValue([activeVersion]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      const startSpy = vi
        .spyOn(reservationApi, "start")
        .mockResolvedValue(
          sessionResult("r-now", "active", nowTime.toISOString()),
        );

      renderPage();
      await act(async () => {
        await Promise.resolve();
      });

      const startBtn = screen.getByRole("button", { name: "Start parking" });
      expect(startBtn).toBeEnabled();

      await act(async () => {
        fireEvent.click(startBtn);
        await Promise.resolve();
      });

      expect(startSpy).toHaveBeenCalledWith("r-now");
      expect(currentSpy).toHaveBeenCalledTimes(2);
      expect(
        screen.queryByText("Loading your booking…"),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "End parking" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Parked for")).toBeInTheDocument();
      expect(screen.getByText("0 h 00 min")).toBeInTheDocument();

      // Advance clock by 1 minute -> timer ticks to 0 h 01 min.
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByText("0 h 01 min")).toBeInTheDocument();
    });

    it("prevents double click by disabling the button with Starting… while in flight", async () => {
      const inWindow = windowBooking(-10, 60);
      vi.spyOn(reservationApi, "current")
        .mockResolvedValueOnce([inWindow])
        .mockResolvedValue([{ ...inWindow, status: "active" }]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      let resolveStart!: (value: ParkingSessionResult) => void;
      const startSpy = vi.spyOn(reservationApi, "start").mockImplementation(
        () =>
          new Promise<ParkingSessionResult>((resolve) => {
            resolveStart = resolve;
          }),
      );
      const user = userEvent.setup();
      renderPage();

      const startBtn = await screen.findByRole("button", {
        name: "Start parking",
      });
      await user.click(startBtn);
      fireEvent.click(startBtn);

      expect(startSpy).toHaveBeenCalledTimes(1);
      expect(startBtn).toBeDisabled();
      expect(startBtn).toHaveTextContent("Starting…");

      resolveStart(
        sessionResult(inWindow.id, "active", new Date().toISOString()),
      );
      expect(
        await screen.findByRole("button", { name: "End parking" }),
      ).toBeInTheDocument();
    });

    it("keeps busy state and errors scoped per card when two parked cards are shown", async () => {
      const second: CurrentReservation = {
        ...booking,
        id: "r9",
        vehicle: { ...booking.vehicle!, id: "v2", licensePlate: "5AB1234" },
        parkingSpot: { ...booking.parkingSpot!, id: "s2", spotNumber: "B7" },
      };
      vi.spyOn(reservationApi, "current").mockResolvedValue([booking, second]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      let rejectFirst!: (err: unknown) => void;
      vi.spyOn(reservationApi, "end").mockImplementationOnce(
        () =>
          new Promise<ParkingSessionResult>((_, reject) => {
            rejectFirst = reject;
          }),
      );
      const user = userEvent.setup();
      renderPage();

      const cardA = (await screen.findByLabelText("Spot A3")).closest(
        ".hero",
      ) as HTMLElement;
      const cardB = screen
        .getByLabelText("Spot B7")
        .closest(".hero") as HTMLElement;

      const endA = within(cardA).getByRole("button", { name: "End parking" });
      const endB = within(cardB).getByRole("button", { name: "End parking" });

      await user.click(endA);
      expect(endA).toBeDisabled();
      expect(endA).toHaveTextContent("Ending…");
      expect(endB).toBeEnabled();
      expect(endB).toHaveTextContent("End parking");

      rejectFirst(new ApiError("Only the owner can start or end parking", 403));

      expect(await within(cardA).findByRole("alert")).toHaveTextContent(
        "Only the owner can start or end parking",
      );
      expect(within(cardB).queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each([
      [
        409,
        "The spot or the vehicle is already in use by another parking session",
        2,
      ],
      [422, "Parking can only start within the reservation window", 2],
      [403, "Only the owner can start or end parking", 1],
    ])(
      "shows %i server error in .err and refreshes quietly on 409/422",
      async (status, message, expectedCurrentCalls) => {
        const inWindow = windowBooking(-10, 60);
        const currentSpy = vi
          .spyOn(reservationApi, "current")
          .mockResolvedValue([inWindow]);
        vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
        vi.spyOn(reservationApi, "start").mockRejectedValue(
          new ApiError(message, status),
        );
        const user = userEvent.setup();
        renderPage();

        await user.click(
          await screen.findByRole("button", { name: "Start parking" }),
        );

        expect(await screen.findByRole("alert")).toHaveTextContent(message);
        expect(currentSpy).toHaveBeenCalledTimes(expectedCurrentCalls);
      },
    );

    it("ends parking, shows amount to pay notice, and opens PayModal on Pay now", async () => {
      const currentSpy = vi
        .spyOn(reservationApi, "current")
        .mockResolvedValueOnce([booking])
        .mockResolvedValue([]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      const entryIso = new Date("2026-11-16T08:05").toISOString();
      const exitIso = new Date("2026-11-16T10:15").toISOString();
      const endSpy = vi
        .spyOn(reservationApi, "end")
        .mockResolvedValue(sessionResult("r1", "completed", entryIso, exitIso));
      const payment: Payment = {
        sessionId: "ses-ended",
        reservationId: "r1",
        lot: { id: "lot-1", name: "Main lot" },
        spot: { id: "s1", spotNumber: "A3" },
        entryTime: entryIso,
        exitTime: exitIso,
        amountDue: 300,
        currency: "CZK",
        status: "unpaid",
        attempts: 0,
        providerRef: null,
        paidAt: null,
      };
      const getPayment = vi.spyOn(paymentApi, "get").mockResolvedValue(payment);
      const user = userEvent.setup();
      renderPage();

      await user.click(
        await screen.findByRole("button", { name: "End parking" }),
      );

      expect(endSpy).toHaveBeenCalledWith("r1");
      expect(currentSpy).toHaveBeenCalledTimes(2);
      const toast = await screen.findByRole("status");
      expect(toast).toHaveTextContent("Parking ended. 300 Kč to pay.");

      await user.click(within(toast).getByRole("button", { name: "Pay now" }));
      expect(getPayment).toHaveBeenCalledWith("ses-ended");
      expect(
        await screen.findByRole("dialog", { name: "Pay for parking" }),
      ).toBeInTheDocument();
    });

    it("looks for bookings again every minute, so a parking that began or ended shows up", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      vi.setSystemTime(new Date(2026, 10, 16, 8, 0, 0));
      const upcoming: CurrentReservation = {
        ...booking,
        id: "r-soon",
        status: "reserved",
        startTime: new Date(2026, 10, 16, 8, 1, 0).toISOString(),
        endTime: new Date(2026, 10, 16, 12, 0, 0).toISOString(),
      };
      const current = vi
        .spyOn(reservationApi, "current")
        .mockResolvedValueOnce([upcoming])
        .mockResolvedValue([{ ...upcoming, status: "active" }]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);

      renderPage();
      await act(async () => {
        await Promise.resolve();
      });
      expect(
        screen.getByText("Starts automatically at 08:01"),
      ).toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });

      expect(current).toHaveBeenCalledTimes(2);
      expect(
        screen.getByRole("button", { name: "End parking" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Parked for")).toBeInTheDocument();
    });

    it("clears the minute interval on unmount", () => {
      vi.useFakeTimers();
      vi.spyOn(reservationApi, "current").mockResolvedValue([]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      const clearSpy = vi.spyOn(globalThis, "clearInterval");

      const { unmount } = renderPage();
      expect(vi.getTimerCount()).toBe(1);

      unmount();
      expect(clearSpy).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("persists the timer across unmount and remount, and removes it on End", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      const startedAt = new Date(2026, 10, 16, 9, 0, 0);
      vi.setSystemTime(startedAt);

      const inWindow: CurrentReservation = {
        ...booking,
        id: "r-persist",
        status: "reserved",
        startTime: new Date(2026, 10, 16, 8, 30, 0).toISOString(),
        endTime: new Date(2026, 10, 16, 12, 0, 0).toISOString(),
      };
      const activeVersion: CurrentReservation = {
        ...inWindow,
        status: "active",
      };

      vi.spyOn(reservationApi, "current")
        .mockResolvedValueOnce([inWindow])
        .mockResolvedValueOnce([activeVersion])
        .mockResolvedValueOnce([activeVersion])
        .mockResolvedValueOnce([activeVersion]) // the minute refresh
        .mockResolvedValue([]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      vi.spyOn(reservationApi, "start").mockResolvedValue(
        sessionResult("r-persist", "active", startedAt.toISOString()),
      );
      vi.spyOn(reservationApi, "end").mockResolvedValue(
        sessionResult(
          "r-persist",
          "completed",
          startedAt.toISOString(),
          new Date(2026, 10, 16, 9, 2, 0).toISOString(),
        ),
      );
      vi.spyOn(paymentApi, "get").mockRejectedValue(new Error("skip"));

      const first = renderPage();
      await act(async () => {
        await Promise.resolve();
      });

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Start parking" }));
        await Promise.resolve();
      });
      expect(screen.getByText("0 h 00 min")).toBeInTheDocument();
      expect(localStorage.getItem("gate-parking:entry:r-persist")).toBe(
        startedAt.toISOString(),
      );

      // Simulate navigating away and coming back 1 minute later.
      first.unmount();
      vi.setSystemTime(new Date(2026, 10, 16, 9, 1, 0));

      renderPage();
      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.getByText("Parked for")).toBeInTheDocument();
      expect(screen.getByText("0 h 01 min")).toBeInTheDocument();

      // Advance another minute -> ticks to 0 h 02 min.
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByText("0 h 02 min")).toBeInTheDocument();

      // Ending parking removes the timer and stored key.
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "End parking" }));
        await Promise.resolve();
      });
      expect(screen.queryByText("Parked for")).not.toBeInTheDocument();
      expect(localStorage.getItem("gate-parking:entry:r-persist")).toBeNull();
    });

    it("counts from the booking start when nothing is stored or the stored value is invalid", async () => {
      vi.spyOn(reservationApi, "current").mockResolvedValue([booking]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);

      // Parking starts with the booking, so there is always a start to count from.
      const first = renderPage();
      expect(await screen.findByLabelText("Spot A3")).toBeInTheDocument();
      expect(screen.getByText("Parked for")).toBeInTheDocument();
      first.unmount();

      localStorage.setItem("gate-parking:entry:r1", "not-a-valid-date");
      renderPage();
      expect(await screen.findByLabelText("Spot A3")).toBeInTheDocument();
      expect(screen.getByText("Parked for")).toBeInTheDocument();
    });

    it("tracks stored entryTime independently per reservation id with two parked cards", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      vi.setSystemTime(new Date(2026, 10, 16, 10, 0, 0));

      const second: CurrentReservation = {
        ...booking,
        id: "r9",
        vehicle: { ...booking.vehicle!, id: "v2", licensePlate: "5AB1234" },
        parkingSpot: { ...booking.parkingSpot!, id: "s2", spotNumber: "B7" },
      };
      localStorage.setItem(
        "gate-parking:entry:r1",
        new Date(2026, 10, 16, 9, 40, 0).toISOString(),
      );
      localStorage.setItem(
        "gate-parking:entry:r9",
        new Date(2026, 10, 16, 9, 55, 0).toISOString(),
      );
      // Stale entry for a reservation that is no longer active should be pruned.
      localStorage.setItem(
        "gate-parking:entry:r-gone",
        new Date(2026, 10, 16, 8, 0, 0).toISOString(),
      );

      vi.spyOn(reservationApi, "current")
        .mockResolvedValueOnce([booking, second])
        .mockResolvedValue([second]);
      vi.spyOn(lotApi, "list").mockResolvedValue(mockLots);
      vi.spyOn(reservationApi, "end").mockResolvedValue(
        sessionResult(
          "r1",
          "completed",
          new Date(2026, 10, 16, 9, 40, 0).toISOString(),
          new Date(2026, 10, 16, 10, 0, 0).toISOString(),
        ),
      );
      vi.spyOn(paymentApi, "get").mockRejectedValue(new Error("skip"));

      renderPage();
      await act(async () => {
        await Promise.resolve();
      });

      const cardA = screen
        .getByLabelText("Spot A3")
        .closest(".hero") as HTMLElement;
      const cardB = screen
        .getByLabelText("Spot B7")
        .closest(".hero") as HTMLElement;
      expect(within(cardA).getByText("0 h 20 min")).toBeInTheDocument();
      expect(within(cardB).getByText("0 h 05 min")).toBeInTheDocument();
      expect(localStorage.getItem("gate-parking:entry:r-gone")).toBeNull();

      // End r1: removes only r1's stored entry, leaving r9's timer intact.
      await act(async () => {
        fireEvent.click(
          within(cardA).getByRole("button", { name: "End parking" }),
        );
        await Promise.resolve();
      });

      expect(localStorage.getItem("gate-parking:entry:r1")).toBeNull();
      expect(localStorage.getItem("gate-parking:entry:r9")).not.toBeNull();
      expect(screen.getByText("0 h 05 min")).toBeInTheDocument();
    });
  });
});

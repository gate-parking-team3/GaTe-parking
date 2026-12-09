import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { lotApi } from "../api/lotApi";
import { paymentApi } from "../api/paymentApi";
import { reservationApi } from "../api/reservationApi";
import type { Payment } from "../types/payment";
import type { ParkingSessionResult, Reservation } from "../types/reservation";
import ReservationDetail from "./ReservationDetail";

const mockAuthUser = vi.hoisted(() => ({
  current: { id: "u1", name: "Jana Vesela", role: "user" as "user" | "admin" },
}));

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: mockAuthUser.current }),
}));

const mockReservation: Reservation = {
  id: "res-123",
  userId: "u1",
  vehicleId: "veh-1",
  spotId: "spot-1",
  lotId: "lot-1",
  status: "reserved",
  startTime: "2099-11-20T10:00:00.000Z",
  endTime: "2099-11-20T12:00:00.000Z",
};

function renderDetail(route = "/reservations/res-123") {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path="/reservations/:id" element={<ReservationDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ReservationDetail", () => {
  beforeEach(() => {
    localStorage.clear();
    mockAuthUser.current = { id: "u1", name: "Jana Vesela", role: "user" };
    vi.spyOn(lotApi, "get").mockRejectedValue(new Error("skip"));
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("shows loading state initially", () => {
    vi.spyOn(reservationApi, "get").mockReturnValue(new Promise(() => {}));
    renderDetail();
    expect(screen.getByText("Loading reservation…")).toBeInTheDocument();
  });

  it("displays reservation details when found", async () => {
    vi.spyOn(reservationApi, "get").mockResolvedValue(mockReservation);
    vi.spyOn(lotApi, "get").mockResolvedValue({
      id: "lot-1",
      name: "Main lot",
      address: "",
      totalCapacity: 1,
      evCapacity: 0,
      evAvailable: 0,
      disabledCapacity: 0,
      availability: { total: 1, available: 1, occupied: 0, reserved: 0 },
      spots: [
        {
          id: "spot-1",
          spotNumber: "A7",
          lotId: "lot-1",
          type: "standard",
          size: "standard",
          status: "free",
        },
      ],
    });
    renderDetail();

    expect(
      await screen.findByRole("heading", { name: "Reservation Details" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Main lot")).toBeInTheDocument();
    expect(screen.getByText("A7")).toBeInTheDocument();
    expect(screen.getByText("Booked")).toHaveClass("pill", "blue");
    expect(
      screen.getByText(/^\w{3} \d{1,2} \w{3}, \d{2}:\d{2}–\d{2}:\d{2}$/),
    ).toBeInTheDocument();
    expect(screen.queryByText("res-123")).not.toBeInTheDocument();
    expect(screen.queryByText("reserved")).not.toBeInTheDocument();
    expect(screen.queryByText("spot-1")).not.toBeInTheDocument();
    expect(screen.queryByText("veh-1")).not.toBeInTheDocument();
  });

  it("hides the place when the lot cannot be loaded", async () => {
    vi.spyOn(reservationApi, "get").mockResolvedValue(mockReservation);
    vi.spyOn(lotApi, "get").mockRejectedValue(new Error("down"));
    renderDetail();

    expect(await screen.findByText("Booked")).toBeInTheDocument();
    expect(screen.queryByText("Parking lot")).not.toBeInTheDocument();
    expect(screen.queryByText("spot-1")).not.toBeInTheDocument();
  });

  it("displays friendly message when reservation is 404 / deleted", async () => {
    vi.spyOn(reservationApi, "get").mockRejectedValue(
      new ApiError("Not found", 404),
    );
    renderDetail();

    expect(
      await screen.findByText("Reservation not found or has been deleted."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "← Back to Notifications" }),
    ).toHaveAttribute("href", "/notifications");
  });

  it("displays error message on server failure", async () => {
    vi.spyOn(reservationApi, "get").mockRejectedValue(
      new ApiError("Server error", 500),
    );
    renderDetail();

    expect(await screen.findByRole("alert")).toHaveTextContent("Server error");
  });

  describe("start and end parking", () => {
    function inWindowReservation(
      overrides: Partial<Reservation> = {},
    ): Reservation {
      const now = Date.now();
      return {
        ...mockReservation,
        startTime: new Date(now - 10 * 60_000).toISOString(),
        endTime: new Date(now + 60 * 60_000).toISOString(),
        ...overrides,
      };
    }

    it("hides Start and End buttons when another user or admin views the reservation", async () => {
      mockAuthUser.current = { id: "admin-1", name: "Eva", role: "admin" };
      vi.spyOn(reservationApi, "get").mockResolvedValue(inWindowReservation());
      renderDetail();

      expect(await screen.findByText("Booked")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Start parking" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "End parking" }),
      ).not.toBeInTheDocument();
    });

    it("shows the automatic start hint instead of a Start button before the window", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      vi.setSystemTime(new Date(2026, 10, 16, 8, 0, 0));
      vi.spyOn(reservationApi, "get").mockResolvedValue({
        ...mockReservation,
        startTime: new Date(2026, 10, 16, 9, 30, 0).toISOString(),
        endTime: new Date(2026, 10, 16, 11, 30, 0).toISOString(),
      });
      renderDetail();

      await act(async () => {
        await Promise.resolve();
      });

      expect(
        screen.queryByRole("button", { name: "Start parking" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText("Starts automatically at 09:30"),
      ).toBeInTheDocument();
    });

    it("starts parking, prevents double click, and refreshes quietly without skeleton", async () => {
      const reserved = inWindowReservation();
      const active: Reservation = { ...reserved, status: "active" };
      const getSpy = vi
        .spyOn(reservationApi, "get")
        .mockResolvedValueOnce(reserved)
        .mockResolvedValue(active);

      let resolveStart!: (value: ParkingSessionResult) => void;
      const startSpy = vi.spyOn(reservationApi, "start").mockImplementation(
        () =>
          new Promise<ParkingSessionResult>((resolve) => {
            resolveStart = resolve;
          }),
      );
      const user = userEvent.setup();
      renderDetail();

      const startBtn = await screen.findByRole("button", {
        name: "Start parking",
      });
      await user.click(startBtn);
      fireEvent.click(startBtn);

      expect(startSpy).toHaveBeenCalledTimes(1);
      expect(startSpy).toHaveBeenCalledWith("res-123");
      expect(startBtn).toBeDisabled();
      expect(startBtn).toHaveTextContent("Starting…");

      resolveStart({
        reservation: active,
        session: {
          id: "ses-1",
          spotId: "spot-1",
          vehicleId: "veh-1",
          reservationId: "res-123",
          entryTime: new Date().toISOString(),
          exitTime: null,
        },
      });

      expect(
        await screen.findByRole("button", { name: "End parking" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Parked")).toBeInTheDocument();
      expect(getSpy).toHaveBeenCalledTimes(2);
      expect(
        screen.queryByText("Loading reservation…"),
      ).not.toBeInTheDocument();
    });

    it.each([
      [409, "Only a reserved reservation can be started", 2],
      [422, "Parking can only start within the reservation window", 2],
      [403, "Only the owner can start or end parking", 1],
    ])(
      "shows %i server error in .err and refreshes quietly on 409/422",
      async (status, message, expectedGetCalls) => {
        const getSpy = vi
          .spyOn(reservationApi, "get")
          .mockResolvedValue(inWindowReservation());
        vi.spyOn(reservationApi, "start").mockRejectedValue(
          new ApiError(message, status),
        );
        const user = userEvent.setup();
        renderDetail();

        await user.click(
          await screen.findByRole("button", { name: "Start parking" }),
        );

        expect(await screen.findByRole("alert")).toHaveTextContent(message);
        expect(getSpy).toHaveBeenCalledTimes(expectedGetCalls);
      },
    );

    it("ends active parking, shows amount to pay, and opens PayModal on Pay now", async () => {
      const active = inWindowReservation({ status: "active" });
      const completed: Reservation = { ...active, status: "completed" };
      const getSpy = vi
        .spyOn(reservationApi, "get")
        .mockResolvedValueOnce(active)
        .mockResolvedValue(completed);
      const entryIso = new Date("2026-11-16T08:00").toISOString();
      const exitIso = new Date("2026-11-16T10:00").toISOString();
      const endSpy = vi.spyOn(reservationApi, "end").mockResolvedValue({
        reservation: completed,
        session: {
          id: "ses-detail-1",
          spotId: "spot-1",
          vehicleId: "veh-1",
          reservationId: "res-123",
          entryTime: entryIso,
          exitTime: exitIso,
        },
      });
      const payment: Payment = {
        sessionId: "ses-detail-1",
        reservationId: "res-123",
        lot: { id: "lot-1", name: "Main lot" },
        spot: { id: "spot-1", spotNumber: "A7" },
        entryTime: entryIso,
        exitTime: exitIso,
        amountDue: 200,
        currency: "CZK",
        status: "unpaid",
        attempts: 0,
        providerRef: null,
        paidAt: null,
      };
      const getPayment = vi.spyOn(paymentApi, "get").mockResolvedValue(payment);
      const user = userEvent.setup();
      renderDetail();

      await user.click(
        await screen.findByRole("button", { name: "End parking" }),
      );

      expect(endSpy).toHaveBeenCalledWith("res-123");
      expect(getSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Done")).toBeInTheDocument();

      const toast = await screen.findByRole("status");
      expect(toast).toHaveTextContent("Parking ended. 200 Kč to pay.");

      await user.click(within(toast).getByRole("button", { name: "Pay now" }));
      expect(getPayment).toHaveBeenCalledWith("ses-detail-1");
      expect(
        await screen.findByRole("dialog", { name: "Pay for parking" }),
      ).toBeInTheDocument();
    });

    it("clears the minute interval on unmount", () => {
      vi.useFakeTimers();
      vi.spyOn(reservationApi, "get").mockReturnValue(new Promise(() => {}));
      const clearSpy = vi.spyOn(globalThis, "clearInterval");

      const { unmount } = renderDetail();
      expect(vi.getTimerCount()).toBe(1);

      unmount();
      expect(clearSpy).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("shows stored Parked for timer, ticks every minute, and removes storage when ended or inactive", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      const entry = new Date(2026, 10, 16, 9, 0, 0);
      vi.setSystemTime(new Date(2026, 10, 16, 9, 10, 0));
      localStorage.setItem("gate-parking:entry:res-123", entry.toISOString());

      const active: Reservation = {
        ...mockReservation,
        status: "active",
      };
      const completed: Reservation = {
        ...mockReservation,
        status: "completed",
      };
      vi.spyOn(reservationApi, "get")
        .mockResolvedValueOnce(active)
        .mockResolvedValueOnce(active) // the minute refresh
        .mockResolvedValueOnce(completed);
      vi.spyOn(reservationApi, "end").mockResolvedValue({
        reservation: completed,
        session: {
          id: "ses-timer",
          spotId: "spot-1",
          vehicleId: "veh-1",
          reservationId: "res-123",
          entryTime: entry.toISOString(),
          exitTime: new Date(2026, 10, 16, 9, 11, 0).toISOString(),
        },
      });
      vi.spyOn(paymentApi, "get").mockRejectedValue(new Error("skip"));

      renderDetail();
      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.getByText("Parked for")).toBeInTheDocument();
      expect(screen.getByText("0 h 10 min")).toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByText("0 h 11 min")).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "End parking" }));
        await Promise.resolve();
      });

      expect(screen.queryByText("Parked for")).not.toBeInTheDocument();
      expect(localStorage.getItem("gate-parking:entry:res-123")).toBeNull();
    });

    it("removes stale stored entryTime when a loaded reservation is no longer active", async () => {
      localStorage.setItem(
        "gate-parking:entry:res-123",
        new Date("2026-11-16T09:00:00.000Z").toISOString(),
      );
      vi.spyOn(reservationApi, "get").mockResolvedValue({
        ...mockReservation,
        status: "completed",
      });

      renderDetail();
      expect(await screen.findByText("Done")).toBeInTheDocument();
      expect(screen.queryByText("Parked for")).not.toBeInTheDocument();
      expect(localStorage.getItem("gate-parking:entry:res-123")).toBeNull();
    });
  });
});

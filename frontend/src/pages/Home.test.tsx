import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { ApiError } from "../api/client";
import { lotApi } from "../api/lotApi";
import { reservationApi } from "../api/reservationApi";
import type { ParkingLot } from "../types/lot";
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
    disabledCapacity: 1,
    availability: { total: 12, available: 9, occupied: 2, reserved: 1 },
  },
  {
    id: "lot-2",
    name: "North lot",
    address: "North Street 12",
    totalCapacity: 4,
    evCapacity: 0,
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
      "/reservations",
    );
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
    expect(screen.getByText(/Main Street 1 · 2 EV spots/)).toBeInTheDocument();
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
});

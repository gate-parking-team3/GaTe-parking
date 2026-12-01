import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { adminApi } from "../api/adminApi";
import { ApiError } from "../api/client";
import type { ParkingLot, ParkingSpot } from "../types/spot";
import AdminSpots from "./AdminSpots";

const mockLots: ParkingLot[] = [
  {
    id: "lot-1",
    name: "North Lot",
    address: "North Gate 1",
    totalCapacity: 20,
    evCapacity: 4,
    disabledCapacity: 2,
  },
  {
    id: "lot-2",
    name: "South Lot",
    address: "South Gate 2",
    totalCapacity: 30,
    evCapacity: 6,
    disabledCapacity: 4,
  },
];

const mockCreatedSpot: ParkingSpot = {
  id: "spot-101",
  spotNumber: "N-101",
  lotId: "lot-1",
  type: "ev",
  size: "large",
  status: "free",
};

describe("AdminSpots page", () => {
  it("loads and displays lots in the dropdown", async () => {
    vi.spyOn(adminApi, "listLots").mockResolvedValue(mockLots);
    vi.spyOn(adminApi, "listSpots").mockResolvedValue({ spots: [] });
    render(<AdminSpots />);

    expect(screen.getByText("Loading parking lots…")).toBeInTheDocument();
    expect(
      await screen.findByRole("group", { name: "Parking lot" }),
    ).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "North Lot" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "South Lot" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByText("Add a spot to North Lot")).toBeInTheDocument();
  });

  it("lists the spots of the chosen lot with their status right now", async () => {
    vi.spyOn(adminApi, "listLots").mockResolvedValue(mockLots);
    const listSpots = vi
      .spyOn(adminApi, "listSpots")
      .mockResolvedValue({ spots: [mockCreatedSpot] });
    const user = userEvent.setup();
    render(<AdminSpots />);

    expect(await screen.findByText("N-101")).toBeInTheDocument();
    const table = within(screen.getByRole("table"));
    expect(table.getByText("Large")).toBeInTheDocument();
    expect(table.getByText("Free")).toBeInTheDocument();
    expect(listSpots).toHaveBeenCalledWith("lot-1");

    await user.click(screen.getByRole("button", { name: "South Lot" }));

    expect(listSpots).toHaveBeenCalledWith("lot-2");
    expect(screen.getByText("Add a spot to South Lot")).toBeInTheDocument();
  });

  it("successfully creates a new parking spot and displays success message", async () => {
    vi.spyOn(adminApi, "listLots").mockResolvedValue(mockLots);
    vi.spyOn(adminApi, "listSpots").mockResolvedValue({ spots: [] });
    const createSpy = vi
      .spyOn(adminApi, "createSpot")
      .mockResolvedValue({ spot: mockCreatedSpot });

    const user = userEvent.setup();
    render(<AdminSpots />);

    await screen.findByRole("group", { name: "Parking lot" });

    await user.type(
      screen.getByRole("textbox", { name: "Spot number" }),
      "N-101",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Type" }),
      "ev",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Size" }),
      "large",
    );

    await user.click(screen.getByRole("button", { name: "Add spot" }));

    expect(createSpy).toHaveBeenCalledWith({
      spotNumber: "N-101",
      lotId: "lot-1",
      type: "ev",
      size: "large",
      status: "free",
    });

    expect(await screen.findByRole("status")).toHaveTextContent(
      'Spot "N-101" created successfully!',
    );
  });

  it("displays server error when duplicate spot number is rejected (409)", async () => {
    vi.spyOn(adminApi, "listLots").mockResolvedValue(mockLots);
    vi.spyOn(adminApi, "listSpots").mockResolvedValue({ spots: [] });
    vi.spyOn(adminApi, "createSpot").mockRejectedValue(
      new ApiError('Spot "DUP" already exists', 409),
    );

    const user = userEvent.setup();
    render(<AdminSpots />);

    await screen.findByRole("group", { name: "Parking lot" });

    await user.type(
      screen.getByRole("textbox", { name: "Spot number" }),
      "DUP",
    );
    await user.click(screen.getByRole("button", { name: "Add spot" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'Spot "DUP" already exists',
    );
  });
});

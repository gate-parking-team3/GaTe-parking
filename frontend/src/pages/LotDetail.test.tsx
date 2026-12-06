import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { ApiError } from "../api/client";
import { lotApi } from "../api/lotApi";
import type { ParkingLotDetail } from "../types/lot";
import LotDetail from "./LotDetail";

const mockLotDetail: ParkingLotDetail = {
  id: "lot-1",
  name: "Main Lot",
  address: "Main Street 1",
  totalCapacity: 4,
  evCapacity: 2,
  evAvailable: 1,
  disabledCapacity: 1,
  availability: {
    total: 4,
    available: 2,
    occupied: 1,
    reserved: 1,
  },
  spots: [
    {
      id: "spot-1",
      spotNumber: "A1",
      lotId: "lot-1",
      type: "standard",
      size: "standard",
      status: "free",
    },
    {
      id: "spot-2",
      spotNumber: "A2",
      lotId: "lot-1",
      type: "ev",
      size: "standard",
      status: "free",
    },
    {
      id: "spot-3",
      spotNumber: "A3",
      lotId: "lot-1",
      type: "standard",
      size: "small",
      status: "occupied",
    },
    {
      id: "spot-4",
      spotNumber: "A4",
      lotId: "lot-1",
      type: "disabled",
      size: "large",
      status: "reserved",
    },
  ],
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/lots/lot-1"]}>
      <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/lots/:lotId" element={<LotDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("LotDetail", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads the lot of the URL and shows its spots and totals", async () => {
    const get = vi.spyOn(lotApi, "get").mockResolvedValue(mockLotDetail);
    renderPage();

    expect(screen.getByText("Loading lot details…")).toBeInTheDocument();
    expect(await screen.findByTestId("spot-A1")).toBeInTheDocument();
    expect(screen.getByTestId("spot-A2")).toBeInTheDocument();
    expect(screen.getByTestId("spot-A3")).toBeInTheDocument();
    expect(screen.getByTestId("spot-A4")).toBeInTheDocument();
    expect(screen.getByText("Total capacity")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("lot-1");
  });

  it("filters spots by status", async () => {
    vi.spyOn(lotApi, "get").mockResolvedValue(mockLotDetail);
    renderPage();
    const user = userEvent.setup();
    expect(await screen.findByTestId("spot-A1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Available/ }));
    expect(screen.getByTestId("spot-A1")).toBeInTheDocument();
    expect(screen.getByTestId("spot-A2")).toBeInTheDocument();
    expect(screen.queryByTestId("spot-A3")).not.toBeInTheDocument();
    expect(screen.queryByTestId("spot-A4")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Occupied/ }));
    expect(screen.queryByTestId("spot-A1")).not.toBeInTheDocument();
    expect(screen.getByTestId("spot-A3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^All/ }));
    expect(screen.getByTestId("spot-A1")).toBeInTheDocument();
    expect(screen.getByTestId("spot-A3")).toBeInTheDocument();
  });

  it("shows an error and allows a retry", async () => {
    const getSpy = vi
      .spyOn(lotApi, "get")
      .mockRejectedValueOnce(
        new ApiError("Failed to load parking lot details.", 500),
      )
      .mockResolvedValueOnce(mockLotDetail);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to load parking lot details.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByTestId("spot-A1")).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it("shows a message when the lot has no spots", async () => {
    vi.spyOn(lotApi, "get").mockResolvedValue({ ...mockLotDetail, spots: [] });
    renderPage();

    expect(
      await screen.findByText("No spots found in this parking lot."),
    ).toBeInTheDocument();
  });

  it("goes back to the home page", async () => {
    vi.spyOn(lotApi, "get").mockResolvedValue(mockLotDetail);
    renderPage();

    await userEvent.click(
      await screen.findByRole("link", { name: "Back to all lots" }),
    );

    expect(await screen.findByText("Home page")).toBeInTheDocument();
  });
});

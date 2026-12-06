import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { adminApi } from "../api/adminApi";
import type { AdminOverview as Overview } from "../types/admin";
import AdminOverview from "./AdminOverview";

const overview: Overview = {
  now: "2099-01-10T08:00:00.000Z",
  totals: { spots: 4, free: 2, reserved: 1, occupied: 1, evFree: 1 },
  perLot: [
    {
      id: "lot-1",
      name: "Main lot",
      total: 4,
      free: 2,
      reserved: 1,
      occupied: 1,
      evFree: 1,
    },
  ],
  todayBookings: 3,
  parkedNow: 1,
  attention: [
    { type: "pending_account", message: "Anna is waiting", refId: "u1" },
    { type: "pending_permit", message: "Anna sent permit P-1", refId: "u1" },
    { type: "overdue_parking", message: "Spot A2 is overdue", refId: "r1" },
  ],
};

function renderPage() {
  render(
    <MemoryRouter>
      <AdminOverview />
    </MemoryRouter>,
  );
}

describe("AdminOverview", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a skeleton while loading", () => {
    vi.spyOn(adminApi, "overview").mockReturnValue(
      new Promise(() => undefined),
    );
    renderPage();
    expect(screen.getByText("Loading overview…")).toBeInTheDocument();
  });

  it("shows the big figures and a row per lot", async () => {
    vi.spyOn(adminApi, "overview").mockResolvedValue(overview);
    renderPage();

    const figures = await screen.findByLabelText("Today at a glance");
    expect(
      within(figures).getByText("Free now").previousSibling,
    ).toHaveTextContent("2");
    expect(
      within(figures).getByText("Parked now").previousSibling,
    ).toHaveTextContent("1");
    expect(
      within(figures).getByText("Bookings today").previousSibling,
    ).toHaveTextContent("3");
    const lots = screen.getByRole("region", { name: "Parking lots" });
    expect(within(lots).getByText("Main lot")).toBeInTheDocument();
    expect(within(lots).getByText(/1 charger free/)).toBeInTheDocument();
    expect(
      within(lots).getByRole("img", {
        name: "2 free, 1 reserved, 1 occupied",
      }),
    ).toBeInTheDocument();
  });

  it("lists what needs attention and links people items to the People tab", async () => {
    vi.spyOn(adminApi, "overview").mockResolvedValue(overview);
    renderPage();

    expect(await screen.findByText("Anna is waiting")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Review account" }),
    ).toHaveAttribute("href", "/admin/employees");
    expect(screen.getByRole("link", { name: "Review permit" })).toHaveAttribute(
      "href",
      "/admin/employees",
    );
    expect(screen.getByText("Spot A2 is overdue")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("says when nothing needs attention", async () => {
    vi.spyOn(adminApi, "overview").mockResolvedValue({
      ...overview,
      attention: [],
    });
    renderPage();
    expect(
      await screen.findByText("Nothing needs your attention."),
    ).toBeInTheDocument();
  });

  it("says when there are no lots", async () => {
    vi.spyOn(adminApi, "overview").mockResolvedValue({
      ...overview,
      perLot: [],
    });
    renderPage();
    expect(await screen.findByText("No parking lots yet")).toBeInTheDocument();
  });

  it("shows the error and loads again on retry", async () => {
    const spy = vi
      .spyOn(adminApi, "overview")
      .mockRejectedValueOnce(new Error("Boom"))
      .mockResolvedValue(overview);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Boom");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByLabelText("Today at a glance"),
    ).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { adminApi } from "../api/adminApi";
import { reservationApi } from "../api/reservationApi";
import type { AdminReservation } from "../types/admin";
import AdminBookings from "./AdminBookings";

const upcoming: AdminReservation = {
  id: "res-1",
  status: "reserved",
  startTime: "2099-01-10T09:00:00.000Z",
  endTime: "2099-01-10T11:00:00.000Z",
  userId: "u1",
  vehicleId: "veh-1",
  spotId: "spot-1",
  lotId: "lot-1",
  user: { id: "u1", name: "Anna", email: "anna@example.com" },
  vehicle: { licensePlate: "1AB2345", brand: "Skoda", model: "Octavia" },
  spot: { spotNumber: "A1" },
  lot: { id: "lot-1", name: "Main lot" },
};

const parked: AdminReservation = {
  ...upcoming,
  id: "res-2",
  status: "active",
  user: { id: "u2", name: "Petr", email: "petr@example.com" },
  spot: { spotNumber: "A2" },
};

const lots = [
  {
    id: "lot-1",
    name: "Main lot",
    address: "Main street 1",
    totalCapacity: 4,
    evCapacity: 1,
    disabledCapacity: 0,
  },
];

describe("AdminBookings", () => {
  beforeEach(() => {
    vi.spyOn(adminApi, "listLots").mockResolvedValue(lots);
    vi.spyOn(adminApi, "listReservations").mockResolvedValue([
      upcoming,
      parked,
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a skeleton while loading", () => {
    vi.spyOn(adminApi, "listReservations").mockReturnValue(
      new Promise(() => undefined),
    );
    render(<AdminBookings />);
    expect(screen.getByText("Loading bookings…")).toBeInTheDocument();
  });

  it("lists all bookings and offers Delete only for upcoming ones", async () => {
    render(<AdminBookings />);

    const table = await screen.findByRole("table", { name: "Bookings" });
    expect(within(table).getByText("Anna")).toBeInTheDocument();
    expect(within(table).getByText("Petr")).toBeInTheDocument();
    expect(within(table).getByText("Booked")).toBeInTheDocument();
    expect(within(table).getByText("Parked")).toBeInTheDocument();
    expect(
      within(table).getAllByRole("button", { name: /^Delete booking/ }),
    ).toHaveLength(1);
    expect(adminApi.listReservations).toHaveBeenCalledWith({
      status: undefined,
      lotId: undefined,
      limit: 20,
      skip: 0,
    });
  });

  it("filters by status and lot", async () => {
    const user = userEvent.setup();
    render(<AdminBookings />);
    await screen.findByRole("table");

    await user.selectOptions(screen.getByLabelText("Status"), "reserved");
    await screen.findByRole("table");
    expect(adminApi.listReservations).toHaveBeenLastCalledWith({
      status: "reserved",
      lotId: undefined,
      limit: 20,
      skip: 0,
    });

    await user.selectOptions(screen.getByLabelText("Parking lot"), "lot-1");
    await screen.findByRole("table");
    expect(adminApi.listReservations).toHaveBeenLastCalledWith({
      status: "reserved",
      lotId: "lot-1",
      limit: 20,
      skip: 0,
    });
  });

  it("pages with limit and skip", async () => {
    const user = userEvent.setup();
    const full = Array.from({ length: 20 }, (_, i) => ({
      ...upcoming,
      id: `res-${i}`,
    }));
    vi.spyOn(adminApi, "listReservations").mockResolvedValue(full);
    render(<AdminBookings />);

    await screen.findByRole("table");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Page 2");
    expect(adminApi.listReservations).toHaveBeenLastCalledWith({
      status: undefined,
      lotId: undefined,
      limit: 20,
      skip: 20,
    });
    await user.click(screen.getByRole("button", { name: "Previous" }));
    await screen.findByText("Page 1");
  });

  it("says when there are no bookings", async () => {
    vi.spyOn(adminApi, "listReservations").mockResolvedValue([]);
    render(<AdminBookings />);
    expect(await screen.findByText("No bookings found")).toBeInTheDocument();
  });

  it("shows the error and loads again on retry", async () => {
    const spy = vi
      .spyOn(adminApi, "listReservations")
      .mockRejectedValueOnce(new Error("Boom"))
      .mockResolvedValue([upcoming]);
    render(<AdminBookings />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Boom");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("deletes an upcoming booking after confirming", async () => {
    const user = userEvent.setup();
    const remove = vi
      .spyOn(reservationApi, "remove")
      .mockResolvedValue(undefined);
    render(<AdminBookings />);

    await user.click(
      await screen.findByRole("button", { name: /^Delete booking/ }),
    );
    await user.click(screen.getByRole("button", { name: "Delete booking" }));

    expect(remove).toHaveBeenCalledWith("res-1");
    expect(await screen.findByText("Booking deleted.")).toBeInTheDocument();
    expect(adminApi.listReservations).toHaveBeenCalledTimes(2);
  });

  function mockEditData() {
    vi.spyOn(adminApi, "listEmployeeVehicles").mockResolvedValue([
      {
        id: "veh-1",
        licensePlate: "1AB2345",
        brand: "Skoda",
        model: "Octavia",
        engineType: "combustion",
        size: "standard",
        evCharging: false,
      },
    ] as never);
    vi.spyOn(reservationApi, "lots").mockResolvedValue(lots);
    vi.spyOn(reservationApi, "availableSpots").mockResolvedValue([
      { id: "spot-2", spotNumber: "A2", type: "standard" },
    ] as never);
  }

  it("offers Change only for upcoming bookings", async () => {
    render(<AdminBookings />);
    const table = await screen.findByRole("table", { name: "Bookings" });
    expect(
      within(table).getAllByRole("button", { name: /^Change booking/ }),
    ).toHaveLength(1);
  });

  it("changes someone else's booking with the owner's vehicles", async () => {
    const user = userEvent.setup();
    mockEditData();
    const update = vi
      .spyOn(reservationApi, "update")
      .mockResolvedValue({} as never);
    render(<AdminBookings />);

    await user.click(
      await screen.findByRole("button", { name: /^Change booking/ }),
    );
    await screen.findByRole("dialog");
    expect(adminApi.listEmployeeVehicles).toHaveBeenCalledWith("u1");
    await user.selectOptions(await screen.findByLabelText("Spot"), "spot-2");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(update).toHaveBeenCalledWith("res-1", { spotId: "spot-2" });
    expect(await screen.findByText("Booking changed.")).toBeInTheDocument();
    expect(adminApi.listReservations).toHaveBeenCalledTimes(2);
  });

  it("shows why changing failed and keeps the form open", async () => {
    const user = userEvent.setup();
    mockEditData();
    vi.spyOn(reservationApi, "update").mockRejectedValue(
      new Error("Spot is taken"),
    );
    render(<AdminBookings />);

    await user.click(
      await screen.findByRole("button", { name: /^Change booking/ }),
    );
    await user.selectOptions(await screen.findByLabelText("Spot"), "spot-2");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Spot is taken")).toBeInTheDocument();
  });

  it("shows why deleting failed and keeps the dialog open", async () => {
    const user = userEvent.setup();
    vi.spyOn(reservationApi, "remove").mockRejectedValue(new Error("Nope"));
    render(<AdminBookings />);

    await user.click(
      await screen.findByRole("button", { name: /^Delete booking/ }),
    );
    await user.click(screen.getByRole("button", { name: "Delete booking" }));
    expect(await screen.findByText("Nope")).toBeInTheDocument();
  });
});

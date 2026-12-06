import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authApi } from "./api/authApi";
import { historyApi } from "./api/historyApi";
import { notificationApi } from "./api/notificationApi";
import { reservationApi } from "./api/reservationApi";
import { lotApi } from "./api/lotApi";
import { vehicleApi } from "./api/vehicleApi";
import App from "./App";
import type { User } from "./types/auth";

const mockUser: User = {
  id: "u1",
  email: "petr@gate.cz",
  name: "Petr Svoboda",
  role: "user",
  status: "active",
};

function renderApp(initialPath = "/") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

describe("Anonymous user experience", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders the site name and a Sign in link in the header", () => {
    renderApp("/unknown");
    const header = screen.getByRole("banner");
    expect(within(header).getByText("GaŤe Parking")).toBeInTheDocument();
    expect(
      within(header).getByRole("link", { name: "Sign in" }),
    ).toHaveAttribute("href", "/login");
  });

  it("does not render the main navigation when not signed in", () => {
    renderApp("/unknown");
    expect(
      screen.queryByRole("navigation", { name: "Main" }),
    ).not.toBeInTheDocument();
  });

  it("redirects anonymous visitor from / to /login", async () => {
    renderApp("/");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("redirects anonymous visitor from /reservations to /login", async () => {
    renderApp("/reservations");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("redirects anonymous visitor from /vehicles to /login", async () => {
    renderApp("/vehicles");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("redirects anonymous visitor from /history to /login", async () => {
    renderApp("/history");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("redirects anonymous visitor from /notifications to /login", async () => {
    renderApp("/notifications");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("redirects anonymous visitor from /admin/employees to /login", async () => {
    renderApp("/admin/employees");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("redirects anonymous visitor from /admin/spots to /login", async () => {
    renderApp("/admin/spots");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("redirects anonymous visitor from /admin/activity-history to /login", async () => {
    renderApp("/admin/activity-history");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("allows anonymous visitor to open /activate without redirecting to /login", () => {
    renderApp("/activate");
    expect(
      screen.getByRole("heading", { level: 1, name: "Account Activation" }),
    ).toBeInTheDocument();
  });

  it("shows login page when initial session restoration returns 401 via fetch boundary", async () => {
    localStorage.setItem("gate-parking-token", "expired-user-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Not signed in" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderApp("/reservations");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
    expect(localStorage.getItem("gate-parking-token")).toBeNull();
  });

  it("shows the not-found page for unknown routes", () => {
    renderApp("/this-does-not-exist");
    expect(
      screen.getByRole("heading", { level: 1, name: "Page Not Found" }),
    ).toBeInTheDocument();
  });

  it("has a link back to the home page on not-found", () => {
    renderApp("/unknown");
    const link = screen.getByRole("link", { name: "Go to the home page" });
    expect(link).toHaveAttribute("href", "/");
  });

  it("navigates from not-found back to the home page (redirecting to /login when anonymous)", async () => {
    const user = userEvent.setup();
    renderApp("/unknown");
    await user.click(screen.getByRole("link", { name: "Go to the home page" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });
});

describe("Authenticated user experience", () => {
  beforeEach(() => {
    localStorage.setItem("gate-parking-token", "valid-user-token");
    vi.spyOn(authApi, "me").mockResolvedValue({ user: mockUser });
    vi.spyOn(vehicleApi, "list").mockResolvedValue([]);
    vi.spyOn(historyApi, "list").mockResolvedValue([]);
    vi.spyOn(notificationApi, "list").mockResolvedValue([]);
    vi.spyOn(notificationApi, "settings").mockResolvedValue({
      start_soon: true,
      end_soon: true,
      cancelled: true,
      deleted: true,
      spot_unavailable: true,
    });
    vi.spyOn(reservationApi, "current").mockResolvedValue([]);
    vi.spyOn(reservationApi, "lots").mockResolvedValue([]);
    vi.spyOn(lotApi, "list").mockResolvedValue([]);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("shows the user name and a Sign out button in the account menu", async () => {
    const user = userEvent.setup();
    renderApp("/");
    await user.click(await screen.findByRole("button", { name: "Account" }));
    expect(screen.getByText("Petr Svoboda")).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Sign out" }),
    ).toBeInTheDocument();
  });

  it("renders the main navigation with all links", async () => {
    renderApp("/");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(within(nav).getByRole("link", { name: "Book" })).toHaveAttribute(
      "href",
      "/book",
    );
    expect(
      within(nav).getByRole("link", { name: "My bookings" }),
    ).toHaveAttribute("href", "/reservations");
    expect(within(nav).getByRole("link", { name: "Vehicles" })).toHaveAttribute(
      "href",
      "/vehicles",
    );
    expect(screen.getByRole("link", { name: "Notifications" })).toHaveAttribute(
      "href",
      "/notifications",
    );
    expect(
      within(nav).queryByRole("link", { name: "Admin" }),
    ).not.toBeInTheDocument();
  });

  it("shows Access Denied and does not fetch employees when regular user visits /admin/employees", async () => {
    const listSpy = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/api/admin/employees")) {
          listSpy();
        }
        return Promise.resolve(new Response(JSON.stringify({})));
      }),
    );

    renderApp("/admin/employees");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Access Denied" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("You do not have permission to access this page."),
    ).toBeInTheDocument();
    expect(listSpy).not.toHaveBeenCalled();
  });

  it("renders Employees link and allows access for administrator", async () => {
    const adminUser: User = { ...mockUser, role: "admin", name: "Eva Admin" };
    vi.spyOn(authApi, "me").mockResolvedValue({ user: adminUser });
    // A fresh Response per call: a body can only be read once.
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ employees: [], permits: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderApp("/admin/employees");

    const nav = await screen.findByRole("navigation", { name: "Admin" });
    expect(within(nav).getByRole("link", { name: "People" })).toHaveAttribute(
      "href",
      "/admin/employees",
    );
    expect(within(nav).getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/admin/overview",
    );
    expect(within(nav).getByRole("link", { name: "Bookings" })).toHaveAttribute(
      "href",
      "/admin/bookings",
    );
    expect(within(nav).getByRole("link", { name: "Spots" })).toHaveAttribute(
      "href",
      "/admin/spots",
    );
    expect(within(nav).getByRole("link", { name: "Activity" })).toHaveAttribute(
      "href",
      "/admin/activity-history",
    );
    expect(
      within(screen.getByRole("navigation", { name: "Main" })).getByRole(
        "link",
        { name: "Admin" },
      ),
    ).toHaveAttribute("href", "/admin");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Admin" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Invite someone" }),
    ).toBeInTheDocument();
  });

  it("shows Access Denied when regular user visits /admin/spots or /admin/activity-history", async () => {
    const { unmount } = renderApp("/admin/spots");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Access Denied" }),
    ).toBeInTheDocument();
    unmount();

    renderApp("/admin/activity-history");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Access Denied" }),
    ).toBeInTheDocument();
  });

  it("renders the home page at /", async () => {
    renderApp("/");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /^Good (morning|afternoon|evening), Petr$/,
      }),
    ).toBeInTheDocument();
  });

  it("navigates to the reservations page via link click", async () => {
    const user = userEvent.setup();
    renderApp("/");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    await user.click(within(nav).getByRole("link", { name: "My bookings" }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "My bookings",
      }),
    ).toBeInTheDocument();
  });

  it("renders direct routes: /vehicles, /history, and /notifications", async () => {
    const { unmount } = renderApp("/vehicles");
    expect(
      await screen.findByRole("heading", { level: 1, name: "My vehicles" }),
    ).toBeInTheDocument();
    unmount();

    const { unmount: unmountHistory } = renderApp("/history");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Parking history",
      }),
    ).toBeInTheDocument();
    unmountHistory();

    renderApp("/notifications");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Notifications",
      }),
    ).toBeInTheDocument();
  });

  it("marks active navigation states", async () => {
    const { unmount } = renderApp("/");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Home" })).toHaveClass("on");
    unmount();

    renderApp("/reservations");
    const nav2 = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav2).getByRole("link", { name: "My bookings" })).toHaveClass(
      "on",
    );
    expect(within(nav2).getByRole("link", { name: "Home" })).not.toHaveClass(
      "on",
    );
  });

  it("logs out on Sign out button click, hiding nav and removing protected access", async () => {
    const user = userEvent.setup();
    renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Account" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    // Nav is gone
    expect(
      screen.queryByRole("navigation", { name: "Main" }),
    ).not.toBeInTheDocument();

    // Trying to visit /reservations redirects to /login
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("navigates from not-found back to the home page when authenticated", async () => {
    const user = userEvent.setup();
    renderApp("/unknown");

    const link = await screen.findByRole("link", {
      name: "Go to the home page",
    });
    await user.click(link);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /^Good (morning|afternoon|evening), Petr$/,
      }),
    ).toBeInTheDocument();
  });
});

describe("Full login and redirect integration", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("logs in from redirected location and returns to original route", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "login").mockResolvedValue({
      token: "new-jwt-token",
      user: mockUser,
    });
    vi.spyOn(authApi, "me").mockResolvedValue({ user: mockUser });
    vi.spyOn(reservationApi, "current").mockResolvedValue([]);
    vi.spyOn(reservationApi, "lots").mockResolvedValue([]);
    vi.spyOn(historyApi, "list").mockResolvedValue([]);

    // Anonymous user attempts to visit /reservations directly
    renderApp("/reservations");

    // Land on login page
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();

    // Fill form and submit
    await user.type(screen.getByLabelText("Work email"), "petr@gate.cz");
    await user.type(screen.getByLabelText("Password"), "secret123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    // Land on the original protected target: /reservations
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "My bookings",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Account" })).toBeInTheDocument();
  });
});

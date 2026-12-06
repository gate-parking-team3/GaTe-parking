import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notificationApi } from "../api/notificationApi";
import type { NotificationRecord } from "../types/notification";
import RootLayout from "./RootLayout";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      email: "petr@gate.cz",
      name: "Petr Svoboda",
      role: "user",
      status: "active",
    },
    logout: vi.fn(),
  }),
}));

function note(id: string, readAt: string | null): NotificationRecord {
  return {
    id,
    userId: "u1",
    reservationId: "r1",
    type: "start_soon",
    title: "t",
    message: "m",
    createdAt: "2026-01-01T10:00:00.000Z",
    readAt,
    reservationUrl: "/reservations/r1",
  };
}

function renderLayout() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route element={<RootLayout />}>
          <Route index element={<p>page</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("RootLayout notifications bell", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows the unread count in the badge and label", async () => {
    vi.spyOn(notificationApi, "list").mockResolvedValue([
      note("a", null),
      note("b", null),
      note("c", "2026-01-01T11:00:00.000Z"),
    ]);
    renderLayout();
    const bell = await screen.findByRole("link", {
      name: "Notifications, 2 unread",
    });
    expect(bell).toHaveTextContent("2");
  });

  it("shows no badge when everything is read", async () => {
    const list = vi
      .spyOn(notificationApi, "list")
      .mockResolvedValue([note("c", "2026-01-01T11:00:00.000Z")]);
    renderLayout();
    const bell = await screen.findByRole("link", { name: "Notifications" });
    await vi.waitFor(() => expect(list).toHaveBeenCalled());
    expect(bell.querySelector("b")).toBeNull();
  });

  it("stays quiet when loading fails and refreshes every minute", async () => {
    const list = vi
      .spyOn(notificationApi, "list")
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue([note("a", null)]);
    renderLayout();
    expect(
      await screen.findByRole("link", { name: "Notifications" }),
    ).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(list).toHaveBeenCalledTimes(2);
    expect(
      await screen.findByRole("link", { name: "Notifications, 1 unread" }),
    ).toBeInTheDocument();
  });
});

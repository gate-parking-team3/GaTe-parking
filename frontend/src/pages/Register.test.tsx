import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authApi } from "../api/authApi";
import { ApiError } from "../api/client";
import type { User } from "../types/auth";
import Register from "./Register";

const created: User = {
  id: "u2",
  email: "jana@gate.cz",
  name: "Jana Nova",
  role: "user",
  status: "pending",
};

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={["/register"]}>
      <Routes>
        <Route path="register" element={<Register />} />
        <Route path="login" element={<h1>Sign in page</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fill(
  user: ReturnType<typeof userEvent.setup>,
  password = "secret123",
  repeat = "secret123",
) {
  await user.type(screen.getByLabelText("Full name"), "  Jana Nova ");
  await user.type(screen.getByLabelText("Work email"), " Jana@Gate.cz ");
  await user.type(screen.getByLabelText("Password"), password);
  await user.type(screen.getByLabelText("Repeat password"), repeat);
}

describe("Register page", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("labels every input", () => {
    renderRegister();
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
    expect(screen.getByLabelText("Work email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.getByLabelText("Repeat password")).toBeInTheDocument();
  });

  it("validates fields and does not call the API", async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(authApi, "register");
    renderRegister();
    await user.type(screen.getByLabelText("Work email"), "nope");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.type(screen.getByLabelText("Repeat password"), "other");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      screen.getByText("Full name must be 2 to 150 characters."),
    ).toBeInTheDocument();
    expect(screen.getByText("Enter a valid work email.")).toBeInTheDocument();
    expect(
      screen.getByText("Password must be at least 8 characters."),
    ).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it("rejects passwords over 72 bytes", async () => {
    const user = userEvent.setup();
    const long = "é".repeat(37);
    renderRegister();
    await fill(user, long, long);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(
      screen.getByText("Password cannot exceed 72 bytes."),
    ).toBeInTheDocument();
  });

  it("submits trimmed values and shows the approval screen", async () => {
    const user = userEvent.setup();
    const spy = vi
      .spyOn(authApi, "register")
      .mockResolvedValue({ user: created });
    renderRegister();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(spy).toHaveBeenCalledWith({
      name: "Jana Nova",
      email: "jana@gate.cz",
      password: "secret123",
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "An administrator must approve it",
    );
    await user.click(screen.getByRole("link", { name: "Back to sign in" }));
    expect(screen.getByText("Sign in page")).toBeInTheDocument();
  });

  it("shows a friendly message when the email is taken", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "register").mockRejectedValue(
      new ApiError("Email already registered", 409),
    );
    renderRegister();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An account with this email already exists.",
    );
  });

  it("explains rate limiting", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "register").mockRejectedValue(
      new ApiError("Too many registrations", 429),
    );
    renderRegister();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts, try again later.",
    );
  });

  it("explains invalid input from the server", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "register").mockRejectedValue(
      new ApiError("Invalid input", 400),
    );
    renderRegister();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Check your details and try again.",
    );
  });

  it("shows other API errors in an alert", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "register").mockRejectedValue(
      new ApiError("Something went wrong", 500),
    );
    renderRegister();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong",
    );
  });
});

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { employeeApi } from "../api/employeeApi";
import Employees from "./Employees";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "e1", name: "Eva Admin" } }),
}));

// The permit review card has its own tests and loads its own data.
vi.mock("../components/PermitReview", () => ({ default: () => null }));

const mockEmployees = [
  {
    id: "e1",
    name: "Eva Admin",
    email: "eva@gate.cz",
    role: "admin" as const,
    status: "active" as const,
  },
  {
    id: "e2",
    name: "Petr User",
    email: "petr@gate.cz",
    role: "user" as const,
    status: "pending" as const,
  },
  {
    id: "e3",
    name: "Blocked User",
    email: "blocked@gate.cz",
    role: "user" as const,
    status: "disabled" as const,
  },
];

describe("Employees page", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Employee list rendering", () => {
    it("renders loading indicator while fetching employees", () => {
      vi.spyOn(employeeApi, "list").mockImplementation(
        () => new Promise(() => {}),
      );

      render(<Employees />);

      expect(screen.getByRole("status")).toHaveTextContent(
        "Loading employees…",
      );
    });

    it("displays error message and allows retry when employee list fails to load", async () => {
      const user = userEvent.setup();
      const listSpy = vi
        .spyOn(employeeApi, "list")
        .mockRejectedValueOnce(new ApiError("Failed to load", 500))
        .mockResolvedValueOnce({ employees: mockEmployees });

      render(<Employees />);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Failed to load",
      );
      const retryBtn = screen.getByRole("button", { name: "Retry" });
      await user.click(retryBtn);

      expect(listSpy).toHaveBeenCalledTimes(2);
      expect(await screen.findByText("Eva Admin")).toBeInTheDocument();
    });

    it("displays empty state when no employees exist", async () => {
      vi.spyOn(employeeApi, "list").mockResolvedValue({ employees: [] });

      render(<Employees />);

      expect(
        await screen.findByText("No employees registered yet."),
      ).toBeInTheDocument();
    });

    it("renders employees table with correct role labels and status badges", async () => {
      vi.spyOn(employeeApi, "list").mockResolvedValue({
        employees: mockEmployees,
      });

      render(<Employees />);

      expect(await screen.findByText("Eva Admin")).toBeInTheDocument();
      expect(screen.getByText("eva@gate.cz")).toBeInTheDocument();
      expect(screen.getByText("Administrator")).toBeInTheDocument();
      expect(screen.getByText("Active")).toBeInTheDocument();

      expect(screen.getByText("Petr User")).toBeInTheDocument();
      expect(screen.getByText("petr@gate.cz")).toBeInTheDocument();
      expect(screen.getByText("Awaiting activation")).toBeInTheDocument();

      expect(screen.getByText("Blocked User")).toBeInTheDocument();
      expect(screen.getByText("Disabled")).toBeInTheDocument();

      // Ensure no "Approve" button is present anywhere
      expect(screen.queryByText(/Approve/i)).not.toBeInTheDocument();
    });
  });

  describe("Employee registration form", () => {
    it("validates name and email fields before submission", async () => {
      const user = userEvent.setup();
      vi.spyOn(employeeApi, "list").mockResolvedValue({ employees: [] });

      render(<Employees />);
      await user.click(screen.getByRole("button", { name: "Invite someone" }));

      const submitBtn = screen.getByRole("button", {
        name: "Create invitation",
      });

      // Submit empty
      await user.click(submitBtn);

      expect(
        screen.getByText("Name must be between 2 and 150 characters."),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Please enter a valid email address."),
      ).toBeInTheDocument();

      // Fix name, leave bad email
      const nameInput = screen.getByLabelText("Full name");
      const emailInput = screen.getByLabelText("Work email");

      await user.type(nameInput, "Jana Novak");
      await user.type(emailInput, "not-an-email");
      await user.click(submitBtn);

      expect(
        screen.queryByText("Name must be between 2 and 150 characters."),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText("Please enter a valid email address."),
      ).toBeInTheDocument();
    });

    it("submits trimmed name and lowercased email, refetches list, and clears form", async () => {
      const user = userEvent.setup();
      const listSpy = vi
        .spyOn(employeeApi, "list")
        .mockResolvedValueOnce({ employees: [] })
        .mockResolvedValueOnce({
          employees: [
            {
              id: "e4",
              name: "Jana Novak",
              email: "jana@gate.cz",
              role: "user",
              status: "pending",
            },
          ],
        });

      const registerSpy = vi.spyOn(employeeApi, "register").mockResolvedValue({
        employee: {
          id: "e4",
          name: "Jana Novak",
          email: "jana@gate.cz",
          role: "user",
          status: "pending",
        },
        invitation: {
          token:
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          expiresAt: "2026-11-12T12:00:00.000Z",
        },
      });

      render(<Employees />);
      await user.click(screen.getByRole("button", { name: "Invite someone" }));

      const nameInput = screen.getByLabelText("Full name");
      const emailInput = screen.getByLabelText("Work email");
      const submitBtn = screen.getByRole("button", {
        name: "Create invitation",
      });

      await user.type(nameInput, "  Jana Novak  ");
      await user.type(emailInput, "  JANA@GATE.CZ  ");
      await user.click(submitBtn);

      expect(registerSpy).toHaveBeenCalledWith({
        name: "Jana Novak",
        email: "jana@gate.cz",
      });

      expect(
        await screen.findByText(
          "Employee Jana Novak registered and awaiting activation.",
        ),
      ).toBeInTheDocument();

      // Form inputs cleared
      expect(nameInput).toHaveValue("");
      expect(emailInput).toHaveValue("");

      // List was refreshed
      expect(listSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Jana Novak")).toBeInTheDocument();
    });

    it("handles duplicate email 409 conflict gracefully", async () => {
      const user = userEvent.setup();
      vi.spyOn(employeeApi, "list").mockResolvedValue({ employees: [] });
      vi.spyOn(employeeApi, "register").mockRejectedValue(
        new ApiError("Email already registered", 409),
      );

      render(<Employees />);
      await user.click(screen.getByRole("button", { name: "Invite someone" }));

      await user.type(screen.getByLabelText("Full name"), "Existing User");
      await user.type(screen.getByLabelText("Work email"), "existing@gate.cz");
      await user.click(
        screen.getByRole("button", { name: "Create invitation" }),
      );

      expect(
        await screen.findByText(
          "An employee with this email is already registered.",
        ),
      ).toBeInTheDocument();
    });

    it("retains invitation success if list refresh fails and offers retry for list", async () => {
      const user = userEvent.setup();
      vi.spyOn(employeeApi, "list")
        .mockResolvedValueOnce({ employees: [] })
        .mockRejectedValueOnce(new ApiError("List refresh network fail", 0));

      vi.spyOn(employeeApi, "register").mockResolvedValue({
        employee: {
          id: "e5",
          name: "Karel",
          email: "karel@gate.cz",
          role: "user",
          status: "pending",
        },
        invitation: {
          token:
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          expiresAt: "2026-11-12T12:00:00.000Z",
        },
      });

      render(<Employees />);
      await user.click(screen.getByRole("button", { name: "Invite someone" }));

      await user.type(screen.getByLabelText("Full name"), "Karel");
      await user.type(screen.getByLabelText("Work email"), "karel@gate.cz");
      await user.click(
        screen.getByRole("button", { name: "Create invitation" }),
      );

      // Invitation success is preserved
      expect(
        await screen.findByText(
          "Employee Karel registered and awaiting activation.",
        ),
      ).toBeInTheDocument();

      // List error shown with retry
      expect(
        screen.getByText(
          "Failed to refresh employee list. The employee was registered.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    });
  });

  describe("Activation link", () => {
    const token = "a".repeat(64);
    const expectedUrl = `${window.location.origin}/activate?token=${token}`;

    async function registerLukas(user: ReturnType<typeof userEvent.setup>) {
      vi.spyOn(employeeApi, "list").mockResolvedValue({ employees: [] });
      vi.spyOn(employeeApi, "register").mockResolvedValue({
        employee: {
          id: "e6",
          name: "Lukas",
          email: "lukas@gate.cz",
          role: "user",
          status: "pending",
        },
        invitation: { token, expiresAt: "2026-11-12T12:00:00.000Z" },
      });
      render(<Employees />);
      await user.click(screen.getByRole("button", { name: "Invite someone" }));
      await user.type(screen.getByLabelText("Full name"), "Lukas");
      await user.type(screen.getByLabelText("Work email"), "lukas@gate.cz");
      await user.click(
        screen.getByRole("button", { name: "Create invitation" }),
      );
    }

    it("shows the link from the registration response and copies it", async () => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        configurable: true,
        writable: true,
      });

      await registerLukas(user);

      expect(
        await screen.findByRole("link", { name: expectedUrl }),
      ).toBeInTheDocument();
      expect(screen.getByTestId("invitation-link")).toHaveTextContent(
        "lukas@gate.cz",
      );

      await user.click(screen.getByRole("button", { name: "Copy link" }));

      expect(writeText).toHaveBeenCalledWith(expectedUrl);
      expect(
        await screen.findByText("Activation link copied to clipboard!"),
      ).toBeInTheDocument();
    });

    it("handles clipboard failure gracefully", async () => {
      const user = userEvent.setup();
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: vi
            .fn()
            .mockRejectedValue(new Error("Clipboard permission denied")),
        },
        configurable: true,
        writable: true,
      });

      await registerLukas(user);
      await user.click(
        await screen.findByRole("button", { name: "Copy link" }),
      );

      expect(
        await screen.findByText(
          "Could not copy automatically. Please copy the URL manually.",
        ),
      ).toBeInTheDocument();
    });

    it("does not show a link when registration fails", async () => {
      const user = userEvent.setup();
      vi.spyOn(employeeApi, "list").mockResolvedValue({ employees: [] });
      vi.spyOn(employeeApi, "register").mockRejectedValue(
        new ApiError("Email already registered", 409),
      );
      render(<Employees />);
      await user.click(screen.getByRole("button", { name: "Invite someone" }));
      await user.type(screen.getByLabelText("Full name"), "Lukas");
      await user.type(screen.getByLabelText("Work email"), "lukas@gate.cz");
      await user.click(
        screen.getByRole("button", { name: "Create invitation" }),
      );

      await screen.findByRole("alert");
      expect(screen.queryByTestId("invitation-link")).not.toBeInTheDocument();
    });
  });

  describe("Duplicate emails", () => {
    it("refuses an email that is already in the list without asking the server", async () => {
      const user = userEvent.setup();
      vi.spyOn(employeeApi, "list").mockResolvedValue({
        employees: mockEmployees,
      });
      const register = vi.spyOn(employeeApi, "register");
      render(<Employees />);

      await user.click(
        await screen.findByRole("button", { name: "Invite someone" }),
      );
      await user.type(screen.getByLabelText("Full name"), "Petr Again");
      await user.type(screen.getByLabelText("Work email"), "PETR@gate.cz");
      await user.click(
        screen.getByRole("button", { name: "Create invitation" }),
      );

      expect(
        await screen.findByText(/already invited or registered/),
      ).toBeInTheDocument();
      expect(register).not.toHaveBeenCalled();
    });
  });

  describe("Editing a person", () => {
    async function open(name: string) {
      const user = userEvent.setup();
      vi.spyOn(employeeApi, "list").mockResolvedValue({
        employees: mockEmployees,
      });
      render(<Employees />);
      await user.click(
        await screen.findByRole("button", { name: `Edit ${name}` }),
      );
      return user;
    }

    it("promotes a user to administrator and updates the table", async () => {
      const update = vi.spyOn(employeeApi, "update").mockResolvedValue({
        employee: {
          id: "e2",
          name: "Petr User",
          email: "petr@gate.cz",
          role: "admin",
          status: "pending",
        },
      });
      const user = await open("Petr User");

      await user.click(screen.getByRole("button", { name: "Administrator" }));

      expect(update).toHaveBeenCalledWith("e2", { role: "admin" });
      expect(await screen.findAllByText("Administrator")).toHaveLength(3);
    });

    it("disables and re-enables access", async () => {
      const update = vi.spyOn(employeeApi, "update").mockResolvedValue({
        employee: {
          id: "e3",
          name: "Blocked User",
          email: "blocked@gate.cz",
          role: "user",
          status: "active",
        },
      });
      const user = await open("Blocked User");

      await user.click(screen.getByRole("button", { name: "Enable access" }));

      expect(update).toHaveBeenCalledWith("e3", { status: "active" });
      expect(
        await screen.findByRole("button", { name: "Disable access" }),
      ).toBeInTheDocument();
    });

    it("locks your own row", async () => {
      const user = await open("Eva Admin");
      expect(screen.getByRole("note")).toHaveTextContent("This is you");
      expect(
        screen.getByRole("button", { name: "Disable access" }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", { name: "Delete person" }),
      ).toBeDisabled();
      expect(user).toBeDefined();
    });

    it("creates a new activation link for a pending person", async () => {
      const newInvitation = vi
        .spyOn(employeeApi, "newInvitation")
        .mockResolvedValue({
          invitation: {
            token: "b".repeat(64),
            expiresAt: "2026-12-03T10:00:00.000Z",
          },
        });
      const user = await open("Petr User");

      await user.click(screen.getByRole("button", { name: "Create new link" }));

      expect(newInvitation).toHaveBeenCalledWith("e2");
      expect(
        await screen.findByRole("link", {
          name: `${window.location.origin}/activate?token=${"b".repeat(64)}`,
        }),
      ).toBeInTheDocument();
    });

    it("approves a pending account", async () => {
      const update = vi.spyOn(employeeApi, "update").mockResolvedValue({
        employee: {
          id: "e2",
          name: "Petr User",
          email: "petr@gate.cz",
          role: "user",
          status: "active",
        },
      });
      const user = await open("Petr User");

      await user.click(screen.getByRole("button", { name: "Approve" }));

      expect(update).toHaveBeenCalledWith("e2", { status: "active" });
      expect(
        await screen.findByRole("button", { name: "Disable access" }),
      ).toBeInTheDocument();
    });

    it("deletes only after a confirmation", async () => {
      const remove = vi.spyOn(employeeApi, "remove").mockResolvedValue();
      const user = await open("Petr User");

      await user.click(screen.getByRole("button", { name: "Delete person" }));
      expect(remove).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "Yes, delete" }));

      expect(remove).toHaveBeenCalledWith("e2");
      await waitFor(() =>
        expect(screen.queryByText("petr@gate.cz")).not.toBeInTheDocument(),
      );
    });

    it("shows the server's reason when a delete is refused", async () => {
      vi.spyOn(employeeApi, "remove").mockRejectedValue(
        new ApiError(
          "This person has vehicles or bookings. Disable the account instead.",
          409,
        ),
      );
      const user = await open("Petr User");

      await user.click(screen.getByRole("button", { name: "Delete person" }));
      await user.click(screen.getByRole("button", { name: "Yes, delete" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Disable the account instead.",
      );
      expect(screen.getAllByText("petr@gate.cz")).toHaveLength(2);
    });
  });
});

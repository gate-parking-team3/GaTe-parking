import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { type Permit, permitApi } from "../api/permitApi";
import Account from "./Account";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Jana Nova", email: "jana@gate.cz" },
  }),
}));

const permit: Permit = {
  number: "ZTP-1",
  validUntil: "2099-01-31",
  hasFile: false,
  status: "pending",
  submittedAt: "2026-12-06T10:00:00.000Z",
};

describe("Account page", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the user, a loading state and then the permit status", async () => {
    vi.spyOn(permitApi, "mine").mockResolvedValue({ permit });
    render(<Account />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading your permit…",
    );
    expect(await screen.findByText("Pending review")).toBeInTheDocument();
    expect(screen.getByText(/jana@gate.cz/)).toBeInTheDocument();
    expect(screen.getByLabelText("Permit number")).toHaveValue("ZTP-1");
    expect(screen.getByRole("note")).toHaveTextContent("approved");
  });

  it("shows an error with retry", async () => {
    const user = userEvent.setup();
    const spy = vi
      .spyOn(permitApi, "mine")
      .mockRejectedValueOnce(new ApiError("Boom", 500))
      .mockResolvedValueOnce({ permit: null });
    render(<Account />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Boom");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("button", { name: "Submit permit" }),
    ).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("validates before saving", async () => {
    const user = userEvent.setup();
    vi.spyOn(permitApi, "mine").mockResolvedValue({ permit: null });
    const save = vi.spyOn(permitApi, "save");
    render(<Account />);
    await user.click(
      await screen.findByRole("button", { name: "Submit permit" }),
    );
    expect(
      screen.getByText("Permit number must be 1 to 50 characters."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Choose a date in the future."),
    ).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it("rejects files that are too large or the wrong type", async () => {
    const user = userEvent.setup({ applyAccept: false });
    vi.spyOn(permitApi, "mine").mockResolvedValue({ permit: null });
    const save = vi.spyOn(permitApi, "save");
    render(<Account />);
    await user.type(await screen.findByLabelText("Permit number"), "A1");
    fireEvent.change(screen.getByLabelText("Valid until"), {
      target: { value: "2099-01-01" },
    });
    const big = new File([new Uint8Array(1.5 * 1024 * 1024 + 1)], "a.pdf", {
      type: "application/pdf",
    });
    await user.upload(screen.getByLabelText(/Permit file/), big);
    await user.click(screen.getByRole("button", { name: "Submit permit" }));
    expect(
      screen.getByText("The file must be 1.5 MB or smaller."),
    ).toBeInTheDocument();

    const txt = new File(["x"], "a.txt", { type: "text/plain" });
    await user.upload(screen.getByLabelText(/Permit file/), txt);
    await user.click(screen.getByRole("button", { name: "Submit permit" }));
    expect(
      screen.getByText("The file must be a JPEG, PNG or PDF."),
    ).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it("saves the permit with its file as a data URL", async () => {
    const user = userEvent.setup();
    vi.spyOn(permitApi, "mine").mockResolvedValue({ permit: null });
    const save = vi
      .spyOn(permitApi, "save")
      .mockResolvedValue({ permit: { ...permit, hasFile: true } });
    render(<Account />);
    await user.type(await screen.findByLabelText("Permit number"), " ZTP-1 ");
    fireEvent.change(screen.getByLabelText("Valid until"), {
      target: { value: "2099-01-31" },
    });
    await user.upload(
      screen.getByLabelText(/Permit file/),
      new File(["abc"], "ztp.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: "Submit permit" }));

    expect(await screen.findByText(/Permit saved/)).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith({
      number: "ZTP-1",
      validUntil: "2099-01-31",
      fileName: "ztp.png",
      fileData: expect.stringMatching(/^data:image\/png;base64,/),
    });
    expect(screen.getByText("Pending review")).toBeInTheDocument();
  });

  it("shows server errors when saving fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(permitApi, "mine").mockResolvedValue({ permit: null });
    vi.spyOn(permitApi, "save").mockRejectedValue(
      new ApiError("Invalid permit", 400),
    );
    render(<Account />);
    await user.type(await screen.findByLabelText("Permit number"), "A1");
    fireEvent.change(screen.getByLabelText("Valid until"), {
      target: { value: "2099-01-01" },
    });
    await user.click(screen.getByRole("button", { name: "Submit permit" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid permit",
    );
  });
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { type AdminPermit, permitApi } from "../api/permitApi";
import PermitReview from "./PermitReview";

const base = {
  validUntil: "2099-01-31",
  submittedAt: "2026-12-06T10:00:00.000Z",
};
const jana: AdminPermit = {
  ...base,
  userId: "u1",
  name: "Jana Nova",
  email: "jana@gate.cz",
  number: "ZTP-1",
  hasFile: true,
  status: "pending",
};
const permits: AdminPermit[] = [
  jana,
  {
    ...base,
    userId: "u2",
    name: "Old Approved",
    email: "old@gate.cz",
    number: "ZTP-2",
    hasFile: false,
    status: "approved",
  },
];

describe("PermitReview", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows loading, then only pending permits", async () => {
    vi.spyOn(permitApi, "list").mockResolvedValue({ permits });
    render(<PermitReview />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading permits…");
    expect(await screen.findByText("Jana Nova")).toBeInTheDocument();
    expect(screen.queryByText("Old Approved")).not.toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    vi.spyOn(permitApi, "list").mockResolvedValue({ permits: [] });
    render(<PermitReview />);
    expect(
      await screen.findByText("No permits waiting for review."),
    ).toBeInTheDocument();
  });

  it("shows an error with retry", async () => {
    const user = userEvent.setup();
    const spy = vi
      .spyOn(permitApi, "list")
      .mockRejectedValueOnce(new ApiError("Nope", 500))
      .mockResolvedValueOnce({ permits: [] });
    render(<PermitReview />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nope");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByText("No permits waiting for review."),
    ).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("approves and removes the row", async () => {
    const user = userEvent.setup();
    vi.spyOn(permitApi, "list").mockResolvedValue({ permits });
    const review = vi
      .spyOn(permitApi, "review")
      .mockResolvedValue({ permit: { ...jana, status: "approved" } });
    render(<PermitReview />);
    await user.click(
      await screen.findByRole("button", {
        name: "Approve permit of Jana Nova",
      }),
    );
    expect(review).toHaveBeenCalledWith("u1", "approved");
    expect(
      await screen.findByText("No permits waiting for review."),
    ).toBeInTheDocument();
  });

  it("rejects and shows errors from the server", async () => {
    const user = userEvent.setup();
    vi.spyOn(permitApi, "list").mockResolvedValue({ permits });
    const review = vi
      .spyOn(permitApi, "review")
      .mockRejectedValue(new ApiError("Permit has expired", 409));
    render(<PermitReview />);
    await user.click(
      await screen.findByRole("button", { name: "Reject permit of Jana Nova" }),
    );
    expect(review).toHaveBeenCalledWith("u1", "rejected");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Permit has expired",
    );
    expect(screen.getByText("Jana Nova")).toBeInTheDocument();
  });

  it("opens the file in a new tab", async () => {
    const user = userEvent.setup();
    vi.spyOn(permitApi, "list").mockResolvedValue({ permits });
    vi.spyOn(permitApi, "file").mockResolvedValue(new Blob(["x"]));
    const create = vi.fn(() => "blob:test");
    vi.stubGlobal("URL", { ...URL, createObjectURL: create });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<PermitReview />);
    await user.click(
      await screen.findByRole("button", { name: "View file for Jana Nova" }),
    );
    expect(permitApi.file).toHaveBeenCalledWith("u1");
    expect(open).toHaveBeenCalledWith("blob:test", "_blank", "noopener");
  });
});

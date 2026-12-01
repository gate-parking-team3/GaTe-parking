import { render, screen } from "@testing-library/react";
import { ListSkeleton, Loading, Skel, TableSkeleton } from "./Skeleton";

describe("Skeleton", () => {
  it("announces one loading message and hides the placeholder boxes", () => {
    render(
      <Loading label="Loading bookings…">
        <Skel className="w-40" />
      </Loading>,
    );

    const status = screen.getByRole("status", { name: "" });
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("Loading bookings…");
    expect(status.querySelector(".skel")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("draws the requested number of list rows", () => {
    const { container } = render(
      <ListSkeleton label="Loading vehicles…" rows={4} plate trail="pill" />,
    );

    expect(container.querySelectorAll(".item")).toHaveLength(4);
    expect(container.querySelectorAll(".skel-plate")).toHaveLength(4);
    expect(container.querySelectorAll(".skel-pill")).toHaveLength(4);
  });

  it("draws a table with a header and body rows", () => {
    const { container } = render(
      <TableSkeleton label="Loading…" rows={3} cols={2} />,
    );

    expect(container.querySelectorAll("thead th")).toHaveLength(2);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(3);
  });
});

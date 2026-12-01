import type { UserStatus } from "../types/auth";

/** Account status as a coloured pill (colours per docs/design-system.md). */
export default function StatusPill({ status }: { status: UserStatus }) {
  switch (status) {
    case "pending":
      return <span className="pill amber">Awaiting activation</span>;
    case "active":
      return <span className="pill green">Active</span>;
    case "disabled":
      return <span className="pill gray">Disabled</span>;
  }
}

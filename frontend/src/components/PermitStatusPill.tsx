import type { PermitStatus } from "../api/permitApi";

/** Permit review status as a pill (pending amber, approved green, rejected gray). */
export default function PermitStatusPill({ status }: { status: PermitStatus }) {
  switch (status) {
    case "pending":
      return <span className="pill amber">Pending review</span>;
    case "approved":
      return <span className="pill green">Approved</span>;
    case "rejected":
      return <span className="pill gray">Rejected</span>;
  }
}

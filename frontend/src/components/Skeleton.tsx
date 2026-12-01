import type { ReactNode } from "react";

/** A grey placeholder block. Size it with the `skel-*` and `w-*` classes. */
export function Skel({ className = "" }: { className?: string }) {
  return <span className={`skel ${className}`.trim()} aria-hidden="true" />;
}

/** Screen readers hear one "Loading…" message instead of a pile of empty boxes. */
export function Loading({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" className="loading">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** Rows of a list card: optional plate in front, two text lines, optional pill or chevron behind. */
export function ListSkeleton({
  label,
  rows = 3,
  plate = false,
  trail = "none",
}: {
  label: string;
  rows?: number;
  plate?: boolean;
  trail?: "none" | "pill";
}) {
  return (
    <Loading label={label}>
      <div className="card">
        {Array.from({ length: rows }, (_, i) => (
          <div className="item" key={i}>
            {plate && <Skel className="skel-plate" />}
            <div className="grow stack">
              <Skel className="w-40" />
              <Skel className="w-60" />
            </div>
            {trail === "pill" && <Skel className="skel-pill" />}
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** A table card with a header row and `rows` body rows. */
export function TableSkeleton({
  label,
  rows = 4,
  cols = 3,
}: {
  label: string;
  rows?: number;
  cols?: number;
}) {
  return (
    <Loading label={label}>
      <div className="card">
        <table className="tbl">
          <thead>
            <tr>
              {Array.from({ length: cols }, (_, c) => (
                <th key={c}>
                  <Skel className="w-60" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                {Array.from({ length: cols }, (_, c) => (
                  <td key={c}>
                    <Skel className={c === 0 ? "w-80" : "w-60"} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Loading>
  );
}

/** The big spot number with its lot, time and vehicle lines (Home). */
export function HeroSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="hero">
        <Skel className="skel-num" />
        <div className="hero-body">
          <Skel className="skel-pill" />
          <div className="stack">
            <Skel className="skel-title w-60" />
            <Skel className="w-40" />
          </div>
          <div className="facts">
            <Skel className="w-80" />
            <Skel className="skel-plate" />
          </div>
          <Skel className="skel-btn-lg" />
        </div>
      </div>
    </Loading>
  );
}

/** Lot rows with a bar and a big free/total number (Home). */
export function LotRowsSkeleton({
  label,
  rows = 2,
}: {
  label: string;
  rows?: number;
}) {
  return (
    <Loading label={label}>
      <div className="card open">
        {Array.from({ length: rows }, (_, i) => (
          <div className="lot-row" key={i}>
            <div className="grow stack">
              <Skel className="skel-title w-30" />
              <Skel className="w-40" />
              <Skel className="skel-bar" />
            </div>
            <Skel className="skel-free" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** A lot's page: title, four figures and a grid of spot tiles. */
export function LotDetailSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="stack">
        <Skel className="skel-title w-30" />
        <Skel className="w-40" />
      </div>
      <div className="figures">
        {Array.from({ length: 4 }, (_, i) => (
          <Skel className="skel-free" key={i} />
        ))}
      </div>
      <div className="tiles">
        {Array.from({ length: 8 }, (_, i) => (
          <Skel className="skel-tile" key={i} />
        ))}
      </div>
    </Loading>
  );
}

/** The numbered steps of a form (Book a spot). */
export function FormSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="card">
        {Array.from({ length: 3 }, (_, i) => (
          <div className="step" key={i}>
            <Skel className="w-30" />
            <div className="row">
              <Skel className="skel-input" />
              <Skel className="skel-input" />
            </div>
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** A whole page: title, subtitle and a list (used while the session loads). */
export function PageSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="stack">
        <Skel className="skel-title w-30" />
        <Skel className="w-40" />
      </div>
      <div className="card">
        {Array.from({ length: 3 }, (_, i) => (
          <div className="item" key={i}>
            <div className="grow stack">
              <Skel className="w-40" />
              <Skel className="w-60" />
            </div>
          </div>
        ))}
      </div>
    </Loading>
  );
}

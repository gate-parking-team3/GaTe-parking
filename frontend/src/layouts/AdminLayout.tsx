import { NavLink, Outlet } from "react-router";

const tabs = [
  { to: "/admin/overview", label: "Overview" },
  { to: "/admin/bookings", label: "Bookings" },
  { to: "/admin/spots", label: "Spots" },
  { to: "/admin/employees", label: "People" },
  { to: "/admin/activity-history", label: "Activity" },
];

/** One "Admin" page: a title, a tab bar and the page of the chosen tab. */
export default function AdminLayout() {
  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Admin</h1>
        </div>
      </div>
      <nav className="seg" aria-label="Admin">
        {tabs.map(({ to, label }) => (
          <NavLink key={to} to={to}>
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

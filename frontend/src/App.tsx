import { Navigate, Routes, Route } from "react-router";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import AdminLayout from "./layouts/AdminLayout";
import RootLayout from "./layouts/RootLayout";
import Account from "./pages/Account";
import ActivityHistory from "./pages/ActivityHistory";
import AdminBookings from "./pages/AdminBookings";
import AdminOverview from "./pages/AdminOverview";
import AdminSpots from "./pages/AdminSpots";
import History from "./pages/History";
import Home from "./pages/Home";
import LotDetail from "./pages/LotDetail";
import Login from "./pages/Login";
import Activate from "./pages/Activate";
import Register from "./pages/Register";
import Book from "./pages/Book";
import Employees from "./pages/Employees";
import NotFound from "./pages/NotFound";
import Notifications from "./pages/Notifications";
import Reservations from "./pages/Reservations";
import ReservationDetail from "./pages/ReservationDetail";
import Vehicles from "./pages/Vehicles";

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<RootLayout />}>
          <Route path="login" element={<Login />} />
          <Route path="activate" element={<Activate />} />
          <Route path="register" element={<Register />} />
          <Route element={<ProtectedRoute />}>
            <Route index element={<Home />} />
            <Route path="lots/:lotId" element={<LotDetail />} />
            <Route path="book" element={<Book />} />
            <Route path="reservations" element={<Reservations />} />
            <Route path="reservations/:id" element={<ReservationDetail />} />
            <Route path="vehicles" element={<Vehicles />} />
            <Route path="history" element={<History />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="account" element={<Account />} />
          </Route>
          <Route element={<ProtectedRoute requiredRole="admin" />}>
            <Route path="admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="overview" replace />} />
              <Route path="overview" element={<AdminOverview />} />
              <Route path="bookings" element={<AdminBookings />} />
              <Route path="employees" element={<Employees />} />
              <Route path="spots" element={<AdminSpots />} />
              <Route path="activity-history" element={<ActivityHistory />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}

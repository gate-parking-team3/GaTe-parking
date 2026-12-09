import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import {
  createAdminSpotRouter,
  createAuditLogRouter,
} from "./admin/admin-spot.routes.js";
import {
  createAdminOverviewRouter,
  createAdminReservationsRouter,
} from "./admin/admin-overview.routes.js";
import { createSpotMapRouter } from "./reservations/spot-map.routes.js";
import { employeesRouter } from "./admin/employees.routes.js";
import {
  mongoAdminSpotStore,
  mongoParkingLotLookup,
  type AdminSpotStore,
  type ParkingLotLookup,
} from "./admin/spot.store.js";
import { mongoAuditLogStore } from "./audit/audit.store.js";
import type { AuditLogStore } from "./audit/audit.types.js";
import { authRouter } from "./auth/auth.routes.js";
import { createNotificationRouter } from "./notifications/notification.routes.js";
import { requireAuth, requireRole } from "./auth/middleware.js";
import {
  apiLimiter,
  DEFAULT_RATE_LIMITS,
  loginLimiter,
  registerLimiter,
  type RateLimits,
} from "./auth/rate-limit.js";
import {
  createAdminPermitRouter,
  createMePermitRouter,
} from "./permits/permit.routes.js";
import { mongoPermitStore, type PermitStore } from "./permits/permit.store.js";
import {
  activationRouter,
  invitationInboxRouter,
  registrationRouter,
  type FakeMailbox,
} from "./registration/registration.routes.js";
import type { UserStore } from "./users/user.js";
import {
  createLotRouter,
  createReservationRouter,
} from "./reservations/reservation.routes.js";
import { settleMiddleware } from "./reservations/settle.js";
import {
  mongoReservationStore,
  type ReservationStore,
} from "./reservations/reservation.store.js";
import { createPaymentRouter } from "./payments/payment.routes.js";
import { createHistoryRouter } from "./history/history.routes.js";
import { mongoUserStore } from "./users/user.model.js";
import { mongoUserUsage, type UserUsage } from "./users/user.usage.js";
import { createVehicleRouter } from "./vehicles/vehicle.routes.js";
import {
  mongoVehicleRepository,
  type VehicleRepository,
} from "./vehicles/vehicle.repository.js";
import { mongoVehicleUsage } from "./vehicles/vehicle.usage.js";

type AppOptions = {
  dbReady?: () => boolean;
  users?: UserStore;
  jwtSecret?: string;
  rateLimits?: RateLimits;
  spots?: AdminSpotStore;
  auditLogs?: AuditLogStore;
  lots?: ParkingLotLookup;
  userUsage?: UserUsage;
  permits?: PermitStore;
  vehicles?: Pick<VehicleRepository, "listByOwner">;
  reservations?: ReservationStore;
  now?: () => Date;
};

export function createApp({
  dbReady = () => mongoose.connection.readyState === 1,
  users = mongoUserStore,
  jwtSecret = process.env.JWT_SECRET ?? "",
  rateLimits = DEFAULT_RATE_LIMITS,
  spots = mongoAdminSpotStore,
  auditLogs = mongoAuditLogStore,
  lots = mongoParkingLotLookup,
  userUsage = mongoUserUsage,
  permits = mongoPermitStore,
  vehicles = mongoVehicleRepository,
  reservations = mongoReservationStore,
  now = () => new Date(),
}: AppOptions = {}) {
  const app = express();
  // Behind a hosting proxy (Render) the real client IP is in X-Forwarded-For.
  // TRUST_PROXY is the number of proxies in front of the app; unset locally.
  const trustProxy = Number(process.env.TRUST_PROXY ?? 0);
  if (trustProxy > 0) app.set("trust proxy", trustProxy);
  app.use(cors());
  // The permit upload carries a file, so only this signed-in route gets a bigger body limit.
  app.use(
    "/api/me/permit",
    apiLimiter(rateLimits.api),
    requireAuth(users, jwtSecret),
    express.json({ limit: "2.5mb" }),
  );
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    const db = dbReady();
    res
      .status(db ? 200 : 503)
      .json({ status: db ? "ok" : "degraded", db: db ? "up" : "down" });
  });

  // Development stand-in for sending invitation emails.
  const mailbox: FakeMailbox = new Map();

  app.post("/api/auth/login", loginLimiter(rateLimits.login));
  app.post(
    "/api/auth/register",
    registerLimiter(rateLimits.register ?? DEFAULT_RATE_LIMITS.register!),
  );
  app.use(
    [
      "/api/auth",
      "/api/admin",
      "/api/vehicles",
      "/api/lots",
      "/api/reservations",
      "/api/notifications",
      "/api/payments",
      "/api/history",
      "/api/dev",
    ],
    apiLimiter(rateLimits.api),
  );
  // Parking starts and ends with the booking: catch up before any screen reads it.
  app.use(
    [
      "/api/lots",
      "/api/reservations",
      "/api/payments",
      "/api/history",
      "/api/admin/reservations",
      "/api/admin/overview",
    ],
    settleMiddleware(reservations, now, dbReady),
  );
  app.use("/api/auth/activate", activationRouter(users));
  app.use("/api/auth", authRouter(users, jwtSecret));
  app.use(
    "/api/admin/employees",
    requireAuth(users, jwtSecret),
    requireRole("admin"),
    registrationRouter(users, mailbox),
    employeesRouter(users, userUsage, auditLogs, vehicles),
  );
  app.use("/api/me/permit", createMePermitRouter({ permits, now }));
  app.use(
    "/api/admin/permits",
    requireAuth(users, jwtSecret),
    requireRole("admin"),
    createAdminPermitRouter({ permits, users, auditLogs, now }),
  );
  app.use(
    "/api/admin/spots",
    requireAuth(users, jwtSecret),
    requireRole("admin"),
    createAdminSpotRouter({ spots, auditLogs, lots, now }),
  );
  app.use(
    "/api/admin/audit-logs",
    requireAuth(users, jwtSecret),
    requireRole("admin"),
    createAuditLogRouter({ auditLogs, users }),
  );
  if (process.env.NODE_ENV !== "production") {
    app.use(
      "/api/dev/invitations",
      requireAuth(users, jwtSecret),
      requireRole("admin"),
      invitationInboxRouter(mailbox),
    );
  }
  app.use(
    "/api/vehicles",
    requireAuth(users, jwtSecret),
    createVehicleRouter({ usage: mongoVehicleUsage(users) }),
  );
  app.use(
    "/api/admin/reservations",
    requireAuth(users, jwtSecret),
    requireRole("admin"),
    createAdminReservationsRouter({ users, now }),
  );
  app.use(
    "/api/admin/overview",
    requireAuth(users, jwtSecret),
    requireRole("admin"),
    createAdminOverviewRouter({ users, permits, now }),
  );
  app.use(
    "/api/lots",
    requireAuth(users, jwtSecret),
    createSpotMapRouter({ permits, now }),
    createLotRouter({ permits }),
  );
  app.use(
    "/api/notifications",
    requireAuth(users, jwtSecret),
    createNotificationRouter(),
  );
  app.use(
    "/api/reservations",
    requireAuth(users, jwtSecret),
    createReservationRouter({ permits }),
  );
  app.use(
    "/api/payments",
    requireAuth(users, jwtSecret),
    createPaymentRouter(),
  );
  app.use("/api/history", requireAuth(users, jwtSecret), createHistoryRouter());

  app.use(jsonErrors);

  return app;
}

// Keeps the { error } shape for malformed JSON and unexpected failures, without leaking details.
const jsonErrors: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status = (err as { status?: number }).status ?? 500;
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: "Invalid request" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
};

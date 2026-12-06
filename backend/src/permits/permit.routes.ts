import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import type { AuditLogStore } from "../audit/audit.types.js";
import type { UserStore } from "../users/user.js";
import {
  parsePermitInput,
  splitDataUrl,
  todayString,
  toPublicPermit,
} from "./permit.js";
import type { PermitStore } from "./permit.store.js";

type Deps = { permits: PermitStore; now: () => Date };

/** Mounted at /api/me/permit. Needs requireAuth in front. */
export function createMePermitRouter({ permits, now }: Deps): Router {
  const router = Router();

  router.get(
    "/",
    handle(async (req, res) => {
      const permit = await permits.get(req.user!.id);
      res.json({ permit: permit ? toPublicPermit(permit) : null });
    }),
  );

  router.put(
    "/",
    handle(async (req, res) => {
      const parsed = parsePermitInput(req.body, now());
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const saved = await permits.put(req.user!.id, parsed.value, now());
      res.json({ permit: toPublicPermit(saved) });
    }),
  );

  return router;
}

/** Mounted at /api/admin/permits. Needs requireAuth + requireRole("admin") in front. */
export function createAdminPermitRouter({
  permits,
  users,
  auditLogs,
  now,
}: Deps & { users: UserStore; auditLogs: AuditLogStore }): Router {
  const router = Router();

  router.get(
    "/",
    handle(async (_req, res) => {
      const list = await permits.list();
      const result = [];
      for (const permit of list) {
        const owner = await users.findById(permit.userId);
        if (!owner) continue;
        result.push({
          userId: permit.userId,
          name: owner.name,
          email: owner.email,
          ...toPublicPermit(permit),
        });
      }
      res.json({ permits: result });
    }),
  );

  router.get(
    "/:userId/file",
    handle(async (req, res) => {
      const file = await permits.getFile(String(req.params.userId));
      const parts = file ? splitDataUrl(file.dataUrl) : null;
      if (!parts) {
        res.status(404).json({ error: "Permit file not found" });
        return;
      }
      res
        .status(200)
        .type(parts.mime)
        .set("X-Content-Type-Options", "nosniff")
        .set("Content-Disposition", "attachment")
        .set("Cache-Control", "private, no-store")
        .send(parts.bytes);
    }),
  );

  router.patch(
    "/:userId",
    handle(async (req, res) => {
      const body = req.body as Record<string, unknown> | null;
      const keys = body && typeof body === "object" ? Object.keys(body) : [];
      const status = body?.status;
      if (
        keys.length !== 1 ||
        (status !== "approved" && status !== "rejected")
      ) {
        res.status(400).json({ error: "status must be approved or rejected" });
        return;
      }
      const owner = await users.findById(String(req.params.userId));
      const current = owner ? await permits.get(owner.id) : null;
      if (!owner || !current) {
        res.status(404).json({ error: "Permit not found" });
        return;
      }
      const at = now();
      if (status === "approved" && current.validUntil < todayString(at)) {
        res.status(409).json({ error: "The permit has already expired" });
        return;
      }
      const updated = await permits.review(owner.id, status, at);
      if (!updated) {
        res.status(404).json({ error: "Permit not found" });
        return;
      }
      await auditLogs.append({
        userId: req.user!.id,
        action: `Permit of ${owner.email} ${status}`,
        actionType: "permit.reviewed",
        createdAt: at,
      });
      res.json({
        permit: {
          userId: owner.id,
          name: owner.name,
          email: owner.email,
          ...toPublicPermit(updated),
        },
      });
    }),
  );

  return router;
}

function handle(
  action: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req, res, next: NextFunction) => {
    action(req, res).catch(next);
  };
}

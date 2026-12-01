import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  mongoHistoryStore,
  type HistoryRecord,
  type HistoryStore,
} from "./history.store.js";

export type HistoryDeps = {
  store: HistoryStore;
};

const defaults: HistoryDeps = {
  store: mongoHistoryStore,
};

/** Mounted at /api/history. Needs requireAuth in front. */
export function createHistoryRouter(deps: Partial<HistoryDeps> = {}): Router {
  const { store } = { ...defaults, ...deps };
  const router = Router();

  // US 2: the caller's completed and cancelled parkings, newest first.
  router.get(
    "/",
    handle(async (req, res) => {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: "Not signed in" });
        return;
      }
      const records: HistoryRecord[] = await store.listRecords(user.id);
      res.json(records);
    }),
  );

  return router;
}

// Unexpected errors go to the app's JSON error handler.
function handle(
  action: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req, res, next: NextFunction) => {
    action(req, res).catch(next);
  };
}

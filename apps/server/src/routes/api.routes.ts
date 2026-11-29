import { Router } from "express";

import { apiLimiter } from "../http/rate-limit";
import { workspacesRouter } from "../modules/workspaces/workspaces.routes";

const router = Router();

router.use(apiLimiter);
router.use("/workspaces", workspacesRouter);

export const apiRoutes = router;

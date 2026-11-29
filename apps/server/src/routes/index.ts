import { Router } from "express";

import { apiRoutes } from "./api.routes";
import { docsRoutes } from "./docs.routes";

export { authRoutes } from "./auth.routes";

const router = Router();
router.use("/api/v1", apiRoutes);
router.use(docsRoutes);

export const appRoutes = router;

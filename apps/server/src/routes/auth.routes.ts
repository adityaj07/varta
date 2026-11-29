import { Router } from "express";
import { toNodeHandler } from "better-auth/node";

import { auth } from "../services";

const router = Router();

// Better Auth must receive the unparsed request body.
router.all("/api/auth{/*path}", toNodeHandler(auth));

export const authRoutes = router;

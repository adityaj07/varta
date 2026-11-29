import { Router } from "express";
import type { NextFunction, Request, Response } from "express";

import {
  createWorkspaceRequestSchema,
  StatusCodes,
  workspaceParamsSchema,
} from "@varta/contracts";

import { getAuth, requireAuth } from "../../http/middleware/require-auth";
import { getWorkspaceAccess, requireWorkspaceMember } from "./workspaces.policy";
import { toWorkspaceDto } from "./workspaces.mapper";
import { createWorkspace, listWorkspaces } from "./workspaces.service";

const router = Router();

function parseWorkspaceParams(req: Request, _res: Response, next: NextFunction): void {
  const parsed = workspaceParamsSchema.safeParse(req.params);
  if (!parsed.success) {
    next(parsed.error);
    return;
  }

  req.params.workspaceId = parsed.data.workspaceId;
  next();
}

router.use(requireAuth);

router.post("/", async (req, res) => {
  const input = createWorkspaceRequestSchema.parse(req.body);
  const workspace = await createWorkspace({
    userId: getAuth(req).userId,
    name: input.name,
  });

  res.status(StatusCodes.HTTP_201_CREATED).json({
    data: toWorkspaceDto(workspace, "OWNER"),
  });
});

router.get("/", async (req, res) => {
  const workspaces = await listWorkspaces(getAuth(req).userId);

  res.status(StatusCodes.HTTP_200_OK).json({
    data: {
      items: workspaces.map((access) =>
        toWorkspaceDto(access.workspace, access.role),
      ),
    },
  });
});

router.get("/:workspaceId", parseWorkspaceParams, requireWorkspaceMember, (req, res) => {
  const access = getWorkspaceAccess(req);

  res.status(StatusCodes.HTTP_200_OK).json({
    data: toWorkspaceDto(access.workspace, access.role),
  });
});

export const workspacesRouter = router;

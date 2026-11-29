import type { AuthContext } from "./auth";
import type { WorkspaceAccess } from "../modules/workspaces/workspaces.mapper";

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      workspaceAccess?: WorkspaceAccess;
    }
  }
}

export {};

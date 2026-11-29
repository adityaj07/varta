import { StatusCodes } from "@varta/contracts/http-status";

export const ERROR_CODES = {
  VALIDATION_ERROR: {
    status: StatusCodes.HTTP_400_BAD_REQUEST,
    message: "Invalid request.",
  },
  UNAUTHENTICATED: {
    status: StatusCodes.HTTP_401_UNAUTHORIZED,
    message: "Authentication required.",
  },
  FORBIDDEN: {
    status: StatusCodes.HTTP_403_FORBIDDEN,
    message: "You do not have permission to do that.",
  },
  NOT_FOUND: {
    status: StatusCodes.HTTP_404_NOT_FOUND,
    message: "Resource not found.",
  },
  WORKSPACE_NOT_FOUND: {
    status: StatusCodes.HTTP_404_NOT_FOUND,
    message: "Workspace not found.",
  },
  CONFLICT: {
    status: StatusCodes.HTTP_409_CONFLICT,
    message: "Request conflicts with the current state.",
  },
  RATE_LIMITED: {
    status: StatusCodes.HTTP_429_TOO_MANY_REQUESTS,
    message: "Too many requests.",
  },
  INTERNAL_ERROR: {
    status: StatusCodes.HTTP_500_INTERNAL_SERVER_ERROR,
    message: "Something went wrong.",
  },
  SERVICE_UNAVAILABLE: {
    status: StatusCodes.HTTP_503_SERVICE_UNAVAILABLE,
    message: "Service temporarily unavailable.",
  },
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    readonly details?: unknown,
    message?: string,
  ) {
    super(message ?? ERROR_CODES[code].message);
    this.name = "AppError";
    this.status = ERROR_CODES[code].status;
  }
}

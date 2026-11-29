import cors from "cors";
import express from "express";
import helmet from "helmet";

import { ENV } from "./env.server";
import { errorHandler } from "./http/error-handler";
import { notFound } from "./http/not-found";
import { httpLogger } from "./lib/logger";
import { appRoutes, authRoutes } from "./routes";

export function createApp() {
  const app = express();

  if (ENV.NODE_ENV === "production") {
    app.set("trust proxy", 1);
  }

  app.use(httpLogger);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );
  app.use(
    cors({
      origin: ENV.CORS_ORIGIN,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      credentials: true,
      maxAge: 86_400,
    }),
  );

  app.use(authRoutes);

  app.use(express.json({ limit: "1mb" }));

  app.get("/", (_req, res) => {
    res.status(200).json({ data: { status: "ok" } });
  });

  app.use(appRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

import { Scalar } from "@scalar/express-api-reference";
import { Router } from "express";

import { openApiDocument } from "../http/openapi";

const API_DOCS_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https:",
].join("; ");

const router = Router();

router.get("/api-docs/openapi.json", (_req, res) => {
  res.json(openApiDocument);
});

router.use(
  "/api-docs",
  (_req, res, next) => {
    res.setHeader("Content-Security-Policy", API_DOCS_CSP);
    next();
  },
  Scalar({
    url: "/api-docs/openapi.json",
    pageTitle: "Varta API Reference",
  }),
);

export const docsRoutes = router;

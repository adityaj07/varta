import { createApp } from "./app";
import { logger } from "./lib/logger";
import { db } from "./services";

const app = createApp();

const server = app.listen(3000, () => {
  logger.info("server listening on http://localhost:3000");
});

async function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, "shutting down");

  server.close(async () => {
    await db.$disconnect();
    process.exit(0);
  });
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

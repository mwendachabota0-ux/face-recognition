import app from "./app";
import { readFileSync } from "node:fs";
import { createServer as createHttpsServer } from "node:https";
import { logger } from "./lib/logger";
import {
  isLocalModeEnabled,
  startExpirationCleanup,
} from "./lib/face-gate-store";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (!Number.isInteger(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const tlsCertPath = process.env.FACE_GATE_TLS_CERT;
const tlsKeyPath = process.env.FACE_GATE_TLS_KEY;
if (Boolean(tlsCertPath) !== Boolean(tlsKeyPath)) {
  throw new Error(
    "Set both FACE_GATE_TLS_CERT and FACE_GATE_TLS_KEY to enable local HTTPS.",
  );
}

const server =
  tlsCertPath && tlsKeyPath
    ? createHttpsServer(
        {
          cert: readFileSync(tlsCertPath),
          key: readFileSync(tlsKeyPath),
        },
        app,
      )
    : app;

server.listen(port, "0.0.0.0", (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info(
    {
      port,
      mode: isLocalModeEnabled() ? "local" : "preview",
      https: Boolean(tlsCertPath),
    },
    "Server listening",
  );
  startExpirationCleanup();
});

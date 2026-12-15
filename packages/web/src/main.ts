#!/usr/bin/env node
import { configFromEnv } from "./config.js";
import { startWebServer } from "./server.js";

const config = configFromEnv();
if (!["127.0.0.1", "::1", "localhost"].includes(config.host))
  process.stderr.write(
    `Attention : le serveur écoute sur ${config.host}. Placez-le derrière HTTPS (proxy inverse) et activez REDWIDOW_SECURE_COOKIE=1.\n`,
  );

try {
  const server = await startWebServer(config);
  const stop = () => void server.close().then(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
} catch (error) {
  process.stderr.write(
    `Démarrage impossible : ${error instanceof Error ? error.message : "erreur inconnue"}\n`,
  );
  process.exit(1);
}

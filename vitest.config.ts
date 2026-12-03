import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (pkg: string) =>
  fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      // Sous-chemins du paquet vscode : `@redwidow/vscode/logic/x` (ou `.js`) → `packages/vscode/src/logic/x.ts`.
      {
        find: /^@redwidow\/vscode\/(.+?)(?:\.js)?$/,
        replacement: fileURLToPath(new URL("./packages/vscode/src/$1.ts", import.meta.url)),
      },
      { find: "@redwidow/agent-opencode", replacement: src("agent-opencode") },
      { find: "@redwidow/agent-sdk", replacement: src("agent-sdk") },
      {
        find: "@redwidow/cli",
        replacement: fileURLToPath(new URL("./packages/cli/src/main.ts", import.meta.url)),
      },
      { find: "@redwidow/core", replacement: src("core") },
      { find: "@redwidow/export-html", replacement: src("export-html") },
      { find: "@redwidow/messages", replacement: src("messages") },
      { find: "@redwidow/server", replacement: src("server") },
      // Après l'alias regex ci-dessus (le premier qui correspond l'emporte).
      {
        find: "@redwidow/vscode",
        replacement: fileURLToPath(
          new URL("./packages/vscode/src/logic/integrity.ts", import.meta.url),
        ),
      },
    ],
  },
  test: {
    include: ["packages/*/test/**/*.test.ts", "test/**/*.test.ts"],
    // Les runners Windows sont lents sur les tests à nombreuses écritures disque.
    testTimeout: process.platform === "win32" ? 30_000 : 5_000,
  },
});

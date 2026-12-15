import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (pkg: string) =>
  fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@redwidow/agent-opencode": src("agent-opencode"),
      "@redwidow/agent-sdk": src("agent-sdk"),
      "@redwidow/cli": fileURLToPath(new URL("./packages/cli/src/main.ts", import.meta.url)),
      "@redwidow/core": src("core"),
      "@redwidow/export-html": src("export-html"),
      "@redwidow/messages": src("messages"),
      "@redwidow/vscode/logic": fileURLToPath(
        new URL("./packages/vscode/src/logic", import.meta.url),
      ),
      "@redwidow/vscode": fileURLToPath(
        new URL("./packages/vscode/src/logic/integrity.ts", import.meta.url),
      ),
      "@redwidow/web": src("web"),
    },
  },
  test: {
    include: ["packages/*/test/**/*.test.ts", "test/**/*.test.ts"],
    // Les runners Windows sont lents sur les tests à nombreuses écritures disque.
    testTimeout: process.platform === "win32" ? 30_000 : 5_000,
  },
});

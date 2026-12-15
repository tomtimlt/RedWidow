// Prépare le moteur du serveur web pour l'image Docker (ADR 0057) : même mécanique que
// `packages/vscode/scripts/package-vsix.mjs` (bundle esbuild du moteur, empreinte du binaire `claude`
// injectée par `define`, pas lue sur disque), mais pour la seule cible Linux de la machine de construction.
// Usage : node scripts/docker-prepare.mjs [dossier-vscode]
//   Sans argument, écrit dans packages/vscode (`run-engine.mjs`, `bin/claude`, `bin/claude.sha256`).
//   Le contrôle d'empreinte du moteur reste actif : une empreinte absente ou fausse mène à `extension.binaryMismatch`.
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("..", import.meta.url));
const vscodeSrc = join(repository, "packages", "vscode");
const out = resolve(process.argv[2] ?? vscodeSrc);

/** Cible Linux du binaire `claude` (variante glibc, celle de l'image Debian). */
export function nativeTarget(arch = process.arch) {
  if (arch === "x64") return "linux-x64";
  if (arch === "arm64") return "linux-arm64";
  throw new Error(`Architecture non prise en charge par l'image : ${arch}`);
}

/** Binaire natif : paquet optionnel du SDK, voisin du paquet agent-sdk (lien pnpm). */
export function nativeExePath(target = nativeTarget()) {
  const sdkDir = realpathSync(
    join(repository, "packages", "agent-sdk", "node_modules", "@anthropic-ai", "claude-agent-sdk"),
  );
  const exe = join(dirname(sdkDir), `claude-agent-sdk-${target}`, "claude");
  if (!existsSync(exe)) throw new Error(`Binaire claude introuvable pour ${target} : ${exe}`);
  return exe;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { build } = createRequire(join(vscodeSrc, "package.json"))("esbuild");
  const exe = nativeExePath();
  const sha = createHash("sha256").update(readFileSync(exe)).digest("hex");
  mkdirSync(join(out, "bin"), { recursive: true });
  await build({
    entryPoints: [join(vscodeSrc, "src/engine/main.ts")],
    outfile: join(out, "run-engine.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    banner: {
      js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
    },
    // OpenCode n'est pas embarqué dans l'image : `__OPENCODE_SHA256__` reste non défini (refus fail-closed).
    define: { __CLAUDE_SHA256__: JSON.stringify(sha) },
    logLevel: "warning",
  });
  copyFileSync(exe, join(out, "bin", "claude"));
  chmodSync(join(out, "bin", "claude"), 0o755);
  writeFileSync(join(out, "bin", "claude.sha256"), `${sha}\n`);
  console.log(`moteur : ${join(out, "run-engine.mjs")} ; claude ${nativeTarget()} sha256 ${sha}`);
}

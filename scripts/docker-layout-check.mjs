// Simulation vérifiable de l'arborescence runtime de l'image (ADR 0057), sans Docker.
// À lancer après `pnpm build`. Vérifie les fichiers que le Dockerfile copie, prépare le moteur dans un
// dossier temporaire (même script que le Dockerfile : scripts/docker-prepare.mjs), puis contrôle la chaîne
// de résolution du serveur (defaultEngine) et le contrôle d'empreinte du binaire `claude`.
// Ne vérifie PAS `docker build` lui-même (couches, pnpm prune, client docker).
import { execFileSync, fork } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repository = fileURLToPath(new URL("..", import.meta.url));
const at = (...parts) => join(repository, ...parts);
const failures = [];
const check = (ok, label) => {
  console.log(`${ok ? "ok  " : "ECHEC"} ${label}`);
  if (!ok) failures.push(label);
};

// 1. Fichiers copiés dans l'étape d'exécution.
for (const file of [
  "packages/web/dist/main.js",
  "packages/web/public/theme.css",
  "packages/web/package.json",
  "packages/vscode/dist/logic/controller.js",
  "packages/vscode/dist/logic/integrity.js",
  "packages/vscode/media/chat.js",
  "packages/vscode/package.json",
  "packages/core/dist/index.js",
])
  check(existsSync(at(file)), `présent : ${file}`);
check(existsSync(at("packages/web/node_modules/ws/package.json")), "dépendance de production : ws");
check(existsSync(at("packages/agent-sdk/node_modules/zod")), "zod présent (agent-sdk)");
check(
  existsSync(at("packages/agent-sdk/node_modules/@anthropic-ai/sdk")),
  "@anthropic-ai/sdk présent (agent-sdk)",
);

// 2. Moteur : arborescence déjà préparée (image ou dépôt où docker-prepare a été lancé), sinon préparation
// dans un dossier temporaire (le dépôt n'est pas modifié).
const prepared =
  existsSync(at("packages/vscode/run-engine.mjs")) && existsSync(at("packages/vscode/bin/claude"));
const tmp = prepared ? at("packages/vscode") : mkdtempSync(join(tmpdir(), "rw-docker-layout-"));
check(
  true,
  prepared
    ? "moteur préparé trouvé dans packages/vscode"
    : "moteur préparé dans un dossier temporaire",
);
try {
  if (!prepared)
    execFileSync(process.execPath, [at("scripts/docker-prepare.mjs"), tmp], { stdio: "pipe" });
  const exe = join(tmp, "bin", "claude");
  const bundle = join(tmp, "run-engine.mjs");
  check(existsSync(bundle), "run-engine.mjs produit");
  check(existsSync(exe) && (statSync(exe).mode & 0o111) !== 0, "bin/claude présent et exécutable");

  // 3. Chaîne de résolution du serveur : run-engine.mjs est préféré, avec le dossier pour argument.
  const { defaultEngine } = await import(pathToFileURL(at("packages/web/dist/config.js")).href);
  const engine = defaultEngine(tmp);
  check(engine.path === bundle && engine.args[0] === tmp, "defaultEngine résout run-engine.mjs");

  // 4. Empreinte : celle embarquée dans le moteur correspond au binaire, et un binaire altéré est refusé.
  const embedded = /const expected = true \? "([0-9a-f]{64})" : ""/.exec(
    readFileSync(bundle, "utf8"),
  )?.[1];
  check(embedded !== undefined, "empreinte embarquée dans le moteur (define)");
  const { matchesFingerprint } = await import(
    pathToFileURL(at("packages/vscode/dist/logic/integrity.js")).href
  );
  check(
    await matchesFingerprint(exe, embedded ?? ""),
    "le contrôle d'empreinte accepte bin/claude",
  );
  check(!(await matchesFingerprint(exe, "0".repeat(64))), "une empreinte fausse est refusée");
  const onDisk = readFileSync(join(tmp, "bin", "claude.sha256"), "utf8").trim();
  const actual = createHash("sha256").update(readFileSync(exe)).digest("hex");
  check(
    onDisk === actual && actual === embedded,
    "claude.sha256 = sha256(bin/claude) = empreinte embarquée",
  );

  // 5. Le moteur démarre depuis cette arborescence (processus enfant avec canal IPC, comme le serveur).
  const child = fork(bundle, [tmp], { stdio: ["ignore", "ignore", "pipe", "ipc"] });
  let stderr = "";
  child.stderr.on("data", (d) => {
    stderr += d;
  });
  const exited = await new Promise((resolve) => {
    child.once("exit", (code) => resolve(code));
    setTimeout(() => resolve(null), 1500);
  });
  child.kill();
  check(
    exited === null,
    `le moteur reste actif au démarrage${exited === null ? "" : ` (code ${exited} : ${stderr.trim()})`}`,
  );
} finally {
  if (!prepared) rmSync(tmp, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} vérification(s) en échec.`);
  process.exit(1);
}
console.log("\nArborescence runtime simulée : conforme.");

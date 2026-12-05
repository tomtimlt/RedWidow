import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type EngineEvent, foldActivity, type ModelOption } from "@redwidow/core";
import { describe, expect, it } from "vitest";
import { createChatState, monitorChatView } from "../src/logic/chat.js";
import { buildControls, DEFAULT_PREFS } from "../src/logic/controls.js";
import {
  chatHtml,
  cockpitHtml,
  injectMissionNav,
  killchainHtml,
  programHtml,
  studioHtml,
  toileHtml,
  viewerHtml,
} from "../src/logic/html.js";
import { type MissionTarget, missionTarget } from "../src/logic/mission.js";
import { missionReportPreview } from "../src/logic/mission-report.js";
import { slashRegistry } from "../src/logic/slash.js";
import type { StudioScope } from "../src/logic/studio.js";
import { toileView } from "../src/logic/toile.js";
import { welcomeSuggestions } from "../src/logic/welcome.js";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

describe("chat.js : balises créées", () => {
  it("autorise uniquement l’aperçu image validé et interdit script, lien, iframe et handlers", () => {
    const js = readFileSync(here("../media/chat.js"), "utf8");
    const allowed = [
      "section",
      "h3",
      "div",
      "span",
      "p",
      "strong",
      "em",
      "code",
      "pre",
      "button",
      "details",
      "summary",
      "ul",
      "ol",
      "li",
      "h2",
      "input",
      "label",
      "select",
      "option",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
    ];
    for (const m of js.matchAll(/\bel\(\s*"(\w+)"/g)) expect(allowed).toContain(m[1]);
    expect(js).not.toMatch(/createElement\(\s*["'`](script|a|iframe)["'`]/);
    expect([...js.matchAll(/createElement\(\s*["'`]img["'`]\s*\)/g)]).toHaveLength(1);
    expect(js).toContain("preview.src = `data:${file.mimeType};base64,${file.data}`");
    expect(js).toContain(
      '["image/png", "image/jpeg", "image/gif", "image/webp"].includes(file.type)',
    );
    expect(js).toContain("if (!signature)");
    expect(js).not.toMatch(/\.on[a-z]+\s*=|setAttribute\(\s*["']on/);
  });
});

const COMMON = `--vscode-font-family:"Segoe UI",system-ui,sans-serif;--vscode-font-size:13px;--vscode-editor-font-family:Consolas,"Courier New",monospace`;
/** Thèmes de prévisualisation : valeurs proches de Dark Modern, Light Modern et Contraste élevé. */
const THEMES: Record<string, { cls: string; css: string }> = {
  dark: {
    cls: "vscode-dark",
    css: `:root{${COMMON};--vscode-foreground:#ccc;--vscode-input-background:#313131;--vscode-input-border:#3c3c3c;--vscode-input-foreground:#ccc;--vscode-editorWidget-background:#202020;--vscode-editor-background:#1f1f1f;--vscode-sideBar-background:#181818;--vscode-panel-border:#2b2b2b;--vscode-focusBorder:#0078d4;--vscode-button-background:#0078d4;--vscode-button-foreground:#fff;--vscode-button-hoverBackground:#026ec1;--vscode-button-secondaryBackground:#313131;--vscode-button-secondaryForeground:#ccc;--vscode-button-secondaryHoverBackground:#3c3c3c;--vscode-badge-background:#616161;--vscode-badge-foreground:#f8f8f8;--vscode-textCodeBlock-background:#2b2b2b;--vscode-testing-iconPassed:#73c991;--vscode-errorForeground:#f85149;--vscode-textLink-foreground:#4daafc;--vscode-inputValidation-errorBorder:#be1100;--vscode-list-hoverBackground:#2a2d2e;--vscode-list-activeSelectionBackground:#04395e;--vscode-list-activeSelectionForeground:#fff;--vscode-toolbar-hoverBackground:#5a5d5e50;--vscode-terminal-ansiMagenta:#bc3fbc;--vscode-terminal-ansiCyan:#11a8cd;--vscode-widget-shadow:#0000005c;--vscode-editorWarning-foreground:#cca700}body{background:#181818}`,
  },
  light: {
    cls: "vscode-light",
    css: `:root{${COMMON};--vscode-foreground:#3b3b3b;--vscode-input-background:#fff;--vscode-input-border:#cecece;--vscode-input-foreground:#3b3b3b;--vscode-editorWidget-background:#f8f8f8;--vscode-editor-background:#fff;--vscode-sideBar-background:#f8f8f8;--vscode-panel-border:#e5e5e5;--vscode-focusBorder:#005fb8;--vscode-button-background:#005fb8;--vscode-button-foreground:#fff;--vscode-button-hoverBackground:#0258a8;--vscode-button-secondaryBackground:#e6e6e6;--vscode-button-secondaryForeground:#3b3b3b;--vscode-button-secondaryHoverBackground:#d6d6d6;--vscode-badge-background:#ccc;--vscode-badge-foreground:#3b3b3b;--vscode-textCodeBlock-background:#f0f0f0;--vscode-testing-iconPassed:#388a34;--vscode-errorForeground:#c72e0f;--vscode-textLink-foreground:#005fb8;--vscode-inputValidation-errorBorder:#be1100;--vscode-list-hoverBackground:#f2f2f2;--vscode-list-activeSelectionBackground:#e8e8e8;--vscode-list-activeSelectionForeground:#000;--vscode-toolbar-hoverBackground:#b8b8b850;--vscode-terminal-ansiMagenta:#bc05bc;--vscode-terminal-ansiCyan:#0598bc;--vscode-widget-shadow:#00000029;--vscode-editorWarning-foreground:#bf8803}body{background:#f8f8f8}`,
  },
  hc: {
    cls: "vscode-high-contrast",
    css: `:root{${COMMON};--vscode-foreground:#fff;--vscode-input-background:#000;--vscode-input-border:#6fc3df;--vscode-input-foreground:#fff;--vscode-editorWidget-background:#0c141f;--vscode-editor-background:#000;--vscode-sideBar-background:#000;--vscode-focusBorder:#f38518;--vscode-contrastBorder:#6fc3df;--vscode-contrastActiveBorder:#f38518;--vscode-button-background:#000;--vscode-button-foreground:#fff;--vscode-button-secondaryBackground:#000;--vscode-button-secondaryForeground:#fff;--vscode-badge-background:#000;--vscode-badge-foreground:#fff;--vscode-textCodeBlock-background:#000;--vscode-testing-iconPassed:#73c991;--vscode-errorForeground:#f48771;--vscode-textLink-foreground:#21a6ff;--vscode-inputValidation-errorBorder:#be1100;--vscode-list-hoverBackground:#ffffff1f;--vscode-list-activeSelectionBackground:#000;--vscode-terminal-ansiMagenta:#d670d6;--vscode-terminal-ansiCyan:#29b8db}body{background:#000}`,
  },
};

const STATES = [
  "empty",
  "idle",
  "running",
  "approval",
  "model",
  "config",
  "history",
  "mention",
  "noprovider",
  "vitrine",
  "vitrine-config",
  "vitrine-accueil",
  "vitrine-accueil-config",
  "vitrine-paysage",
  "chat-mode-supervise",
  "chat-mode-menu",
  "chat-mode-bypass",
  "chat-welcome-no-provider",
  "chat-welcome-project",
  "chat-welcome-container",
  "chat-tool-groups",
  "chat-plus-menu",
  "chat-model-picker",
  "chat-settings-pop",
  "chat-slash-open",
  "chat-slash-filtered",
  // Chat secondaire « Nouveau chat » : conversation libre, bandeau et sortie vers le chat du projet.
  "chat-conversation-libre",
  // État final du chat (lot 14) : plus de menu Outils, portes Mission et Cockpit.
  "chat-final",
] as const;
type PreviewState = (typeof STATES)[number];
/** Clic simulé après réception de la vue (ouvre le popover correspondant). */
const CLICK: Partial<Record<PreviewState, string>> = {
  model: "model-chip",
  config: "cfg-btn",
  history: "history-btn",
  mention: "mention-btn",
  "vitrine-config": "cfg-btn",
  "vitrine-accueil-config": "cfg-btn",
  // Pastille MODE : le menu des trois modes (en Bypass, avec « Arrêter le Bypass »).
  "chat-mode-menu": "roe",
  "chat-mode-bypass": "roe",
  // Compositeur : menu « + » (contexte), sélecteur de modèle près d'Envoyer, « Réglages du chat ».
  "chat-plus-menu": "composer-menu-btn",
  "chat-model-picker": "model-chip",
  "chat-settings-pop": "cfg-btn",
};

/** Saisie simulée après réception de la vue (déclenche l'événement `input` de la zone de texte). */
const TYPE: Partial<Record<PreviewState, string>> = {
  "chat-slash-open": "/",
  "chat-slash-filtered": "/pre",
};

/** Message `welcome` de l'hôte : les vraies suggestions (`welcomeSuggestions`) pour l'état donné. */
const welcome = (patch: Partial<Parameters<typeof welcomeSuggestions>[0]>) => ({
  type: "welcome",
  suggestions: welcomeSuggestions({
    hasProvider: true,
    hasProject: true,
    programEmpty: false,
    runningContainers: [],
    hasLastSession: true,
    ...patch,
  }),
});

/** Messages d'hôte ajoutés à la vue : le Bypass actif pour 2 h (échéance calculée dans la page). */
const EXTRA_MESSAGES: Partial<Record<PreviewState, unknown[]>> = {
  "chat-mode-bypass": [{ type: "bypass", on: true, armed: false, expiresAt: "$now+7200000" }],
  // Accueil contextuel : pas de fournisseur ; projet sans fiche ; conteneur en marche.
  "chat-welcome-no-provider": [welcome({ hasProvider: false, hasProject: false })],
  "chat-welcome-project": [welcome({ programEmpty: true })],
  "chat-welcome-container": [welcome({ runningContainers: ["htb1"] })],
  // Commandes « / » : le vrai registre, réduit à ses libellés comme l'envoie l'hôte.
  "chat-slash-open": [{ type: "slashRegistry", commands: slashRegistry() }],
  "chat-slash-filtered": [{ type: "slashRegistry", commands: slashRegistry() }],
};

/** États d'aperçu dont la conversation est vide (écran d'accueil). */
const WELCOME_STATES: readonly PreviewState[] = [
  "empty",
  "noprovider",
  "chat-welcome-no-provider",
  "chat-welcome-project",
  "chat-welcome-container",
];

/** Vitrine (README) : modèles d'exemple génériques, sans identifiant réel. */
const VITRINE_MODELS: ModelOption[] = [
  {
    value: "defaut",
    displayName: "Modèle par défaut",
    description: "Équilibré pour la plupart des tâches",
    supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"],
  },
  { value: "rapide", displayName: "Modèle rapide", description: "Réponses vives, coût réduit" },
  {
    value: "avance",
    displayName: "Modèle avancé",
    description: "Raisonnement approfondi",
    supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"],
  },
];

/** Conversation d'exemple de la vitrine : pentest réaliste, deux outils terminés, une approbation en attente. */
function fillVitrine(s: ReturnType<typeof createChatState>, court = false) {
  const ev = (e: unknown) => s.event(e as never);
  s.user("Scanne 10.10.11.42 et résume les services exposés");
  // Version courte (paysage, 800 px de haut) : sans la phrase d'introduction, pour que la consigne reste visible.
  if (!court)
    ev({
      kind: "agent.text",
      text: "Je commence par relire mes notes sur la cible, puis je lance un scan de versions.",
    });
  ev({
    kind: "tool.requested",
    toolUseId: "v1",
    tool: "Read",
    input: { file_path: "/home/user/engagements/box-42/notes.md" },
  });
  ev({
    kind: "tool.result",
    toolUseId: "v1",
    isError: false,
    output: "# Box 42\nPérimètre : 10.10.11.42 uniquement\nHors périmètre : déni de service",
    truncated: false,
  });
  ev({
    kind: "tool.requested",
    toolUseId: "v2",
    tool: "Bash",
    input: { command: "nmap -sV --top-ports 100 10.10.11.42" },
  });
  ev({
    kind: "tool.result",
    toolUseId: "v2",
    isError: false,
    output:
      "22/tcp  open  ssh    OpenSSH 8.9p1\n80/tcp  open  http   nginx 1.18.0\n443/tcp open  https  nginx 1.18.0",
    truncated: false,
  });
  ev({
    kind: "agent.text",
    text: "Trois services sont exposés sur **10.10.11.42** :\n\n- `22/tcp` : OpenSSH 8.9p1\n- `80/tcp` : nginx 1.18.0\n- `443/tcp` : nginx 1.18.0 (TLS)\n\nJe lance un scan de scripts par défaut sur ces ports :\n\n```bash\nnmap -sC -sV -p 22,80,443 10.10.11.42\n```",
  });
  ev({
    kind: "tool.requested",
    toolUseId: "v3",
    tool: "Bash",
    input: { command: "nmap -sC -sV -p 22,80,443 10.10.11.42" },
  });
}

/** Groupes d'outils qui racontent : lecture + appels réseau, puis un groupe à plus de trois verbes (« +N »). */
function fillToolGroups(s: ReturnType<typeof createChatState>) {
  const ev = (e: unknown) => s.event(e as never);
  const tool = (id: string, name: string, input: Record<string, unknown>) => {
    ev({ kind: "tool.requested", toolUseId: id, tool: name, input });
    ev({ kind: "tool.result", toolUseId: id, isError: false, output: "ok", truncated: false });
  };
  s.user("Vérifie le catalogue du magasin et corrige les prix");
  tool("g1", "Read", { file_path: "/srv/shop/catalogue.json" });
  tool("g2", "Read", { file_path: "/srv/shop/prix.json" });
  tool("g3", "Bash", { command: "curl -X PUT https://shop.local/api/products/1" });
  tool("g4", "Bash", { command: "curl -X PUT https://shop.local/api/products/2" });
  ev({ kind: "agent.text", text: "Catalogue relu, deux prix mis à jour. Je poursuis." });
  tool("g5", "Read", { file_path: "/srv/shop/templates/index.html" });
  tool("g6", "Edit", {
    file_path: "/srv/shop/templates/index.html",
    old_string: "a",
    new_string: "b",
  });
  tool("g7", "Grep", { pattern: "price" });
  tool("g8", "Bash", { command: "npm test" });
  tool("g9", "Bash", { command: "curl https://cdn.shop.local/api/purge" });
}

function buildView(state: PreviewState) {
  const s = createChatState();
  const accueil = state === "vitrine-accueil" || state === "vitrine-accueil-config";
  const vitrine =
    state === "vitrine" || state === "vitrine-config" || state === "vitrine-paysage" || accueil;
  const busy = state === "running" || state === "approval" || (vitrine && !accueil);
  if (!vitrine) s.setSandbox("node:22-slim");
  // Aucun jeton : chat grisé avec invite (écran d'accueil, comme au premier lancement).
  if (state === "noprovider" || state === "chat-welcome-no-provider") s.setNoProvider(true);
  if (accueil) {
    // Écran d'accueil vide de la vitrine : aucune conversation.
  } else if (state === "chat-tool-groups") fillToolGroups(s);
  else if (vitrine) fillVitrine(s, state === "vitrine-paysage");
  else if (!WELCOME_STATES.includes(state)) {
    s.user("Liste les fichiers du dossier src");
    const ev = (e: unknown) => s.event(e as never);
    ev({
      kind: "agent.text",
      text: "Je regarde le dossier **src**.\n\n- un fichier `a.ts`\n- un autre",
    });
    const tool = (id: string, name: string, input: Record<string, unknown>, output: string) => {
      ev({ kind: "tool.requested", toolUseId: id, tool: name, input });
      ev({ kind: "tool.result", toolUseId: id, isError: false, output, truncated: false });
    };
    tool("1", "Glob", { pattern: "src/**/*.ts" }, "src/a.ts\nsrc/b.ts");
    tool("2", "Read", { file_path: "/projet/src/a.ts" }, "export const a = 1;");
    ev({
      kind: "agent.text",
      text: "# Résultat\nVoici le code :\n```ts\nexport const a = 1;\n```\n1. premier\n2. second\n\n| Fichier | Rôle |\n| --- | --- |\n| a.ts | export |\n| b.ts | test |\n\n<img src=x onerror=alert(1)>",
    });
    if (busy) {
      ev({
        kind: "tool.requested",
        toolUseId: "3",
        tool: "Bash",
        input: { command: "pnpm test --filter @redwidow/vscode" },
      });
    }
  }
  s.setControls(
    buildControls({
      prefs: { ...DEFAULT_PREFS, model: vitrine ? "defaut" : "modele-a", effort: "high" },
      ultracode: { maxTurns: 100, maxBudgetUsd: 10 },
      models: vitrine
        ? VITRINE_MODELS
        : [
            {
              value: "modele-a",
              displayName: "Modèle A avec un nom particulièrement long pour tester la troncature",
              description:
                "Description assez longue pour déborder d'une seule ligne dans la liste des modèles.",
              supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"],
            },
            { value: "modele-b", displayName: "Modèle B", description: "Rapide" },
            {
              value: "modele-c",
              displayName: "<img src=x onerror=alert(1)>",
              description: "<b>inerte</b>",
            },
          ],
      status: "ready",
      defaultModel: undefined,
      busy,
    }),
  );
  s.setHistory([
    {
      id: "11111111-1111-4111-8111-111111111111",
      title: "Liste les fichiers du dossier src",
      updatedAt: "2026-10-15T09:30:00.000Z",
      tools: 3,
      provider: "Claude",
      model: "modele-a",
      current: true,
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Corrige le test qui échoue dans le module d'authentification",
      updatedAt: "2026-10-14T16:05:00.000Z",
      tools: 12,
      provider: "Claude",
      model: "modele-b",
      current: false,
    },
  ]);
  s.setBusy(busy);
  return {
    ...s.view(),
    ...(state === "chat-conversation-libre" && { conversationOnly: true, mainChatAvailable: true }),
    approvals:
      vitrine && !accueil
        ? [
            {
              toolUseId: "v3",
              tool: "Bash",
              label: "Commande",
              summary: "nmap -sC -sV -p 22,80,443 10.10.11.42",
              detail: "nmap -sC -sV -p 22,80,443 10.10.11.42",
              reason: "Les commandes shell demandent votre accord (politique par défaut).",
              canRemember: true,
            },
          ]
        : state === "approval"
          ? [
              {
                toolUseId: "3",
                tool: "Bash",
                label: "Commande",
                summary: "pnpm test",
                detail: "pnpm test",
                reason: "Cette commande demande votre accord.",
                canRemember: true,
              },
            ]
          : [],
  };
}

/**
 * Contrôle de débordement, commun à toutes les pages : les animations finies sont menées à leur terme avant la mesure
 * (le tiroir d'historique ouvert part de -100 % et serait signalé à tort) ; sont ignorés les éléments cachés (`hidden`),
 * à clip sr-only, les blocs `pre` et les conteneurs à défilement volontaire (graphe de la chaîne d'attaque).
 */
const MEASURE = `for(const a of document.getAnimations()){try{a.finish();}catch(e){}}const w=document.documentElement.clientWidth;let bad="";
if(document.documentElement.scrollWidth>w)bad="page:"+document.documentElement.scrollWidth;
for(const n of document.body.querySelectorAll("*")){if(n.closest(".sr-only")||n.closest("pre")||n.closest("[hidden]")||n.closest(".kc-viewport")||n.closest(".studio-kc-scroll"))continue;const r=n.getBoundingClientRect();if(r.width>0&&(r.right>w+1||r.left<-1)){bad=n.tagName+"#"+n.id+"."+n.className+" "+Math.round(r.left)+".."+Math.round(r.right);break;}}`;

/**
 * Script de la page de prévisualisation : simule l'hôte VS Code. `trigger` est le type du message que la vue envoie à
 * l'hôte au démarrage ; la réponse `messages` part alors. `trigger` est un type ou une liste de types : le chat, le
 * cockpit, les réglages et la Kill chain envoient `ready` (certains rafraîchissent aussi par `refresh`).
 * La page est chargée dans une iframe de la largeur voulue ; elle poste au parent les violations CSP et le débordement.
 */
const shim = (
  cls: string,
  trigger: string | string[],
  messages: unknown[],
  click: string | undefined,
  lift?: string,
  type?: string,
) => {
  const triggers = Array.isArray(trigger) ? trigger : [trigger];
  const posts = messages
    .map((m) => {
      const json = JSON.stringify(m)
        .replace(/</g, "\\u003c")
        // Échéance relative : "$now+<ms>" devient une date calculée au chargement de la page.
        .replace(/"\$now\+(\d+)"/g, "Date.now()+$1");
      return `window.postMessage(${json},"*");`;
    })
    .join("");
  return `
const csp=[];document.addEventListener("securitypolicyviolation",(e)=>{csp.push(e.violatedDirective+" "+e.blockedURI);});
document.body.classList.add(...${JSON.stringify(cls.split(" "))});
window.acquireVsCodeApi=()=>({postMessage:(m)=>{if(${JSON.stringify(triggers)}.includes(m.type))setTimeout(()=>{${posts}},0);}});
window.addEventListener("load",()=>setTimeout(()=>{${click ? `document.getElementById("${click}").click();` : ""}${type ? `{const i=document.getElementById("input");i.focus();i.value=${JSON.stringify(type)};i.dispatchEvent(new Event("input"));}` : ""}${lift ? `setTimeout(()=>document.getElementById("${lift}").style.setProperty("max-height","none"),100);` : ""}
setTimeout(()=>{${MEASURE}
parent.postMessage({ready:true,csp:csp.join(";"),overflow:bad},"*");},300);},50));`;
};

/** Messages de démarrage des pages cockpit, réglages et Kill chain : `ready` (envoyé au chargement) et `refresh`. */
const PAGE_TRIGGERS = ["ready", "refresh"];

const CHAT_CONTAINERS = {
  type: "containers",
  items: [
    { name: "htb1", state: "running" },
    { name: "lab", state: "stopped" },
  ],
};

/** Données de l'hôte pour le cockpit et les réglages (conteneurs Exegol, constats, sources). */
const DOCKER_VIEW = {
  docker: "present",
  daemon: "reachable",
  exegol: "present",
  containers: [
    {
      name: "exegol-htb1",
      short: "htb1",
      state: "running",
      image: "exegol:full",
      family: "exegol",
      linked: true,
      canLink: false,
      workspace: "/p",
    },
    {
      name: "exegol-lab",
      short: "lab",
      state: "stopped",
      image: "exegol:light",
      family: "exegol",
      linked: false,
      canLink: true,
    },
    {
      name: "exegol-web",
      short: "web",
      state: "running",
      image: "exegol:web",
      family: "exegol",
      linked: false,
      canLink: false,
      linkTitle: "Déjà utilisé",
      workspace: "/q",
    },
  ],
};
const COCKPIT_VIEW = {
  type: "view",
  ...DOCKER_VIEW,
  linked: "running",
  linkedBanner: {
    state: "running",
    name: "exegol-htb1",
    short: "htb1",
    image: "ghcr.io/nwodtuhs/exegol:full",
    workspace: "/home/user/projets/htb/box-1/engagement",
  },
};
const STUDIO_PAGES_PREVIEW = ["atlas", "appearance"] as const;
const studioView = (page: string) => ({
  type: "view",
  page,
  projectChoices: {
    activeId: "11111111-1111-4111-8111-111111111111",
    projects: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Laboratoire",
        workspace: "C:\\Missions\\Laboratoire",
      },
    ],
  },
  projectSummary: {
    projectId: "11111111-1111-4111-8111-111111111111",
    projectName: "Laboratoire",
    text: "État de la session : vérification de l'environnement terminée. Prochaine étape : examiner les résultats avec l'utilisateur.",
  },
  findings: [
    {
      id: "a",
      kind: "host",
      state: "confirmed",
      label: "10.10.11.5",
      tactic: "TA0043",
      technique: "T1595",
    },
    {
      id: "b",
      kind: "credential",
      state: "hypothesis",
      label: "admin",
      from: ["a"],
      tactic: "TA0006",
      technique: "T1110",
    },
    { id: "c", kind: "loot", state: "failed", label: "flag.txt", from: ["b"] },
  ],
  ...DOCKER_VIEW,
  linkedBanner: { name: "exegol-htb1", workspace: "/home/user/projets/htb" },
  sources: [{ name: "owasp-top10", droits: "CC-BY" }],
});

/**
 * États de la Toile : suite d'événements moteur fictifs (faux magasin) passée à la vraie chaîne
 * `foldActivity` puis `toileView`, comme le fait l'hôte.
 */
function shopEvents(fin: boolean): EngineEvent[] {
  let seq = 0;
  const ev = (e: Record<string, unknown>) => {
    seq += 1;
    return {
      id: `e${seq}`,
      seq,
      ts: "t",
      runId: "r",
      parentId: null,
      ...e,
    } as unknown as EngineEvent;
  };
  const out: EngineEvent[] = [];
  const asked = (id: string, tool: string, input: Record<string, unknown>, agentId?: string) =>
    out.push(
      ev({ kind: "tool.requested", toolUseId: id, tool, input, ...(agentId && { agentId }) }),
    );
  const done = (id: string, isError = false) =>
    out.push(
      ev({ kind: "tool.result", toolUseId: id, isError, output: "", truncated: false, bytes: 0 }),
    );
  const put = (n: number) => ({ command: `curl -X PUT https://shop.local/api/products/${n}` });
  asked("t1", "Read", { file_path: "/srv/shop/catalogue.json" });
  done("t1");
  asked("t2", "Grep", { pattern: "price" });
  done("t2");
  asked("t0", "Bash", { command: "curl https://shop.local/api/products" });
  done("t0");
  asked("t3", "Bash", put(1));
  done("t3");
  asked("t4", "Bash", put(2));
  done("t4");
  asked("t5", "Bash", put(3));
  done("t5");
  // Refus de la gate : la décision `deny` règle l'action, aucun résultat ne suit.
  asked("t6", "Bash", { command: "rm -rf /var/www" });
  out.push(
    ev({
      kind: "approval.decided",
      toolUseId: "t6",
      decision: "deny",
      source: "policy",
      reason: { code: "policy.rule" },
    }),
  );
  asked("a1", "Read", { file_path: "/srv/shop/templates/index.html" }, "agent-1");
  done("a1");
  asked("a2", "Read", { file_path: "/srv/shop/templates/cart.html" }, "agent-1");
  asked("t7", "Bash", put(4));
  if (fin) {
    done("a2");
    done("t7");
    asked("t8", "Bash", { command: "curl -X POST https://cdn.shop.local/api/purge" });
    done("t8", true);
  }
  return out;
}
/** Scénario Kali / Exegol : les outils MCP visent des hôtes (ADR 0055). */
function kaliEvents(): EngineEvent[] {
  let seq = 0;
  const out: EngineEvent[] = [];
  const asked = (id: string, tool: string, input: Record<string, unknown>) => {
    seq += 1;
    out.push({
      id: `k${seq}`,
      seq,
      ts: "t",
      runId: "r",
      parentId: null,
      kind: "tool.requested",
      toolUseId: id,
      tool,
      input,
    } as unknown as EngineEvent);
  };
  const done = (id: string, isError = false) => {
    seq += 1;
    out.push({
      id: `k${seq}`,
      seq,
      ts: "t",
      runId: "r",
      parentId: null,
      kind: "tool.result",
      toolUseId: id,
      isError,
      output: "",
      truncated: false,
      bytes: 0,
    } as unknown as EngineEvent);
  };
  asked("k1", "mcp__desk__mission_context", {});
  done("k1");
  asked("k2", "mcp__kali__nmap_scan", { target: "10.10.11.5 shop.example.com", ports: "80,443" });
  done("k2");
  asked("k3", "mcp__kali__gobuster_scan", { url: "https://shop.example.com/admin" });
  done("k3");
  asked("k4", "mcp__kali__sqlmap_scan", { url: "https://shop.example.com/api/items?id=1" });
  done("k4", true);
  asked("k5", "mcp__exegol__exec", { container: "htb", argv: ["nxc", "smb", "10.10.11.5"] });
  done("k5");
  asked("k6", "mcp__kali__execute_command", {
    command: "curl -s https://api.example.com/v1/users",
  });
  return out;
}
const toileMessage = (events: EngineEvent[]) => ({
  type: "view",
  page: "toile",
  chatNumber: 1,
  view: toileView(foldActivity(events, "linux")),
});
const TOILE_STATES: Record<string, { reduce: boolean; events: () => EngineEvent[] }> = {
  "toile-vide": { reduce: false, events: () => [] },
  "toile-magasin-en-cours": { reduce: false, events: () => shopEvents(false) },
  "toile-magasin-fin": { reduce: false, events: () => shopEvents(true) },
  "toile-mouvement-reduit": { reduce: true, events: () => shopEvents(false) },
};

describe("états d'aperçu de la Toile", () => {
  it("le faux magasin couvre tous les statuts, un refus et un sous-agent", () => {
    const run = toileMessage(shopEvents(false)).view;
    expect(run.counts).toMatchObject({ pending: 2, denied: 1, error: 0 });
    expect(run.entities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "agent:agent-1", col: 1, status: "pending" }),
        expect.objectContaining({ id: "host:shop.local", col: 2 }),
        expect.objectContaining({
          kind: "detail",
          value: "PUT /api/products/4",
          status: "pending",
        }),
        expect.objectContaining({ kind: "detail", value: "GET /api/products", status: "ok" }),
      ]),
    );
    expect(run.links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: "root", status: "denied", verb: "execute" }),
        expect.objectContaining({ from: "agent:agent-1", verb: "read" }),
      ]),
    );
    const fin = toileMessage(shopEvents(true)).view;
    expect(fin.counts).toMatchObject({ pending: 0, denied: 1, error: 1 });
    expect(toileMessage([]).view.counts.total).toBe(0);
  });
});

/** Fiche programme validée, avec citations vérifiées (aperçu de la Mission › Vue d'ensemble). */
const PROGRAM_VIEW = {
  state: "approved",
  digest: "9f2c41d07ab3",
  approvedAt: "2026-12-01 10:12",
  inScope: {
    values: ["*.laboratoire.test", "10.10.11.0/24"],
    citation: {
      quote: "Tous les sous-domaines de laboratoire.test sont dans le périmètre.",
      url: "https://programme.example/laboratoire",
      retrievedAt: "2026-12-01",
      verified: true,
    },
  },
  outOfScope: {
    values: ["paiement.laboratoire.test"],
    citation: {
      quote: "Le service de paiement est exclu.",
      url: "https://programme.example/laboratoire",
      retrievedAt: "2026-12-01",
      verified: true,
    },
  },
  userAgentSuffix: { value: "RW-Lab", citation: null },
  pace: { value: { preset: "normal" }, citation: null },
  haltedHosts: [],
  canValidate: false,
  canSuspend: true,
};

/** Journal d'audit minimal (aperçu de Mission › Preuves et audit) : un contrôle de l'agent, à qualifier. */
const AUDIT_VIEW = {
  enabled: true,
  records: [],
  tests: [
    {
      id: "t1",
      objective: "Vérifier l'accès au portail",
      target: "portail.laboratoire.test",
      method: "curl -I https://portail.laboratoire.test",
      observed: "HTTP 200",
      testContext: "",
      execution: "returned",
      conclusion: "unreviewed",
      author: "agent",
      reviewed: false,
      evidenceIds: [],
      ts: "2026-12-01T10:00:00.000Z",
      startedAt: "2026-12-01T10:00:00.000Z",
    },
  ],
  coverage: {
    cells: [],
    total: 0,
    counts: { untested: 0, negative: 0, blocked: 0, prerequisite: 0, confirmed: 0 },
    coveredPercent: 0,
  },
  bytes: 20480,
  health: { incomplete: false, failedEntries: 0 },
  viewLimited: false,
};

const KILLCHAIN_VIEW = {
  type: "view",
  page: "killchain",
  projectId: "11111111-1111-4111-8111-111111111111",
  findings: [
    {
      id: "network",
      kind: "host",
      state: "confirmed",
      label: "Réseau du laboratoire",
      tactic: "TA0043",
      technique: "T1595",
    },
    {
      id: "portal",
      kind: "site",
      state: "confirmed",
      label: "Portail du laboratoire",
      from: ["network"],
      tactic: "TA0043",
      technique: "T1595.002",
    },
    {
      id: "directory",
      kind: "site",
      state: "hypothesis",
      label: "Annuaire de test",
      from: ["network"],
      tactic: "TA0007",
    },
    {
      id: "access",
      kind: "step",
      state: "confirmed",
      label: "Accès initial confirmé",
      from: ["portal"],
      tactic: "TA0001",
    },
    {
      id: "credential",
      kind: "credential",
      state: "confirmed",
      label: "Identifiant de démonstration",
      from: ["access"],
      tactic: "TA0006",
    },
    {
      id: "attempt",
      kind: "step",
      state: "failed",
      label: "Tentative de test refusée",
      from: ["directory"],
      tactic: "TA0006",
    },
    {
      id: "session",
      kind: "step",
      state: "hypothesis",
      label: "Session du compte de test",
      from: ["credential", "directory"],
      tactic: "TA0008",
    },
    {
      id: "proof",
      kind: "loot",
      state: "confirmed",
      label: "Preuve conservée",
      from: ["session"],
      tactic: "TA0009",
    },
  ],
};

type HostPageKind = "cockpit" | "killchain" | "studio" | "program" | "toile" | "report" | "monitor";

type HostPageOptions = {
  nonce: string;
  cspSource: string;
  scriptUri: string;
  styleUri: string;
  scope?: StudioScope;
};
const HOST_PAGES: Record<
  HostPageKind,
  { script: string; style: string; make: (options: HostPageOptions) => string }
> = {
  cockpit: { script: "cockpit.js", style: "cockpit.css", make: cockpitHtml },
  killchain: { script: "studio.js", style: "killchain.css", make: killchainHtml },
  studio: { script: "studio.js", style: "studio.css", make: studioHtml },
  program: { script: "program.js", style: "program.css", make: programHtml },
  toile: { script: "toile.js", style: "toile.css", make: toileHtml },
  report: {
    script: "viewer.js",
    style: "viewer.css",
    make: (options) => viewerHtml({ ...options, kind: "report", uiUri: "../media/ui.js" }),
  },
  // Liste de la Toile : la vue Monitor, filtrée par `monitorChatView` comme dans l'hôte.
  monitor: {
    script: "viewer.js",
    style: "viewer.css",
    make: (options) => viewerHtml({ ...options, kind: "monitor", uiUri: "../media/ui.js" }),
  },
};

/**
 * Aide de génération réutilisable : écrit `<name>-{dark,light,…}.html` pour une page hôte (cockpit, Kill chain,
 * réglages, Mission) avec la vraie CSP ; `view` est le message `view` rejoué sur `ready` / `refresh`. Avec `mission`,
 * la page reçoit la barre d'onglets de la Mission par le vrai `injectMissionNav`, comme dans le panneau.
 */
const writeHostPage = (
  dir: string,
  cspSource: string,
  name: string,
  kind: HostPageKind,
  view: unknown,
  mission?: MissionTarget,
  scope?: StudioScope,
) => {
  const { script, style, make } = HOST_PAGES[kind];
  for (const [theme, t] of Object.entries(THEMES)) {
    let html = make({
      nonce: "preview",
      cspSource,
      scriptUri: `../media/${script}`,
      styleUri: `../media/css/${style}`,
      ...(scope && { scope }),
    })
      .replace(
        '<link rel="stylesheet" href="../media/css/base.css">',
        `<link rel="stylesheet" href="theme-${theme}.css">\n<link rel="stylesheet" href="../media/css/base.css">`,
      )
      .replace(
        `<script nonce="preview" src="../media/${script}"></script>`,
        `<script nonce="preview">${shim(t.cls, PAGE_TRIGGERS, Array.isArray(view) ? view : [view], undefined)}</script>\n<script nonce="preview" src="../media/${script}"></script>`,
      );
    if (mission)
      html = injectMissionNav(html, { target: mission, navScriptUri: "../media/mission-nav.js" });
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain(`../media/${script}`);
    expect(html).toContain("window.acquireVsCodeApi");
    expect(html.includes('id="mission-nav"')).toBe(mission !== undefined);
    writeFileSync(`${dir}/${name}-${theme}.html`, html);
  }
};

describe("shim d'aperçu : rejeu de la vue", () => {
  /** Exécute le shim avec un faux `window`/`document` et renvoie les messages rejoués après un message de la vue. */
  const rejoue = async (trigger: string | string[], envoye: string) => {
    const posted: unknown[] = [];
    const win: Record<string, unknown> = {
      postMessage: (m: unknown) => posted.push(m),
      addEventListener: () => {},
    };
    const doc = { body: { classList: { add: () => {} } }, addEventListener: () => {} };
    new Function("window", "document", shim("vscode-dark", trigger, [{ type: "view" }], undefined))(
      win,
      doc,
    );
    const api = (win.acquireVsCodeApi as () => { postMessage: (m: unknown) => void })();
    api.postMessage({ type: envoye });
    await new Promise((r) => setTimeout(r, 5));
    return posted;
  };

  it("rejoue la vue sur `ready` et sur `refresh` pour studio, cockpit et Kill chain", async () => {
    expect(await rejoue(PAGE_TRIGGERS, "ready")).toEqual([{ type: "view" }]);
    expect(await rejoue(PAGE_TRIGGERS, "refresh")).toEqual([{ type: "view" }]);
  });

  it("ignore un autre type de message", async () => {
    expect(await rejoue(PAGE_TRIGGERS, "autre")).toEqual([]);
    expect(await rejoue("ready", "refresh")).toEqual([]);
  });
});

/** Génère des pages statiques ouvrables dans un navigateur (ignorées par git), avec la VRAIE CSP. */
describe("pages de prévisualisation", () => {
  it("sont générées avec le vrai HTML, CSS et JS de la webview (CSP incluse)", () => {
    const dir = here("../preview");
    mkdirSync(dir, { recursive: true });
    for (const [name, t] of Object.entries(THEMES))
      writeFileSync(`${dir}/theme-${name}.css`, t.css);
    const cspSource = "file:";
    for (const state of STATES) {
      const view = buildView(state);
      for (const [theme, t] of Object.entries(THEMES)) {
        const html = chatHtml({
          nonce: "preview",
          cspSource,
          i18nUri: "../media/i18n.js",
          scriptUri: "../media/chat.js",
          uiUri: "../media/ui.js",
          styleUri: "../media/css/chat.css",
        })
          .replace(
            '<link rel="stylesheet" href="../media/css/base.css">',
            `<link rel="stylesheet" href="theme-${theme}.css">\n<link rel="stylesheet" href="../media/css/base.css">`,
          )
          .replace(
            '<script nonce="preview" src="../media/ui.js"></script>',
            `<script nonce="preview">${shim(t.cls, "ready", [{ type: "view", view }, CHAT_CONTAINERS, ...(EXTRA_MESSAGES[state] ?? [])], CLICK[state], state === "vitrine-accueil-config" ? "cfg-pop" : undefined, TYPE[state])}</script>\n<script nonce="preview" src="../media/ui.js"></script>`,
          );
        expect(html).toContain("Content-Security-Policy");
        expect(html).toContain(`vscode-${theme === "hc" ? "high-contrast" : theme}`);
        writeFileSync(`${dir}/${state}-${theme}.html`, html);
      }
    }
    // Cockpit et réglages : mêmes pages que celles de l'extension (CSP réelle), script d'hôte simulé en plus.
    const pages: { name: string; kind: HostPageKind; view: unknown; scope?: StudioScope }[] = [
      { name: "cockpit", kind: "cockpit", view: COCKPIT_VIEW },
      {
        name: "killchain",
        kind: "killchain",
        view: KILLCHAIN_VIEW,
      },
      // Même page que le Cockpit, sous le nom de l'état du lot 11 (les Conteneurs y sont).
      { name: "cockpit-containers", kind: "cockpit", view: COCKPIT_VIEW },
      // Section Environnement (lot 13) : l'hôte envoie des codes ; la page tient le journal des observations.
      {
        name: "cockpit-environment",
        kind: "cockpit",
        view: [
          { ...COCKPIT_VIEW, environment: "docker-unavailable" },
          { type: "view", loading: true },
          { ...COCKPIT_VIEW, environment: "stopped" },
          { type: "view", loading: true },
          { ...COCKPIT_VIEW, environment: "ready" },
          { type: "focusSection", section: "environment" },
        ],
      },
      // Même page que le Cockpit : conteneurs en marche et terminaux, environnement prêt.
      {
        name: "cockpit-processes",
        kind: "cockpit",
        view: { ...COCKPIT_VIEW, environment: "ready" },
      },
      ...STUDIO_PAGES_PREVIEW.map((p) => ({
        name: `studio-${p}`,
        kind: "studio" as const,
        view: studioView(p),
        scope: "settings" as const,
      })),
      // Réglages (lot 14) : l'Apparence, langue comprise, sous le nom de l'état final.
      {
        name: "settings-appearance",
        kind: "studio",
        view: studioView("appearance"),
        scope: "settings",
      },
      {
        name: "settings-providers",
        kind: "studio",
        view: studioView("providers"),
        scope: "settings",
      },
      // Projet : page de la Mission (sans menu latéral).
      { name: "studio-project", kind: "studio", view: studioView("project"), scope: "mission" },
      // Aucun projet : l'action principale devient « Créer un projet ».
      {
        name: "studio-project-empty",
        kind: "studio",
        view: {
          ...studioView("project"),
          projectChoices: { activeId: null, projects: [] },
          projectSummary: undefined,
        },
        scope: "mission",
      },
    ];
    for (const p of pages)
      writeHostPage(dir, cspSource, p.name, p.kind, p.view, undefined, p.scope);
    // Mission : les mêmes pages que celles du panneau, avec la barre d'onglets injectée par l'hôte.
    const reportDraft = missionReportPreview(
      { id: "11111111-1111-4111-8111-111111111111", name: "Laboratoire" },
      KILLCHAIN_VIEW.findings as unknown as Parameters<typeof missionReportPreview>[1],
    );
    const missionPages: {
      name: string;
      kind: HostPageKind;
      view: unknown;
      scope?: StudioScope;
      target: MissionTarget;
    }[] = [
      {
        name: "mission-overview-program",
        kind: "program",
        view: { type: "view", view: PROGRAM_VIEW },
        target: missionTarget("overview", "program"),
      },
      {
        name: "mission-overview-project",
        kind: "studio",
        view: studioView("project"),
        scope: "mission",
        target: missionTarget("overview", "project"),
      },
      {
        name: "mission-overview-accounts",
        kind: "studio",
        view: {
          ...studioView("accounts"),
          testAccounts: [
            { label: "ADMIN", host: "portail.laboratoire.test" },
            { label: "CLIENT", host: "portail.laboratoire.test" },
          ],
        },
        scope: "mission",
        target: missionTarget("overview", "accounts"),
      },
      {
        name: "mission-evidence",
        kind: "studio",
        view: { ...studioView("audit"), audit: AUDIT_VIEW },
        scope: "mission",
        target: missionTarget("evidence"),
      },
      {
        name: "mission-killchain",
        kind: "killchain",
        view: KILLCHAIN_VIEW,
        target: missionTarget("killchain"),
      },
      {
        name: "mission-toile",
        kind: "toile",
        view: toileMessage(shopEvents(false)),
        target: missionTarget("toile", "graph"),
      },
      // Toile : commutateur Graphe | Liste (lot 12), même barre à deux niveaux.
      {
        name: "mission-toile-kali",
        kind: "toile",
        view: toileMessage(kaliEvents()),
        target: missionTarget("toile", "graph"),
      },
      {
        name: "mission-toile-graph",
        kind: "toile",
        view: toileMessage(shopEvents(false)),
        target: missionTarget("toile", "graph"),
      },
      {
        name: "mission-toile-list",
        kind: "monitor",
        view: {
          type: "view",
          chatId: "sidebar",
          view: monitorChatView(buildView("running") as never),
        },
        target: missionTarget("toile", "list"),
      },
      {
        name: "mission-report",
        kind: "report",
        view: {
          type: "view",
          view: {
            items: [reportDraft],
            approvals: [],
            busy: false,
            sandbox: null,
            sandboxNetwork: null,
            controls: null,
            history: [],
            readonly: null,
            noProvider: false,
          },
        },
        target: missionTarget("report"),
      },
    ];
    for (const p of missionPages)
      writeHostPage(dir, cspSource, p.name, p.kind, p.view, p.target, p.scope);
    // Toile : même vue que l'hôte (`foldActivity` puis `toileView`), injectée par un message `view` simulé.
    for (const [name, spec] of Object.entries(TOILE_STATES)) {
      const message = toileMessage(spec.events());
      for (const theme of ["dark", "light"] as const) {
        const t = THEMES[theme];
        if (!t) continue;
        const html = toileHtml({
          nonce: "preview",
          cspSource,
          scriptUri: "../media/toile.js",
          styleUri: "../media/css/toile.css",
        })
          .replace(
            '<link rel="stylesheet" href="../media/css/base.css">',
            `<link rel="stylesheet" href="theme-${theme}.css">\n<link rel="stylesheet" href="../media/css/base.css">`,
          )
          .replace(
            '<script nonce="preview" src="../media/toile.js"></script>',
            `<script nonce="preview">${shim(spec.reduce ? `${t.cls} reduce-motion` : t.cls, "ready", [message], undefined)}</script>\n<script nonce="preview" src="../media/toile.js"></script>`,
          );
        expect(html).toContain("Content-Security-Policy");
        expect(html).not.toMatch(/\sstyle=/);
        writeFileSync(`${dir}/${name}-${theme}.html`, html);
      }
    }
  });
});

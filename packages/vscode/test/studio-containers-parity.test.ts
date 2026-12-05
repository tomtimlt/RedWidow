import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseCockpitMessage } from "../src/logic/cockpit.js";
import { isStudioPage, STUDIO_PAGES } from "../src/logic/studio.js";

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const cockpitJs = read("../media/cockpit.js");
const studioJs = read("../media/studio.js");

/**
 * Parité avant retrait de la page Réglages « Conteneurs » (refonte ergonomique, lot 11).
 *
 * Inventaire de l'ancienne page, relevé dans `media/studio.js` avant son retrait : un seul geste (le
 * bouton « Gérer les conteneurs », message `openCockpit`) et trois informations en lecture seule
 * (tuiles Docker, Démon, Exegol ; liste des conteneurs avec leur état). Chaque élément doit exister
 * dans le Cockpit, sinon il y est ajouté avant le retrait.
 */
const FORMER_STUDIO_ACTIONS = ["openCockpit"] as const;
const FORMER_STUDIO_DISPLAYS = [
  { what: "tuile Docker", cockpit: ['"Docker"', 'view.docker === "present"'] },
  { what: "tuile Démon", cockpit: ['t("Démon")', 't("joignable")', 't("injoignable")'] },
  { what: "tuile Exegol", cockpit: ["Exegol", "view.exegol"] },
  { what: "liste des conteneurs", cockpit: ["view.containers"] },
  { what: "état en cours / arrêté", cockpit: ['t("en cours")', 't("arrêté")'] },
] as const;

/** Action de l'ancienne page → ce qui la couvre dans le Cockpit. */
const COVERED_BY_COCKPIT: Record<(typeof FORMER_STUDIO_ACTIONS)[number], string> = {
  // « Gérer les conteneurs » ouvrait le Cockpit : la page est désormais le Cockpit lui-même.
  openCockpit: "le Cockpit est la destination",
};

describe("parité Conteneurs (Réglages) ⊆ Cockpit", () => {
  it("chaque geste de l'ancienne page est couvert par le Cockpit", () => {
    for (const action of FORMER_STUDIO_ACTIONS) expect(COVERED_BY_COCKPIT[action]).toBeTruthy();
    // Les gestes de conteneur du Cockpit sont bien présents (démarrer, arrêter, lier, supprimer, terminal).
    for (const type of ["start", "stop", "link", "remove", "terminal", "refresh"])
      expect(cockpitJs, type).toContain(`type: "${type}"`);
    expect(parseCockpitMessage({ type: "start", name: "exegol-htb1" })).not.toBeNull();
  });

  it("chaque information de l'ancienne page est affichée par le Cockpit", () => {
    for (const { what, cockpit } of FORMER_STUDIO_DISPLAYS)
      for (const needle of cockpit) expect(cockpitJs, `${what} : ${needle}`).toContain(needle);
  });

  it("la page Conteneurs a disparu des Réglages : plus de page, plus de bouton, plus de liste", () => {
    expect((STUDIO_PAGES as readonly string[]).includes("containers")).toBe(false);
    expect(isStudioPage("containers")).toBe(false);
    expect(studioJs).not.toContain('page === "containers"');
    expect(studioJs).not.toContain('"Gérer les econtainers"');
    expect(studioJs).not.toContain('["containers", "Conteneurs"');
    // Le Système garde ses tuiles Docker, Démon et Exegol.
    expect(studioJs).toContain('if (page === "system") {');
  });
});

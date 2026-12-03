import { describe, expect, it } from "vitest";
import type { CockpitContainerView } from "../src/logic/cockpit.js";
import { projectEnvironmentStatus } from "../src/logic/project-environment.js";

const project = { containers: ["projet"] };
const row = (name: string, state: CockpitContainerView["state"], compatible: boolean) => ({
  name,
  short: name,
  image: "",
  family: "kali" as const,
  state,
  linked: name === "projet",
  primary: false,
  canLink: false,
  projects: [],
  compatible,
});
const inspect = (...containers: CockpitContainerView[]) => ({
  docker: "present" as const,
  daemon: "reachable" as const,
  containers,
});

describe("état de l’environnement du projet", () => {
  it("distingue un dossier libre d’un projet sans association", () => {
    expect(projectEnvironmentStatus(null)).toBe("unregistered");
    expect(projectEnvironmentStatus({ containers: [] })).toBe("unlinked");
  });

  it("distingue l’échec Docker d’un conteneur associé introuvable", () => {
    expect(projectEnvironmentStatus(project, { ...inspect(), daemon: "unreachable" })).toBe(
      "docker-unavailable",
    );
    expect(projectEnvironmentStatus(project, inspect(row("autre", "running", true)))).toBe(
      "missing",
    );
    expect(projectEnvironmentStatus(project)).toBe("unknown");
  });

  it("affiche prêt uniquement pour un conteneur associé, compatible et démarré", () => {
    expect(projectEnvironmentStatus(project, inspect(row("projet", "running", false)))).toBe(
      "incompatible",
    );
    expect(projectEnvironmentStatus(project, inspect(row("projet", "stopped", true)))).toBe(
      "stopped",
    );
    expect(projectEnvironmentStatus(project, inspect(row("projet", "running", true)))).toBe(
      "ready",
    );
    expect(
      projectEnvironmentStatus(
        { containers: ["projet", "second"] },
        inspect(row("projet", "running", true), row("second", "running", false)),
      ),
    ).toBe("incompatible");
  });
});

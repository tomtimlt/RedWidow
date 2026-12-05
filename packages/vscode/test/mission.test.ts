import { describe, expect, it } from "vitest";
import {
  isMissionTab,
  MISSION_SUBS,
  MISSION_TABS,
  missionSubs,
  missionTarget,
  missionTargetForStudioPage,
  normalizeMissionTarget,
  parseMissionNav,
  sameMissionTarget,
  studioPageForMissionTarget,
} from "../src/logic/mission.js";

describe("cibles de la Mission", () => {
  it("la liste des onglets est fermée et chaque onglet a une entrée de sous-onglets", () => {
    expect([...MISSION_TABS]).toEqual(["overview", "killchain", "toile", "evidence", "report"]);
    for (const tab of MISSION_TABS) expect(MISSION_SUBS[tab]).toBeDefined();
    expect(isMissionTab("toile")).toBe(true);
    expect(isMissionTab("monitor")).toBe(false);
    expect(isMissionTab(undefined)).toBe(false);
  });

  it("remplit le sous-onglet par défaut", () => {
    expect(missionTarget("overview")).toEqual({ tab: "overview", sub: "project" });
    expect(missionTarget("toile")).toEqual({ tab: "toile", sub: "graph" });
    expect(missionTarget("killchain")).toEqual({ tab: "killchain" });
    expect(missionTarget("overview", "engagement")).toEqual({ tab: "overview", sub: "engagement" });
  });

  it("refuse un onglet ou un sous-onglet inconnu, ou qui n'est pas celui de l'onglet", () => {
    expect(normalizeMissionTarget("monitor")).toBeNull();
    expect(normalizeMissionTarget(3)).toBeNull();
    expect(normalizeMissionTarget("overview", "graph")).toBeNull();
    expect(normalizeMissionTarget("killchain", "program")).toBeNull();
    expect(normalizeMissionTarget("overview", 1)).toBeNull();
    expect(normalizeMissionTarget("overview", "accounts")).toEqual({
      tab: "overview",
      sub: "accounts",
    });
    expect(missionSubs("report")).toEqual([]);
  });

  it("parseMissionNav : forme exacte, identifiants de la liste fermée", () => {
    expect(parseMissionNav({ type: "missionNav", tab: "killchain" })).toEqual({ tab: "killchain" });
    expect(parseMissionNav({ type: "missionNav", tab: "overview", sub: "engagement" })).toEqual({
      tab: "overview",
      sub: "engagement",
    });
    expect(parseMissionNav({ type: "missionNav", tab: "overview" })).toEqual({
      tab: "overview",
      sub: "project",
    });
    // Ignorés : onglet inconnu, sous-onglet étranger, champ en plus, mauvais type, forme invalide.
    expect(parseMissionNav({ type: "missionNav", tab: "monitor" })).toBeNull();
    expect(parseMissionNav({ type: "missionNav", tab: "overview", sub: "x" })).toBeNull();
    expect(parseMissionNav({ type: "missionNav", tab: "report", path: "/etc" })).toBeNull();
    expect(parseMissionNav({ type: "missionNav", tab: "report", html: "<b>" })).toBeNull();
    expect(parseMissionNav({ type: "refresh", tab: "report" })).toBeNull();
    expect(parseMissionNav({ type: "missionNav" })).toBeNull();
    expect(parseMissionNav(null)).toBeNull();
    expect(parseMissionNav("missionNav")).toBeNull();
    expect(parseMissionNav([{ type: "missionNav", tab: "report" }])).toBeNull();
  });

  it("la Toile a deux sous-onglets : Graphe (défaut) et Liste (ex-Monitor)", () => {
    expect([...missionSubs("toile")]).toEqual(["graph", "list"]);
    expect(normalizeMissionTarget("toile", "list")).toEqual({ tab: "toile", sub: "list" });
    expect(parseMissionNav({ type: "missionNav", tab: "toile", sub: "list" })).toEqual({
      tab: "toile",
      sub: "list",
    });
    expect(sameMissionTarget(missionTarget("toile", "list"), missionTarget("toile"))).toBe(false);
    // `monitor` n'est pas un onglet : seule la Liste de la Toile le remplace.
    expect(normalizeMissionTarget("monitor")).toBeNull();
  });

  it("sameMissionTarget compare onglet et sous-onglet", () => {
    expect(sameMissionTarget(missionTarget("toile"), missionTarget("toile", "graph"))).toBe(true);
    expect(sameMissionTarget(missionTarget("overview"), missionTarget("overview", "program"))).toBe(
      false,
    );
  });

  it("Projet, Comptes de test et Preuves et audit se montent depuis les Réglages, et inversement", () => {
    expect(studioPageForMissionTarget(missionTarget("overview", "project"))).toBe("project");
    expect(studioPageForMissionTarget(missionTarget("overview", "accounts"))).toBe("accounts");
    expect(studioPageForMissionTarget(missionTarget("evidence"))).toBe("audit");
    for (const target of [
      missionTarget("overview", "program"),
      missionTarget("overview", "engagement"),
      missionTarget("killchain"),
      missionTarget("toile"),
      missionTarget("report"),
    ])
      expect(studioPageForMissionTarget(target)).toBeUndefined();
    expect(missionTargetForStudioPage("project")).toEqual({ tab: "overview", sub: "project" });
    expect(missionTargetForStudioPage("accounts")).toEqual({ tab: "overview", sub: "accounts" });
    expect(missionTargetForStudioPage("audit")).toEqual({ tab: "evidence" });
    for (const page of ["integrations", "providers", "atlas", "system", "appearance"] as const)
      expect(missionTargetForStudioPage(page)).toBeUndefined();
  });
});

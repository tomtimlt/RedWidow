import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Les fonctions pures de zoom et de déplacement vivent dans `media/toile.js` (pas de module côté page) :
// on en extrait le bloc balisé et on l'évalue seul, sans DOM.
const source = readFileSync(new URL("../media/toile.js", import.meta.url), "utf8");
const block = source.slice(source.indexOf("// <vue-pure>"), source.indexOf("// </vue-pure>"));

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}
const api = runInNewContext(
  `${block}\n({ ZOOM_MIN, ZOOM_MAX, clampView, zoomAt, panBy, zoomLevel });`,
) as {
  ZOOM_MIN: number;
  ZOOM_MAX: number;
  clampView: (v: View, fit: View) => View;
  zoomAt: (v: View, f: number, cx: number, cy: number, fit: View) => View;
  panBy: (v: View, dx: number, dy: number, fit: View) => View;
  zoomLevel: (v: View, fit: View) => number;
};
const fit: View = { x: -400, y: -200, w: 1000, h: 400 };

describe("zoom de la Toile", () => {
  it("garde fixe le point sous le curseur", () => {
    const next = api.zoomAt(fit, 2, 100, 50, fit);
    expect(next.w).toBeCloseTo(500);
    expect(next.h).toBeCloseTo(200);
    // Le point (100, 50) garde la même position relative dans la vue.
    expect((100 - next.x) / next.w).toBeCloseTo((100 - fit.x) / fit.w);
    expect((50 - next.y) / next.h).toBeCloseTo((50 - fit.y) / fit.h);
  });
  it("zoom puis dézoom au même point revient à la vue de départ", () => {
    const back = api.zoomAt(api.zoomAt(fit, 2, 100, 50, fit), 0.5, 100, 50, fit);
    for (const k of ["x", "y", "w", "h"] as const) expect(back[k]).toBeCloseTo(fit[k]);
  });
  it("borne le zoom entre 0,25 et 6 et conserve le rapport", () => {
    const max = api.zoomAt(fit, 1000, 0, 0, fit);
    expect(api.zoomLevel(max, fit)).toBeCloseTo(api.ZOOM_MAX);
    expect(max.w / max.h).toBeCloseTo(fit.w / fit.h);
    const min = api.zoomAt(fit, 0.0001, 0, 0, fit);
    expect(api.zoomLevel(min, fit)).toBeCloseTo(api.ZOOM_MIN);
  });
  it("ignore un facteur invalide", () => {
    for (const f of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(api.zoomAt(fit, f, 0, 0, fit)).toEqual(fit);
  });
});

describe("déplacement de la Toile", () => {
  it("décale la vue sans changer le zoom", () => {
    const next = api.panBy(fit, 30, -20, fit);
    expect(next).toEqual({ ...fit, x: fit.x + 30, y: fit.y - 20 });
  });
  it("ne laisse pas le centre partir loin du graphe", () => {
    const far = api.panBy(fit, 1e6, -1e6, fit);
    expect(far.x + far.w / 2).toBeLessThanOrEqual(fit.x + 2 * fit.w);
    expect(far.y + far.h / 2).toBeGreaterThanOrEqual(fit.y - fit.h);
    expect(far.w).toBe(fit.w);
  });
});

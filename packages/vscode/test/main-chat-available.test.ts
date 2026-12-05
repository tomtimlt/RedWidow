import { describe, expect, it } from "vitest";
import { mainChatAvailable } from "../src/logic/chat.js";

describe("mainChatAvailable", () => {
  it("vrai pour un chat secondaire avec un dossier ouvert", () => {
    expect(mainChatAvailable(false, "/projet")).toBe(true);
  });
  it("faux pour le chat principal, avec ou sans dossier", () => {
    expect(mainChatAvailable(true, "/projet")).toBe(false);
    expect(mainChatAvailable(true, undefined)).toBe(false);
  });
  it("faux sans dossier ouvert : pas de chat de projet vers lequel aller", () => {
    expect(mainChatAvailable(false, undefined)).toBe(false);
  });
});

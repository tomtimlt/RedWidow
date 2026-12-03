import { describe, expect, it } from "vitest";
import { PRODUCT_NAME, productTitleSuffix } from "../src/logic/brand.js";

describe("préfixe public des terminaux", () => {
  it("reconnaît les créations et les titres numérotés", () => {
    expect(productTitleSuffix(`${PRODUCT_NAME} : création lab`)).toBe("création lab");
    expect(productTitleSuffix(`${PRODUCT_NAME} : lab (2)`)).toBe("lab (2)");
  });

  it.each([
    "RedWidow bis : création lab",
    "Autre marque : création lab",
    "Autre RedWidow : création lab",
    "RedWidow: création lab",
    "redwidow : création lab",
  ])("ignore un préfixe approchant : %s", (title) => {
    expect(productTitleSuffix(title)).toBeNull();
  });
});

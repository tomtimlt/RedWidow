/** Marque publique et préfixe des terminaux. */
export const PRODUCT_NAME = "RedWidow";

/** Partie après le préfixe exact d'un terminal RedWidow. */
export function productTitleSuffix(title: string): string | null {
  const prefix = `${PRODUCT_NAME} : `;
  return title.startsWith(prefix) ? title.slice(prefix.length) : null;
}

/** The only supported runtime line. Other versions may change output bytes silently. */
export const BUN_VERSION = "1.5";

export function requireBun(): void {
  const version = process.versions.bun;
  if (!version || !(version === BUN_VERSION || version.startsWith(`${BUN_VERSION}.`)))
    throw new Error(`The main site tools need Bun ${BUN_VERSION}.x (found ${version ?? "no Bun"})`);
}

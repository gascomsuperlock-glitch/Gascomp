import { expect, test } from "bun:test";
import { BUN_VERSION, requireBun } from "./version";

test("the running Bun is the supported line", () => {
  expect(process.versions.bun?.startsWith(`${BUN_VERSION}.`)).toBe(true);
  expect(requireBun).not.toThrow();
});

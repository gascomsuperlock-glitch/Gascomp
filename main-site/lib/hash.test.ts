import { expect, test } from "bun:test";
import { sha256Hex } from "./hash";

test("sha256Hex hashes text as UTF-8 and bytes as they are", () => {
  expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  expect(sha256Hex("é")).toBe(sha256Hex(new Uint8Array([0xc3, 0xa9])));
});

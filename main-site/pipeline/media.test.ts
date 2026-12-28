import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { sha256Hex } from "../lib/hash";
import { fetchTransport, readLimited } from "./http";
import { cachedImage, mirrorImage, mirrorImageFrom } from "./media";

const dir = mkdtempSync(join(tmpdir(), "gs-media-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const URL_ = "https://x.test/a";
const answer = (response: Response) => async () => response;
const mirror = (body: Buffer) => mirrorImageFrom(URL_, answer(new Response(new Uint8Array(body))));
const canvas = (width: number, height: number, channels: 3 | 4 = 3, alpha = 1) =>
  sharp({ create: { width, height, channels, background: { r: 10, g: 200, b: 30, alpha } } });
const size = async (bytes: Buffer) => {
  const { width, height, format } = await sharp(bytes).metadata();
  return [format, width, height];
};
const save = (bytes: Buffer): string => {
  const name = `${sha256Hex(bytes)}.webp`;
  writeFileSync(join(dir, name), bytes);
  return name;
};

describe("mirroring", () => {
  test("re-encodes raster formats as WebP that the cache accepts", async () => {
    for (const source of [canvas(300, 200).png(), canvas(300, 200).jpeg(), canvas(300, 200).gif(), canvas(300, 200).webp()]) {
      const out = await mirror(await source.toBuffer());
      expect(await size(out.bytes)).toEqual(["webp", 300, 200]);
      expect(out.hash).toBe(sha256Hex(out.bytes));
      const name = save(out.bytes);
      expect(await cachedImage(dir, name)).toEqual({ filename: name, bytes: out.bytes });
    }
  });

  test("downsizes to 1600 px keeping the ratio", async () => {
    const out = await mirror(await canvas(1700, 900).png().toBuffer());
    expect(await size(out.bytes)).toEqual(["webp", 1600, 847]);
    const tall = await mirror(await canvas(20, 3200).png().toBuffer());
    expect(await size(tall.bytes)).toEqual(["webp", 10, 1600]);
  });

  test("applies the EXIF orientation and keeps alpha", async () => {
    const rotated = await mirror(await canvas(100, 50).jpeg().withMetadata({ orientation: 6 }).toBuffer());
    expect(await size(rotated.bytes)).toEqual(["webp", 50, 100]);
    const clear = await mirror(await canvas(16, 16, 4, 0).png().toBuffer());
    expect((await sharp(clear.bytes).metadata()).channels).toBe(4);
  });

  test("reports source properties as policy", async () => {
    for (const status of [301, 302, 303, 307, 308, 404, 410])
      await expect(mirrorImageFrom(URL_, answer(new Response(null, { status }))))
        .rejects.toMatchObject({ policy: "source-missing" });
    await expect(mirrorImageFrom(URL_, answer(new Response("x", { headers: { "content-length": "12000001" } }))))
      .rejects.toMatchObject({ policy: "over-12-mb" });
    await expect(mirror(Buffer.alloc(12_000_001))).rejects.toMatchObject({ policy: "over-12-mb" });
    await expect(mirror(await canvas(6000, 6000).png().toBuffer()))
      .rejects.toMatchObject({ policy: "over-32-megapixels" });
  });

  test("fails on other statuses, sources and content", async () => {
    await expect(mirrorImageFrom(URL_, answer(new Response(null, { status: 500 }))))
      .rejects.toMatchObject({ message: "Image download failed", policy: null });
    await expect(mirrorImage("file:///etc/passwd", answer(new Response()))).rejects.toThrow("not allowed");
    for (const body of ["<html>hello</html>", "<svg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/>"])
      await expect(mirror(Buffer.from(body))).rejects.toMatchObject({ message: "Unsupported raster image", policy: null });
    const png = await canvas(200, 200).png().toBuffer();
    await expect(mirror(png.subarray(0, png.length / 2))).rejects.toMatchObject({ policy: null });
  });
});

describe("cache", () => {
  test("rejects unsafe names and files that fail a check", async () => {
    const good = await canvas(64, 64).webp().toBuffer();
    const name = `${sha256Hex(good)}.webp`;
    for (const bad of [null, "../x.webp", name.toUpperCase(), name]) {
      rmSync(join(dir, name), { force: true });
      expect(await cachedImage(dir, bad)).toBeNull();
    }
    writeFileSync(join(dir, name), Buffer.concat([good, Buffer.from("x")]));
    expect(await cachedImage(dir, name)).toBeNull();

    const exif = Buffer.concat([good, Buffer.from("EXIF\x04\0\0\0abcd", "latin1")]);
    exif.writeUInt32LE(exif.length - 8, 4);
    const oversized = Buffer.concat([good, Buffer.alloc(12_000_000)]);
    const wide = await canvas(1700, 20).webp().toBuffer();
    for (const bytes of [exif, oversized, wide, Buffer.from("not a webp file at all")])
      expect(await cachedImage(dir, save(bytes))).toBeNull();
  });

  const real = join(import.meta.dirname, "../../.data/main-site/media");
  test.skipIf(!existsSync(real))("accepts every existing media file", async () => {
    const rejected: string[] = [];
    for (const name of readdirSync(real).filter((file) => file.endsWith(".webp")))
      if (!(await cachedImage(real, name))) rejected.push(name);
    expect(rejected).toEqual([]);
  }, 60_000);
});

describe("fetch transport", () => {
  test("sends the user agent, never follows redirects and bounds time and size", async () => {
    const server = createServer((request, response) => {
      if (request.url === "/gone") return void response.writeHead(302, { location: "/ok" }).end();
      if (request.url === "/stall") return void response.writeHead(200).write("a");
      response.writeHead(200, { "x-agent": request.headers["user-agent"] ?? "" }).end("hello");
    });
    await new Promise<void>((done) => server.listen(3320, "127.0.0.1", done));
    try {
      const get = (path: string, timeoutMs = 5000) => fetchTransport(`http://127.0.0.1:3320${path}`, { timeoutMs });
      const ok = await get("/ok");
      expect(ok.headers.get("x-agent")).toBe("gs-pipeline/0.1");
      expect((await readLimited(ok, 5, "limit")).toString()).toBe("hello");
      await expect(readLimited(await get("/ok"), 4, "limit")).rejects.toThrow("limit");
      expect((await get("/gone")).status).toBe(302);
      // The timeout also ends a body that never completes.
      await expect(get("/stall", 300).then((response) => readLimited(response, 100, "limit"))).rejects.toThrow();
      await expect(fetchTransport("file:///etc/hosts", { timeoutMs: 100 })).rejects.toThrow("HTTP");
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});

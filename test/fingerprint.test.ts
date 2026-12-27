import { createDecipheriv } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { md5Hex } from "../src/crypto";
import { buildObfuscatedFingerprintJson, fetchDeviceProfile } from "../src/fingerprint";

describe("fingerprint obfuscation", () => {
  it("emits keys in the expected order with numeric protocol and string version", () => {
    const json = buildObfuscatedFingerprintJson(1767225600000);
    const keys = Array.from(json.matchAll(/"([a-z]+)":/g), (match) => match[1]);
    expect(keys).toEqual(["bj", "gm", "cf", "pj", "lo", "ca", "qr", "pi", "xx", "dp", "protocol", "version"]);
    expect(json).toContain('"protocol":102');
    expect(json).toContain('"version":"3.0.0"');
    expect(json.startsWith("{")).toBe(true);
    expect(json.endsWith("}")).toBe(true);
  });
});

describe("fetchDeviceProfile", () => {
  it("AES-encrypts gzip JSON with md5(uid) key and parses deviceId", async () => {
    const fixedUid = "11111111-2222-4333-8444-555555555555";
    const cryptoHolder = globalThis as unknown as { crypto: { randomUUID: () => string } };
    const spy = vi.spyOn(cryptoHolder.crypto, "randomUUID").mockReturnValue(fixedUid);
    let capturedBody: Record<string, unknown> | undefined;

    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({ detail: { deviceId: "abc123" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    try {
      const did = await fetchDeviceProfile(
        {},
        { fetchImpl, nowMs: 1767225600000 },
      );
      expect(did).toBe("Babc123");
      expect(capturedBody).toBeDefined();
      const body = capturedBody as Record<string, unknown>;
      expect(body.appId).toBe("default");
      expect(body.compress).toBe(2);
      expect(body.encode).toBe(5);
      expect(body.organization).toBe("UWXspnCCJN4sfYlNfqps");
      expect(body.os).toBe("web");
      expect(typeof body.ep).toBe("string");

      const dataHex = String(body.data ?? "");
      expect(dataHex).toMatch(/^[0-9a-f]+$/);
      expect(dataHex.length % 32).toBe(0);

      const priId = md5Hex(fixedUid).slice(0, 16);
      const decipher = createDecipheriv(
        "aes-128-cbc",
        Buffer.from(priId, "utf8"),
        Buffer.from("0102030405060708", "utf8"),
      );
      decipher.setAutoPadding(false);
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataHex, "hex")),
        decipher.final(),
      ]);
      const base64Gzip = decrypted.toString("utf8");
      const gzipped = Buffer.from(base64Gzip, "base64");
      const jsonText = gunzipSync(gzipped).toString("utf8");
      expect(jsonText).toContain('"protocol":102');
      expect(jsonText).toContain('"version":"3.0.0"');
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      expect(Object.keys(parsed)).toEqual([
        "bj",
        "gm",
        "cf",
        "pj",
        "lo",
        "ca",
        "qr",
        "pi",
        "xx",
        "dp",
        "protocol",
        "version",
      ]);
    } finally {
      spy.mockRestore();
    }
  });
});

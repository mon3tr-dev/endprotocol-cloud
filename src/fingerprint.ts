import { createCipheriv } from "node:crypto";
import { bytesToBase64, md5Hex, utf8Bytes } from "./crypto";
import { desEncryptStringBase64 } from "./des";
import type { Env } from "./types";

const ORG = "UWXspnCCJN4sfYlNfqps";
const DEFAULT_FINGERPRINT_URL = "https://fp-it.portal101.cn/deviceprofile/v4";
const PUBLIC_KEY_DER =
  "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCmxMNr7n8ZeT0tE1R9j/mPixoinPkeM+k4VGIn/s0k7N5rJAfnZ0eMER+QhwFvshzo0LNmeUkpR8uIlU/GEVr8mN28sKmwd2gpygqj0ePnBmOW4v0ZVwbSYK+izkhVFk2V/doLoMbWy6b+UnA8mkjvg0iYWRByfRsK2gdl7llqCwIDAQAB";
const DID_R2_KEY = "system/did.json";

interface DerReader {
  offset: number;
  bytes: Uint8Array;
}

function readDerLength(reader: DerReader): number {
  const first = reader.bytes[reader.offset++];
  if (first < 0x80) return first;
  const count = first & 0x7f;
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    length = length * 256 + reader.bytes[reader.offset++];
  }
  return length;
}

function readDerElement(reader: DerReader, expectedTag: number): Uint8Array {
  const tag = reader.bytes[reader.offset++];
  if (tag !== expectedTag) throw new Error(`Unexpected DER tag 0x${tag.toString(16)}`);
  const length = readDerLength(reader);
  const value = reader.bytes.subarray(reader.offset, reader.offset + length);
  reader.offset += length;
  return value;
}

function bigIntFromBytes(bytes: Uint8Array): bigint {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return BigInt(`0x${hex || "0"}`);
}

function bytesFromBigInt(value: bigint, length: number): Uint8Array {
  const hex = value.toString(16).padStart(length * 2, "0");
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let b = base % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    e >>= 1n;
    b = (b * b) % modulus;
  }
  return result;
}

function parseRsaPublicKey(der: Uint8Array): { modulus: bigint; exponent: bigint } {
  const reader: DerReader = { offset: 0, bytes: der };
  const outer = readDerElement(reader, 0x30);
  const inner: DerReader = { offset: 0, bytes: outer };
  readDerElement(inner, 0x30); // AlgorithmIdentifier
  const bitString = readDerElement(inner, 0x03);
  const keyReader: DerReader = { offset: 1, bytes: bitString }; // skip unused-bits byte
  const rsaSequence = readDerElement(keyReader, 0x30);
  const numbers: DerReader = { offset: 0, bytes: rsaSequence };
  let modulusBytes = readDerElement(numbers, 0x02);
  if (modulusBytes[0] === 0) modulusBytes = modulusBytes.subarray(1);
  const exponentBytes = readDerElement(numbers, 0x02);
  return {
    modulus: bigIntFromBytes(modulusBytes),
    exponent: bigIntFromBytes(exponentBytes),
  };
}

function randomNonZeroBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  let filled = 0;
  while (filled < length) {
    const chunk = new Uint8Array(Math.max(16, length - filled));
    crypto.getRandomValues(chunk);
    for (const byte of chunk) {
      if (byte === 0 || filled >= length) continue;
      out[filled++] = byte;
    }
  }
  return out;
}

export function rsaEncryptPkcs1(plain: Uint8Array, publicKeyBase64 = PUBLIC_KEY_DER): Uint8Array {
  const { modulus, exponent } = parseRsaPublicKey(bytesFromBase64Local(publicKeyBase64));
  const keyLength = Math.ceil(modulus.toString(16).length / 2);
  if (plain.length > keyLength - 11) throw new Error("RSA plaintext too long");
  const psLength = keyLength - plain.length - 3;
  const em = new Uint8Array(keyLength);
  em[0] = 0x00;
  em[1] = 0x02;
  em.set(randomNonZeroBytes(psLength), 2);
  em[2 + psLength] = 0x00;
  em.set(plain, 3 + psLength);
  const encrypted = modPow(bigIntFromBytes(em), exponent, modulus);
  return bytesFromBigInt(encrypted, keyLength);
}

function bytesFromBase64Local(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function buildObfuscatedFingerprintJson(nowMs = Date.now()): string {
  const vpw = crypto.randomUUID();
  const trees = crypto.randomUUID();
  const svm = String(nowMs);

  const fields: Array<[string, string]> = [
    ["bj", desEncryptStringBase64("k92crp1t", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36 Edg/129.0.0.0")],
    ["gm", desEncryptStringBase64("pakxhcd2", "Win32")],
    ["cf", desEncryptStringBase64("y95hjkoo", "https://www.skland.com/")],
    ["pj", desEncryptStringBase64("je6vk6t4", "web")],
    ["lo", desEncryptStringBase64("x8o2h2bl", "all")],
    ["ca", desEncryptStringBase64("r9924ab5", vpw)],
    ["qr", desEncryptStringBase64("fzj3kaeh", svm)],
    ["pi", desEncryptStringBase64("acfs0xo4", trees)],
    ["xx", desEncryptStringBase64("uy7mzc4h", "default")],
    ["dp", desEncryptStringBase64("78moqjfc", ORG)],
  ];
  const parts = fields.map(([key, value]) => `"${key}":"${value}"`);
  parts.push('"protocol":102', '"version":"3.0.0"');
  return `{${parts.join(",")}}`;
}

async function gzipBytes(input: Uint8Array): Promise<Uint8Array> {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(input);
      controller.close();
    },
  }).pipeThrough(new CompressionStream("gzip"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

function aesCbcZeroPaddingHex(plain: Uint8Array, key: Uint8Array, iv: Uint8Array): string {
  const padded = new Uint8Array(Math.ceil((plain.length + 1) / 16) * 16);
  padded.set(plain);
  // One explicit trailing 0x00 plus zero padding to the next 16-byte boundary.
  const cipher = createCipheriv("aes-128-cbc", key, iv);
  cipher.setAutoPadding(false);
  const first = cipher.update(padded);
  const final = cipher.final();
  const merged = new Uint8Array(first.length + final.length);
  merged.set(first);
  merged.set(final, first.length);
  let hex = "";
  for (const byte of merged) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

export interface DeviceIdOptions {
  fetchImpl?: typeof fetch;
  fingerprintUrl?: string;
  nowMs?: number;
}

export async function fetchDeviceProfile(env: Pick<Env, "FINGERPRINT_URL">, options: DeviceIdOptions = {}): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const nowMs = options.nowMs ?? Date.now();

  const uid = crypto.randomUUID();
  const priId = md5Hex(uid).slice(0, 16);
  const ep = bytesToBase64(rsaEncryptPkcs1(utf8Bytes(uid)));

  const obfuscated = buildObfuscatedFingerprintJson(nowMs);
  const compressed = await gzipBytes(utf8Bytes(obfuscated));
  const base64Gzip = bytesToBase64(compressed);
  const aesData = aesCbcZeroPaddingHex(
    utf8Bytes(base64Gzip),
    utf8Bytes(priId),
    utf8Bytes("0102030405060708"),
  );

  const url = options.fingerprintUrl ?? env.FINGERPRINT_URL ?? DEFAULT_FINGERPRINT_URL;
  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "*/*",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36 Edg/129.0.0.0",
    },
    body: JSON.stringify({
      appId: "default",
      compress: 2,
      data: aesData,
      encode: 5,
      ep,
      organization: ORG,
      os: "web",
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const text = await response.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Failed to parse fingerprint response as JSON: ${text.slice(0, 200)}`);
  }

  const pick = (value: unknown): string | null => {
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    const candidate = record.deviceId ?? record.device_id;
    return typeof candidate === "string" && candidate.length > 0 ? candidate : null;
  };

  const deviceId =
    pick(json.detail) ??
    pick(json.data) ??
    (typeof json.deviceId === "string"
      ? json.deviceId
      : typeof json.device_id === "string"
        ? json.device_id
        : null);

  if (!deviceId) {
    const code = typeof json.code === "number" ? json.code : null;
    if (code !== null) {
      throw new Error(`数美接口返回错误码 ${code}: ${text.slice(0, 300)}`);
    }
    throw new Error(`deviceId not found in fingerprint response: ${text.slice(0, 300)}`);
  }
  return `B${deviceId}`;
}

let memoryDid: string | null = null;
let inflight: Promise<string> | null = null;

export function resetDidCache(): void {
  memoryDid = null;
  inflight = null;
}

async function readStoredDid(env: Env): Promise<string | null> {
  try {
    const object = await env.DATA.get(DID_R2_KEY);
    if (!object) return null;
    const text = await object.text();
    try {
      const parsed = JSON.parse(text) as { did?: unknown };
      return typeof parsed.did === "string" && parsed.did ? parsed.did : null;
    } catch {
      return text.trim() || null;
    }
  } catch (error) {
    console.warn("Failed to read cached dId from R2", error);
    return null;
  }
}

async function storeDid(env: Env, did: string): Promise<void> {
  try {
    await env.DATA.put(
      DID_R2_KEY,
      JSON.stringify({ did, createdAt: new Date().toISOString() }),
      { httpMetadata: { contentType: "application/json" } },
    );
  } catch (error) {
    console.warn("Failed to persist dId to R2", error);
  }
}

export async function getDid(
  env: Env,
  options: { refresh?: boolean; fetchImpl?: typeof fetch; fingerprintUrl?: string } = {},
): Promise<string> {
  if (env.SKLAND_DID && env.SKLAND_DID.trim()) return env.SKLAND_DID.trim();
  if (!options.refresh) {
    if (memoryDid) return memoryDid;
    if (inflight) return inflight;
    const stored = await readStoredDid(env);
    if (stored) {
      memoryDid = stored;
      return stored;
    }
  } else {
    memoryDid = null;
    try {
      await env.DATA.delete(DID_R2_KEY);
    } catch (error) {
      console.warn("Failed to delete cached dId from R2", error);
    }
  }

  const creation = (async () => {
    const did = await fetchDeviceProfile(env, {
      fetchImpl: options.fetchImpl,
      fingerprintUrl: options.fingerprintUrl,
    });
    memoryDid = did;
    await storeDid(env, did);
    return did;
  })();
  inflight = creation;
  try {
    return await creation;
  } finally {
    if (inflight === creation) inflight = null;
  }
}

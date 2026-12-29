/**
 * 浏览器端设备指纹（dId）获取。
 *
 * 面板的游戏数据请求全部由浏览器直连森空岛完成，`dId` 也由浏览器自行向数美设备指纹接口
 * 申请并缓存（`localStorage`），不再经过 Cloudflare Worker；Worker 仅在定时签到任务中使用
 * 自己的 dId，不参与任何面板请求。
 *
 * 请求体构造与 Worker 端 `src/fingerprint.ts` 保持一致：
 * AES-128-CBC(零填充) -> base64 -> gzip -> base64，外加 RSA PKCS#1 v1.5 加密的 `ep`。
 */

import { md5Hex } from "./md5";

const ORG = "UWXspnCCJN4sfYlNfqps";
const DEFAULT_FINGERPRINT_URL = "https://fp-it.portal101.cn/deviceprofile/v4";
const PUBLIC_KEY_DER =
  "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCmxMNr7n8ZeT0tE1R9j/mPixoinPkeM+k4VGIn/s0k7N5rJAfnZ0eMER+QhwFvshzo0LNmeUkpR8uIlU/GEVr8mN28sKmwd2gpygqj0ePnBmOW4v0ZVwbSYK+izkhVFk2V/doLoMbWy6b+UnA8mkjvg0iYWRByfRsK2gdl7llqCwIDAQAB";
const DID_STORAGE_KEY = "endprotocol-cloud-skland-did";

/* --------------------------------- 基础工具 --------------------------------- */

function utf8Bytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/* ---------------------------------- DES ---------------------------------- */

const DES_IP = [
  58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4,
  62, 54, 46, 38, 30, 22, 14, 6, 64, 56, 48, 40, 32, 24, 16, 8,
  57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
  61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7,
];

const DES_FP = [
  40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31,
  38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29,
  36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
  34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25,
];

const DES_E = [
  32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9, 8, 9, 10, 11, 12, 13,
  12, 13, 14, 15, 16, 17, 16, 17, 18, 19, 20, 21, 20, 21, 22, 23, 24, 25,
  24, 25, 26, 27, 28, 29, 28, 29, 30, 31, 32, 1,
];

const DES_P = [
  16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10,
  2, 8, 24, 14, 32, 27, 3, 9, 19, 13, 30, 6, 22, 11, 4, 25,
];

const DES_PC1 = [
  57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18,
  10, 2, 59, 51, 43, 35, 27, 19, 11, 3, 60, 52, 44, 36,
  63, 55, 47, 39, 31, 23, 15, 7, 62, 54, 46, 38, 30, 22,
  14, 6, 61, 53, 45, 37, 29, 21, 13, 5, 28, 20, 12, 4,
];

const DES_PC2 = [
  14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10, 23, 19, 12, 4,
  26, 8, 16, 7, 27, 20, 13, 2, 41, 52, 31, 37, 47, 55, 30, 40,
  51, 45, 33, 48, 44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32,
];

const DES_SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];

const DES_SBOXES: number[][] = [
  [
    14, 4, 13, 1, 2, 15, 11, 8, 3, 10, 6, 12, 5, 9, 0, 7,
    0, 15, 7, 4, 14, 2, 13, 1, 10, 6, 12, 11, 9, 5, 3, 8,
    4, 1, 14, 8, 13, 6, 2, 11, 15, 12, 9, 7, 3, 10, 5, 0,
    15, 12, 8, 2, 4, 9, 1, 7, 5, 11, 3, 14, 10, 0, 6, 13,
  ],
  [
    15, 1, 8, 14, 6, 11, 3, 4, 9, 7, 2, 13, 12, 0, 5, 10,
    3, 13, 4, 7, 15, 2, 8, 14, 12, 0, 1, 10, 6, 9, 11, 5,
    0, 14, 7, 11, 10, 4, 13, 1, 5, 8, 12, 6, 9, 3, 2, 15,
    13, 8, 10, 1, 3, 15, 4, 2, 11, 6, 7, 12, 0, 5, 14, 9,
  ],
  [
    10, 0, 9, 14, 6, 3, 15, 5, 1, 13, 12, 7, 11, 4, 2, 8,
    13, 7, 0, 9, 3, 4, 6, 10, 2, 8, 5, 14, 12, 11, 15, 1,
    13, 6, 4, 9, 8, 15, 3, 0, 11, 1, 2, 12, 5, 10, 14, 7,
    1, 10, 13, 0, 6, 9, 8, 7, 4, 15, 14, 3, 11, 5, 2, 12,
  ],
  [
    7, 13, 14, 3, 0, 6, 9, 10, 1, 2, 8, 5, 11, 12, 4, 15,
    13, 8, 11, 5, 6, 15, 0, 3, 4, 7, 2, 12, 1, 10, 14, 9,
    10, 6, 9, 0, 12, 11, 7, 13, 15, 1, 3, 14, 5, 2, 8, 4,
    3, 15, 0, 6, 10, 1, 13, 8, 9, 4, 5, 11, 12, 7, 2, 14,
  ],
  [
    2, 12, 4, 1, 7, 10, 11, 6, 8, 5, 3, 15, 13, 0, 14, 9,
    14, 11, 2, 12, 4, 7, 13, 1, 5, 0, 15, 10, 3, 9, 8, 6,
    4, 2, 1, 11, 10, 13, 7, 8, 15, 9, 12, 5, 6, 3, 0, 14,
    11, 8, 12, 7, 1, 14, 2, 13, 6, 15, 0, 9, 10, 4, 5, 3,
  ],
  [
    12, 1, 10, 15, 9, 2, 6, 8, 0, 13, 3, 4, 14, 7, 5, 11,
    10, 15, 4, 2, 7, 12, 9, 5, 6, 1, 13, 14, 0, 11, 3, 8,
    9, 14, 15, 5, 2, 8, 12, 3, 7, 0, 4, 10, 1, 13, 11, 6,
    4, 3, 2, 12, 9, 5, 15, 10, 11, 14, 1, 7, 6, 0, 8, 13,
  ],
  [
    4, 11, 2, 14, 15, 0, 8, 13, 3, 12, 9, 7, 5, 10, 6, 1,
    13, 0, 11, 7, 4, 9, 1, 10, 14, 3, 5, 12, 2, 15, 8, 6,
    1, 4, 11, 13, 12, 3, 7, 14, 10, 15, 6, 8, 0, 5, 9, 2,
    6, 11, 13, 8, 1, 4, 10, 7, 9, 5, 0, 15, 14, 2, 3, 12,
  ],
  [
    13, 2, 8, 4, 6, 15, 11, 1, 10, 9, 3, 14, 5, 0, 12, 7,
    1, 15, 13, 8, 10, 3, 7, 4, 12, 5, 6, 11, 0, 14, 9, 2,
    7, 11, 4, 1, 9, 12, 14, 2, 0, 6, 10, 13, 15, 3, 5, 8,
    2, 1, 14, 7, 4, 10, 8, 13, 15, 12, 9, 0, 3, 5, 6, 11,
  ],
];

function toBits(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += byte.toString(2).padStart(8, "0");
  return out;
}

function fromBits(bits: string): Uint8Array {
  const bytes = new Uint8Array(bits.length / 8);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  }
  return bytes;
}

function permute(bits: string, table: number[]): string {
  let out = "";
  for (const index of table) out += bits[index - 1];
  return out;
}

function xorBits(a: string, b: string): string {
  let out = "";
  for (let i = 0; i < a.length; i += 1) out += a[i] === b[i] ? "0" : "1";
  return out;
}

function rotateLeft(bits: string, count: number): string {
  return bits.slice(count) + bits.slice(0, count);
}

function expandDesKey(key: string): string[] {
  const pc1 = permute(key, DES_PC1);
  let c = pc1.slice(0, 28);
  let d = pc1.slice(28, 56);
  const keys: string[] = [];
  for (const shift of DES_SHIFTS) {
    c = rotateLeft(c, shift);
    d = rotateLeft(d, shift);
    keys.push(permute(c + d, DES_PC2));
  }
  return keys;
}

function desFeistel(right: string, subkey: string): string {
  const expanded = xorBits(permute(right, DES_E), subkey);
  let substituted = "";
  for (let i = 0; i < 8; i += 1) {
    const block = expanded.slice(i * 6, i * 6 + 6);
    const row = (Number(block[0]) << 1) | Number(block[5]);
    const column = parseInt(block.slice(1, 5), 2);
    substituted += DES_SBOXES[i][row * 16 + column].toString(2).padStart(4, "0");
  }
  return permute(substituted, DES_P);
}

function desBlock(block: string, subkeys: string[]): string {
  const permuted = permute(block, DES_IP);
  let left = permuted.slice(0, 32);
  let right = permuted.slice(32, 64);
  for (const subkey of subkeys) {
    const nextLeft = right;
    const nextRight = xorBits(left, desFeistel(right, subkey));
    left = nextLeft;
    right = nextRight;
  }
  return permute(right + left, DES_FP);
}

function desEncryptStringBase64(key: string, data: string): string {
  const keyBytes = utf8Bytes(key);
  if (keyBytes.length !== 8) throw new Error("DES key must be exactly 8 bytes");

  const source = utf8Bytes(data);
  const padLength = 8 - (source.length % 8);
  const bytes = new Uint8Array(source.length + (padLength < 8 ? padLength : 0));
  bytes.set(source);

  const subkeys = expandDesKey(toBits(keyBytes));
  const output = new Uint8Array(bytes.length);
  for (let offset = 0; offset < bytes.length; offset += 8) {
    const block = bytes.subarray(offset, offset + 8);
    output.set(fromBits(desBlock(toBits(block), subkeys)), offset);
  }
  return bytesToBase64(output);
}

/* ---------------------------------- AES ---------------------------------- */

function gfMul(a: number, b: number): number {
  let p = 0;
  let x = a;
  let y = b;
  for (let i = 0; i < 8; i += 1) {
    if (y & 1) p ^= x;
    const hi = x & 0x80;
    x = (x << 1) & 0xff;
    if (hi) x ^= 0x1b;
    y >>= 1;
  }
  return p;
}

function gfInv(a: number): number {
  if (a === 0) return 0;
  let result = 1;
  let base = a;
  let exp = 254;
  while (exp > 0) {
    if (exp & 1) result = gfMul(result, base);
    base = gfMul(base, base);
    exp >>= 1;
  }
  return result;
}

function rotl8(value: number, shift: number): number {
  return ((value << shift) | (value >> (8 - shift))) & 0xff;
}

const AES_SBOX = new Uint8Array(256);
for (let i = 0; i < 256; i += 1) {
  const inv = gfInv(i);
  AES_SBOX[i] = inv ^ rotl8(inv, 1) ^ rotl8(inv, 2) ^ rotl8(inv, 3) ^ rotl8(inv, 4) ^ 0x63;
}

const AES_RCON = (() => {
  const rcon = new Uint8Array(11);
  let value = 1;
  for (let i = 1; i <= 10; i += 1) {
    rcon[i] = value;
    value = gfMul(value, 2);
  }
  return rcon;
})();

function expandAesKey128(key: Uint8Array): Uint8Array {
  const expanded = new Uint8Array(176);
  expanded.set(key);
  let generated = 16;
  let rconIndex = 1;
  while (generated < 176) {
    let t0 = expanded[generated - 4];
    let t1 = expanded[generated - 3];
    let t2 = expanded[generated - 2];
    let t3 = expanded[generated - 1];
    if (generated % 16 === 0) {
      const rotated = t0;
      t0 = AES_SBOX[t1] ^ AES_RCON[rconIndex++];
      t1 = AES_SBOX[t2];
      t2 = AES_SBOX[t3];
      t3 = AES_SBOX[rotated];
    }
    expanded[generated] = expanded[generated - 16] ^ t0;
    expanded[generated + 1] = expanded[generated - 15] ^ t1;
    expanded[generated + 2] = expanded[generated - 14] ^ t2;
    expanded[generated + 3] = expanded[generated - 13] ^ t3;
    generated += 4;
  }
  return expanded;
}

function aesAddRoundKey(state: Uint8Array, roundKeys: Uint8Array, round: number): void {
  const offset = round * 16;
  for (let i = 0; i < 16; i += 1) state[i] ^= roundKeys[offset + i];
}

function aesSubBytes(state: Uint8Array): void {
  for (let i = 0; i < 16; i += 1) state[i] = AES_SBOX[state[i]];
}

function aesShiftRows(state: Uint8Array): void {
  const copy = state.slice();
  for (let row = 1; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      state[row + 4 * col] = copy[row + 4 * ((col + row) % 4)];
    }
  }
}

function xtime(value: number): number {
  const shifted = (value << 1) & 0xff;
  return (value & 0x80) !== 0 ? shifted ^ 0x1b : shifted;
}

function aesMixColumns(state: Uint8Array): void {
  for (let col = 0; col < 4; col += 1) {
    const offset = col * 4;
    const a0 = state[offset];
    const a1 = state[offset + 1];
    const a2 = state[offset + 2];
    const a3 = state[offset + 3];
    const all = a0 ^ a1 ^ a2 ^ a3;
    state[offset] = a0 ^ all ^ xtime(a0 ^ a1);
    state[offset + 1] = a1 ^ all ^ xtime(a1 ^ a2);
    state[offset + 2] = a2 ^ all ^ xtime(a2 ^ a3);
    state[offset + 3] = a3 ^ all ^ xtime(a3 ^ a0);
  }
}

function aesEncryptBlock(block: Uint8Array, roundKeys: Uint8Array): Uint8Array {
  const state = block.slice();
  aesAddRoundKey(state, roundKeys, 0);
  for (let round = 1; round <= 9; round += 1) {
    aesSubBytes(state);
    aesShiftRows(state);
    aesMixColumns(state);
    aesAddRoundKey(state, roundKeys, round);
  }
  aesSubBytes(state);
  aesShiftRows(state);
  aesAddRoundKey(state, roundKeys, 10);
  return state;
}

function aesCbcEncryptNoPadding(input: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
  if (input.length % 16 !== 0) throw new Error("AES-CBC input must be block aligned");
  const roundKeys = expandAesKey128(key);
  const output = new Uint8Array(input.length);
  let previous: Uint8Array = iv.slice();
  for (let offset = 0; offset < input.length; offset += 16) {
    const block = input.slice(offset, offset + 16);
    for (let i = 0; i < 16; i += 1) block[i] ^= previous[i];
    const encrypted = aesEncryptBlock(block, roundKeys);
    output.set(encrypted, offset);
    previous = encrypted;
  }
  return output;
}

function aesCbcZeroPaddingHex(plain: Uint8Array, key: Uint8Array, iv: Uint8Array): string {
  const padded = new Uint8Array(Math.ceil((plain.length + 1) / 16) * 16);
  padded.set(plain);
  const encrypted = aesCbcEncryptNoPadding(padded, key, iv);
  let hex = "";
  for (const byte of encrypted) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

/* ---------------------------------- RSA ---------------------------------- */

function readDerLength(bytes: Uint8Array, cursor: { offset: number }): number {
  const first = bytes[cursor.offset++];
  if (first < 0x80) return first;
  const count = first & 0x7f;
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    length = length * 256 + bytes[cursor.offset++];
  }
  return length;
}

function readDerElement(bytes: Uint8Array, cursor: { offset: number }, expectedTag: number): Uint8Array {
  const tag = bytes[cursor.offset++];
  if (tag !== expectedTag) throw new Error(`Unexpected DER tag 0x${tag.toString(16)}`);
  const length = readDerLength(bytes, cursor);
  const value = bytes.subarray(cursor.offset, cursor.offset + length);
  cursor.offset += length;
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
  const outerCursor = { offset: 0 };
  const outer = readDerElement(der, outerCursor, 0x30);
  const innerCursor = { offset: 0 };
  readDerElement(outer, innerCursor, 0x30);
  const bitString = readDerElement(outer, innerCursor, 0x03);
  const keyCursor = { offset: 1 };
  const rsaSequence = readDerElement(bitString, keyCursor, 0x30);
  const numbersCursor = { offset: 0 };
  let modulusBytes = readDerElement(rsaSequence, numbersCursor, 0x02);
  if (modulusBytes[0] === 0) modulusBytes = modulusBytes.subarray(1);
  const exponentBytes = readDerElement(rsaSequence, numbersCursor, 0x02);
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

function rsaEncryptPkcs1(plain: Uint8Array, publicKeyBase64 = PUBLIC_KEY_DER): Uint8Array {
  const { modulus, exponent } = parseRsaPublicKey(base64ToBytes(publicKeyBase64));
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

/* -------------------------------- 请求体构造 -------------------------------- */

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
  }).pipeThrough(
    new CompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function extractDeviceId(payload: Record<string, unknown>): string | null {
  const pick = (value: unknown): string | null => {
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    const candidate = record.deviceId ?? record.device_id;
    return typeof candidate === "string" && candidate.length > 0 ? candidate : null;
  };
  return (
    pick(payload.detail) ??
    pick(payload.data) ??
    (typeof payload.deviceId === "string" ? payload.deviceId : null) ??
    (typeof payload.device_id === "string" ? payload.device_id : null)
  );
}

export interface BrowserDidOptions {
  fetchImpl?: typeof fetch;
  fingerprintUrl?: string;
  nowMs?: number;
}

/** 直接向数美设备指纹接口申请一个新的 dId（`B...`），由浏览器发起。 */
export async function fetchBrowserDeviceProfile(
  options: BrowserDidOptions = {},
): Promise<string> {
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

  const response = await fetchImpl(options.fingerprintUrl ?? DEFAULT_FINGERPRINT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "*/*" },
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
    throw new Error(`设备指纹响应解析失败: ${text.slice(0, 200)}`);
  }
  const deviceId = extractDeviceId(json);
  if (!deviceId) {
    const code = typeof json.code === "number" ? json.code : null;
    if (code !== null) throw new Error(`设备指纹接口返回错误码 ${code}`);
    throw new Error("设备指纹响应缺少 deviceId");
  }
  return `B${deviceId}`;
}

/* -------------------------------- 缓存与对外 -------------------------------- */

let memoryDid: string | null = null;
let inflight: Promise<string> | null = null;

function readStoredDid(): string | null {
  try {
    const value = localStorage.getItem(DID_STORAGE_KEY);
    return typeof value === "string" && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

function storeDid(did: string): void {
  try {
    localStorage.setItem(DID_STORAGE_KEY, did);
  } catch {
    // localStorage 不可用（隐私模式/配额）时仅本轮内存生效。
  }
}

/** 浏览器本地 dId：优先 localStorage 缓存，缺失或强制轮换时向数美申请。 */
export async function getBrowserDid(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    if (memoryDid) return memoryDid;
    const stored = readStoredDid();
    if (stored) {
      memoryDid = stored;
      return stored;
    }
    if (inflight) return inflight;
  } else {
    memoryDid = null;
    try {
      localStorage.removeItem(DID_STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  const task = (async () => {
    const did = await fetchBrowserDeviceProfile();
    memoryDid = did;
    storeDid(did);
    return did;
  })();
  inflight = task;
  try {
    return await task;
  } finally {
    if (inflight === task) inflight = null;
  }
}

export function resetBrowserDidCache(): void {
  memoryDid = null;
  inflight = null;
}

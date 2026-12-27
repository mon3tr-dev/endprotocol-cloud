import { describe, expect, it } from "vitest";
import { desEncryptBlock, desEncryptStringBase64 } from "../src/des";
import { base64ToBytes } from "../src/crypto";

describe("DES", () => {
  it("matches the standard DES test vector", () => {
    const key = Uint8Array.from([0x13, 0x34, 0x57, 0x79, 0x9b, 0xbc, 0xdf, 0xf1]);
    const plain = Uint8Array.from([0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef]);
    const cipher = desEncryptBlock(plain, key);
    const hex = Array.from(cipher)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    expect(hex).toBe("85e813540f0ab405");
  });

  it("does not add an extra block when input is already aligned", () => {
    const aligned = desEncryptStringBase64("abcdefgh", "12345678");
    expect(base64ToBytes(aligned).length).toBe(8);
    const extra = desEncryptStringBase64("abcdefgh", "1234567");
    expect(base64ToBytes(extra).length).toBe(8);
    const extra9 = desEncryptStringBase64("abcdefgh", "123456789");
    expect(base64ToBytes(extra9).length).toBe(16);
  });
});

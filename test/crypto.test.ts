import { describe, expect, it } from "vitest";
import { hashPassword, md5Hex, timingSafeEqualString, verifyPassword } from "../src/crypto";

describe("crypto helpers", () => {
  it("hashes MD5 to lowercase hex", () => {
    expect(md5Hex("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
  });

  it("hashes and verifies passwords with PBKDF2", async () => {
    const first = await hashPassword("correct horse battery staple");
    expect(first.iterations).toBe(100_000);
    expect(first.hash).not.toContain("correct horse");
    expect(await verifyPassword("correct horse battery staple", first.salt, first.hash, first.iterations)).toBe(true);
    expect(await verifyPassword("wrong password", first.salt, first.hash, first.iterations)).toBe(false);

    const second = await hashPassword("correct horse battery staple");
    expect(second.salt).not.toBe(first.salt);
    expect(second.hash).not.toBe(first.hash);
  });

  it("compares strings in constant time helper", () => {
    expect(timingSafeEqualString("abc", "abc")).toBe(true);
    expect(timingSafeEqualString("abc", "abd")).toBe(false);
    expect(timingSafeEqualString("abc", "abcd")).toBe(false);
  });
});

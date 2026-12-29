import { describe, expect, it } from "vitest";
import { detectImageType } from "../src/avatar";
import { publicUser, userAvatarUrl } from "../src/db";
import type { UserRow } from "../src/types";

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: "usr_test",
    email: "test@example.com",
    display_name: null,
    password_hash: "hash",
    password_salt: "salt",
    password_iterations: 1,
    cloud_enabled: 1,
    consent_granted: 1,
    consent_version: "2026-12-27",
    consent_granted_at: null,
    consent_revoked_at: null,
    data_revision: 0,
    data_uploaded_at: null,
    account_count: 0,
    role_count: 0,
    is_admin: 0,
    banned_at: null,
    ban_reason: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  } as UserRow;
}

describe("detectImageType", () => {
  it("recognizes JPEG, PNG and WebP magic bytes", () => {
    expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(
      detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])),
    ).toBe("image/png");
    expect(
      detectImageType(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
      ),
    ).toBe("image/webp");
  });

  it("rejects other payloads", () => {
    expect(detectImageType(new Uint8Array([]))).toBeNull();
    expect(detectImageType(new TextEncoder().encode("<svg></svg>"))).toBeNull();
  });
});

describe("userAvatarUrl", () => {
  it("returns null when no avatar has been uploaded", () => {
    expect(userAvatarUrl(makeUserRow({ avatar_updated_at: null }))).toBeNull();
    expect(publicUser(makeUserRow()).avatarUrl).toBeNull();
  });

  it("returns a versioned URL for the stored avatar", () => {
    const row = makeUserRow({ avatar_updated_at: "2026-12-29T12:00:00.000Z" });
    expect(userAvatarUrl(row)).toBe(
      `/api/v1/users/usr_test/avatar?v=${Date.parse("2026-12-29T12:00:00.000Z")}`,
    );
    expect(publicUser(row).avatarUrl).toBe(userAvatarUrl(row));
  });
});

import { describe, expect, it } from "vitest";
import { ApiError, type ErrorDetail } from "../src/http";
import { assertClientUploadAllowed, parseUploadPayload } from "../src/profile";

function expectApiError(fn: () => unknown): ApiError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error("expected ApiError");
}

function detailsOf(error: ApiError): ErrorDetail[] {
  return (error.details ?? []) as ErrorDetail[];
}

describe("parseUploadPayload", () => {
  it("parses accounts/roles and resolves cloudSign from autoSignRoleIds", () => {
    const parsed = parseUploadPayload({
      autoSignRoleIds: ["r1"],
      source: { app: "EndProtocol", appVersion: "0.1.0" },
      accounts: [
        {
          userId: "acc-1",
          nickname: "主账号",
          cred: "cred",
          token: "token",
          roles: [
            { roleId: "r1", game: "endfield", serverId: "1", nickname: "管理员", level: 60 },
            {
              roleId: "r2",
              game: "arknights",
              bindingUid: "uid-2",
              cloudSign: false,
            },
            { roleId: "r3", game: "arknights", bindingUid: "uid-3" },
          ],
        },
      ],
    });

    expect(parsed.accounts).toHaveLength(1);
    expect(parsed.accounts[0].roles.map((role) => role.cloudSign)).toEqual([true, false, false]);
    expect(parsed.accounts[0].roles[0].serverId).toBe("1");
    expect(parsed.source.appVersion).toBe("0.1.0");
  });

  it("requires at least one credential source per account", () => {
    const error = expectApiError(() =>
      parseUploadPayload({
        accounts: [{ userId: "acc-1", roles: [] }],
      }),
    );
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(detailsOf(error).some((detail) => detail.field === "accounts[0]")).toBe(true);
  });

  it("accepts an optional http(s) account avatar and rejects unsafe links", () => {
    const parsed = parseUploadPayload({
      accounts: [
        {
          userId: "acc-1",
          avatar: "https://bbs.hycdn.cn/image/avatar/u1.png",
          cred: "c",
          token: "t",
          roles: [],
        },
      ],
    });
    expect(parsed.accounts[0].avatar).toBe("https://bbs.hycdn.cn/image/avatar/u1.png");

    const error = expectApiError(() =>
      parseUploadPayload({
        accounts: [
          { userId: "acc-1", avatar: "javascript:alert(1)", cred: "c", token: "t", roles: [] },
          { userId: "acc-2", avatar: "ftp://example.com/a.png", cred: "c", token: "t", roles: [] },
          { userId: "acc-3", avatar: "not a url", cred: "c", token: "t", roles: [] },
        ],
      }),
    );
    const fields = detailsOf(error).map((detail) => detail.field);
    expect(fields).toContain("accounts[0].avatar");
    expect(fields).toContain("accounts[1].avatar");
    expect(fields).toContain("accounts[2].avatar");
  });

  it("accepts hytoken without cred/token", () => {
    const parsed = parseUploadPayload({
      accounts: [{ userId: "acc-1", hytoken: "hy", roles: [] }],
    });
    expect(parsed.accounts[0].hytoken).toBe("hy");
    expect(parsed.accounts[0].cred).toBe("");
  });

  it("accepts cred-only accounts (no token/device_token required)", () => {
    const parsed = parseUploadPayload({
      accounts: [{ userId: "acc-1", cred: "cred-only", roles: [] }],
    });
    expect(parsed.accounts[0].cred).toBe("cred-only");
    expect(parsed.accounts[0].token).toBe("");
  });

  it("validates game-specific required fields and duplicates", () => {
    const error = expectApiError(() =>
      parseUploadPayload({
        accounts: [
          {
            userId: "acc-1",
            cred: "c",
            token: "t",
            roles: [
              { roleId: "dup", game: "endfield" },
              { roleId: "dup", game: "endfield", serverId: "1" },
              { roleId: "ark", game: "arknights" },
              { roleId: "bad", game: "genshin" },
              { roleId: "lvl", game: "endfield", serverId: "1", level: 10000 },
            ],
          },
        ],
      }),
    );
    const fields = detailsOf(error).map((detail) => detail.field);
    expect(fields).toContain("accounts[0].roles[0].serverId");
    expect(fields).toContain("accounts[0].roles[1].roleId");
    expect(fields).toContain("accounts[0].roles[2].bindingUid");
    expect(fields).toContain("accounts[0].roles[3].game");
    expect(fields).toContain("accounts[0].roles[4].level");
  });

  it("rejects duplicate accounts and missing accounts arrays", () => {
    expect(expectApiError(() => parseUploadPayload({ accounts: [] })).code).toBe("VALIDATION_ERROR");
    const duplicate = expectApiError(() =>
      parseUploadPayload({
        accounts: [
          { userId: "same", cred: "c", token: "t", roles: [] },
          { userId: "same", cred: "c", token: "t", roles: [] },
        ],
      }),
    );
    expect(detailsOf(duplicate).some((detail) => detail.field === "accounts[1].userId")).toBe(true);
  });
});

describe("assertClientUploadAllowed", () => {
  it("only accepts the EndProtocol client marker header", () => {
    const allowed = new Request("https://example.com/api/v1/data", {
      method: "PUT",
      headers: { "X-EndProtocol-Client": "EndProtocol" },
    });
    expect(() => assertClientUploadAllowed(allowed)).not.toThrow();

    const rejected: Record<string, string>[] = [{}, { "X-EndProtocol-Client": "browser" }];
    for (const headers of rejected) {
      const request = new Request("https://example.com/api/v1/data", { method: "PUT", headers });
      const error = expectApiError(() => assertClientUploadAllowed(request));
      expect(error.status).toBe(403);
      expect(error.code).toBe("CLIENT_UPLOAD_REQUIRED");
    }
  });
});

describe("handleProfileSync", () => {
  it("requires client header and GET", async () => {
    const { handleProfileSync } = await import("../src/profile");
    const writeRequest = new Request("https://example.com/api/v1/data/profile", {
      method: "PUT",
      headers: { "X-EndProtocol-Client": "endprotocol" },
    });
    const writeError = await handleProfileSync(writeRequest, {} as never).catch((e) => e);
    expect(writeError).toBeInstanceOf(ApiError);
    expect((writeError as ApiError).status).toBe(405);

    const browserRequest = new Request("https://example.com/api/v1/data/profile", {
      method: "GET",
    });
    const browserError = await handleProfileSync(browserRequest, {} as never).catch((e) => e);
    expect(browserError).toBeInstanceOf(ApiError);
    expect((browserError as ApiError).code).toBe("CLIENT_UPLOAD_REQUIRED");
  });
});

describe("handleCheckins manual disabled", () => {
  it("rejects POST manual check-in", async () => {
    const { handleCheckins } = await import("../src/attendance");
    const request = new Request("https://example.com/api/v1/checkins", { method: "POST" });
    const error = await handleCheckins(request, {} as never, {} as never).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(405);
    expect((error as ApiError).code).toBe("MANUAL_CHECKIN_DISABLED");
  });
});

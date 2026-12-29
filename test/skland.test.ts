import { describe, expect, it, vi } from "vitest";
import { hmacSha256Hex, md5Hex } from "../src/crypto";
import {
  calculateSign,
  callSklandApi,
  classifyBusinessError,
  executeAttendance,
  isBadRequestError,
  isBenignBusinessError,
  isSessionInvalid,
} from "../src/skland";
import type { Env } from "../src/types";

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: {} as Env["DB"],
    DATA: {} as Env["DATA"],
    SKLAND_DID: "Btest-did",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("calculateSign", () => {
  it("matches HMAC-SHA256 then MD5 over path + input + timestamp + headerJson", () => {
    const path = "/web/v1/game/endfield/attendance";
    const ts = "1767225600";
    const did = "B0123456789abcdef";
    const token = "session-token-value";
    const headerJson = JSON.stringify({
      platform: "1",
      timestamp: ts,
      dId: did,
      vName: "1.45.1",
    });
    const expected = md5Hex(hmacSha256Hex(token, `${path}{}${ts}${headerJson}`));
    expect(calculateSign(path, "{}", ts, did, token)).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("error classification", () => {
  it("treats already-signed messages as benign, including 10001 + 签到", () => {
    expect(isBenignBusinessError(10001, "今日已签到")).toBe(true);
    expect(isBenignBusinessError(10001, "重复签到")).toBe(true);
    expect(isBenignBusinessError(10001, "Already signed")).toBe(true);
    expect(isBenignBusinessError(0, "ok")).toBe(false);
    expect(isBenignBusinessError(10001, "参数错误")).toBe(false);
  });

  it("classifies bad requests before session-invalid checks", () => {
    expect(isBadRequestError(10001, "参数错误")).toBe(true);
    expect(isBadRequestError(10001, "bad request")).toBe(true);
    expect(isBadRequestError(10001, "签到")).toBe(false);
    expect(isBadRequestError(10000, "请求异常")).toBe(false);
    expect(isSessionInvalid(10000, "请求异常")).toBe(true);
    expect(isSessionInvalid(10001, "参数错误")).toBe(false);
  });

  it("returns expected failure kinds", () => {
    expect(classifyBusinessError(10001, "参数错误")).toBe("bad_request");
    expect(classifyBusinessError(10000, "请求异常")).toBe("session_invalid");
    expect(classifyBusinessError(10002, "用户未登录")).toBe("session_invalid");
    expect(classifyBusinessError(10002, "签名错误")).toBe("signature");
    expect(classifyBusinessError(10002, "anything", 240)).toBe("clock_skew");
    expect(classifyBusinessError(400, "invalid token")).toBe("auth");
    expect(classifyBusinessError(401, "forbidden")).toBe("auth");
    expect(classifyBusinessError(500, "internal")).toBe("server");
    expect(classifyBusinessError(-1, "unknown")).toBe("server");
    expect(classifyBusinessError(123, "something else")).toBe("unknown");
  });

  it("treats 10002 用户未登录 as session-invalid but not 10001 parameter errors", () => {
    expect(isSessionInvalid(10002, "用户未登录")).toBe(true);
    expect(isSessionInvalid(10002, "用户未登录（session expired）")).toBe(true);
    expect(isSessionInvalid(10001, "参数错误")).toBe(false);
    expect(isSessionInvalid(10002, "签名错误")).toBe(false);
  });
});

describe("executeAttendance", () => {
  it("builds the Endfield request with sk-game-role and token headers", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ code: 0, message: "OK", data: { days: 1 } }),
    ) as unknown as typeof fetch;

    const result = await executeAttendance(
      makeEnv(),
      { cred: "cred-1", token: "tok-1", hytoken: "" },
      { roleId: "1001", serverId: "1", game: "endfield" },
      { fetchImpl, calculateSignImpl: () => "fixed-sign" },
    );

    expect(result.ok).toBe(true);
    expect(result.outcome).toBe("success");
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://zonai.skland.com/web/v1/game/endfield/attendance");
    expect(init.method).toBe("POST");
    expect(init.body).toBe("{}");
    expect(init.headers["sk-game-role"]).toBe("3_1001_1");
    expect(init.headers.token).toBe("tok-1");
    expect(init.headers.cred).toBe("cred-1");
    expect(init.headers.dId).toBe("Btest-did");
    expect(init.headers.sign).toBe("fixed-sign");
    expect(init.headers["X-Requested-With"]).toBe("com.hypergryph.skland");
  });

  it("builds the Arknights request with gameId and bindingUid", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ code: 10001, message: "今日已签到" }),
    ) as unknown as typeof fetch;

    const result = await executeAttendance(
      makeEnv(),
      { cred: "cred-2", token: "tok-2", hytoken: "" },
      { roleId: "2002", serverId: "", game: "arknights", bindingUid: "300000001" },
      { fetchImpl, calculateSignImpl: () => "sig" },
    );

    expect(result.ok).toBe(true);
    expect(result.outcome).toBe("already_signed");
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://zonai.skland.com/api/v1/game/attendance");
    expect(JSON.parse(init.body)).toEqual({ gameId: 1, uid: "300000001" });
    expect(init.headers["sk-game-role"]).toBeUndefined();
    expect(init.headers.token).toBeUndefined();
  });

  it("fails fast for missing Arknights bindingUid", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await executeAttendance(
      makeEnv(),
      { cred: "c", token: "t", hytoken: "" },
      { roleId: "r", serverId: "", game: "arknights" },
      { fetchImpl },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.kind).toBe("bad_request");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reuses the provided dId instead of resolving a fingerprint per role", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ code: 0, message: "OK", data: {} }),
    ) as unknown as typeof fetch;
    const env = makeEnv({ SKLAND_DID: undefined });
    const result = await executeAttendance(
      env,
      { cred: "cred-3", token: "tok-3" },
      { roleId: "1001", serverId: "1", game: "endfield" },
      { fetchImpl, calculateSignImpl: () => "sig", did: "Bshared-did" },
    );
    expect(result.ok).toBe(true);
    const [, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers.dId).toBe("Bshared-did");
  });

  it("only requires cred and reports missing signing token clearly", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await executeAttendance(
      makeEnv(),
      { cred: "cred-only", token: "", hytoken: "" },
      { roleId: "1001", serverId: "1", game: "endfield" },
      { fetchImpl, did: "Bdid" },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe("session_invalid");
      expect(result.message).toContain("token");
    }
    expect(fetchImpl).not.toHaveBeenCalled();

    const missingCred = await executeAttendance(
      makeEnv(),
      { cred: "", token: "", hytoken: "" },
      { roleId: "1001", serverId: "1", game: "endfield" },
      { fetchImpl, did: "Bdid" },
    );
    expect(missingCred.ok).toBe(false);
    if (!missingCred.ok) expect(missingCred.message).toContain("cred");
  });
});

describe("callSklandApi credential refresh", () => {
  it("refreshes cred/token via hytoken on session_invalid and retries", async () => {
    const calls: Array<{ url: string; body: string }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = typeof init?.body === "string" ? init.body : "";
      calls.push({ url, body });
      if (url.endsWith("/user/oauth2/v2/grant")) {
        return jsonResponse({ status: 0, data: { code: "sk-code" } });
      }
      if (url.endsWith("/api/v1/user/auth/generate_cred_by_code")) {
        return jsonResponse({ code: 0, data: { cred: "new-cred", token: "new-token", userId: "u1" } });
      }
      if (url.endsWith("/web/v1/game/endfield/attendance")) {
        if ((init?.headers as Record<string, string>).cred === "old-cred") {
          return jsonResponse({ code: 10000, message: "请求异常" });
        }
        return jsonResponse({ code: 0, message: "OK", data: {} });
      }
      throw new Error(`unexpected url ${url}`);
    }) as unknown as typeof fetch;

    const result = await callSklandApi(makeEnv(), {
      method: "POST",
      path: "/web/v1/game/endfield/attendance",
      body: "{}",
      cred: "old-cred",
      token: "old-token",
      hytoken: "hytoken-value",
      fetchImpl,
      calculateSignImpl: () => "sig",
    });

    expect(result.ok).toBe(true);
    expect(result.cred).toBe("new-cred");
    expect(result.token).toBe("new-token");
    expect(result.refreshedCredential).toBe(true);
    expect(calls.map((call) => call.url)).toEqual([
      "https://zonai.skland.com/web/v1/game/endfield/attendance",
      "https://as.hypergryph.com/user/oauth2/v2/grant",
      "https://zonai.skland.com/api/v1/user/auth/generate_cred_by_code",
      "https://zonai.skland.com/web/v1/game/endfield/attendance",
    ]);
    expect(JSON.parse(calls[1].body)).toEqual({
      token: "hytoken-value",
      appCode: "4ca99fa6b56cc2ba",
      type: 0,
    });
    expect(JSON.parse(calls[2].body)).toEqual({ kind: 1, code: "sk-code" });
  });

  it("refreshes cred/token via hytoken on 10002 用户未登录 and retries", async () => {
    const calls: Array<{ url: string; body: string; cred?: string }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = typeof init?.body === "string" ? init.body : "";
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, body, cred: headers.cred });
      if (url.endsWith("/user/oauth2/v2/grant")) {
        return jsonResponse({ status: 0, data: { code: "sk-code" } });
      }
      if (url.endsWith("/api/v1/user/auth/generate_cred_by_code")) {
        return jsonResponse({ code: 0, data: { cred: "fresh-cred", token: "fresh-token", userId: "u1" } });
      }
      if (url.includes("/api/v1/game/endfield/card/detail")) {
        if (headers.cred === "stale-cred") {
          return jsonResponse({ code: 10002, message: "用户未登录" }, 401);
        }
        return jsonResponse({ code: 0, message: "OK", data: { detail: { base: {} } } });
      }
      throw new Error(`unexpected url ${url}`);
    }) as unknown as typeof fetch;

    const result = await callSklandApi(makeEnv(), {
      method: "GET",
      path: "/api/v1/game/endfield/card/detail",
      query: "roleId=1&serverId=1&userId=u1",
      cred: "stale-cred",
      token: "stale-token",
      hytoken: "hytoken-value",
      fetchImpl,
      calculateSignImpl: () => "sig",
    });

    expect(result.ok).toBe(true);
    expect(result.cred).toBe("fresh-cred");
    expect(result.token).toBe("fresh-token");
    expect(result.refreshedCredential).toBe(true);
    expect(calls.map((call) => call.url)).toEqual([
      "https://zonai.skland.com/api/v1/game/endfield/card/detail?roleId=1&serverId=1&userId=u1",
      "https://as.hypergryph.com/user/oauth2/v2/grant",
      "https://zonai.skland.com/api/v1/user/auth/generate_cred_by_code",
      "https://zonai.skland.com/api/v1/game/endfield/card/detail?roleId=1&serverId=1&userId=u1",
    ]);
    expect(calls[3].cred).toBe("fresh-cred");
  });

  it("does not retry bad_request failures", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ code: 10001, message: "参数错误" }),
    ) as unknown as typeof fetch;
    const result = await callSklandApi(makeEnv(), {
      method: "POST",
      path: "/api/v1/game/attendance",
      body: "{}",
      cred: "c",
      token: "t",
      fetchImpl,
      calculateSignImpl: () => "sig",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.kind).toBe("bad_request");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/http";
import { turnstilePublicConfig, verifyTurnstile } from "../src/turnstile";
import type { Env } from "../src/types";

const baseEnv = { TURNSTILE_SECRET_KEY: "secret-key", TURNSTILE_SITE_KEY: "site-key" } as Env;

afterEach(() => {
  vi.unstubAllGlobals();
});

async function expectApiError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error("expected ApiError");
}

describe("turnstile", () => {
  it("is disabled when no secret is configured", async () => {
    expect(turnstilePublicConfig({} as Env)).toEqual({ enabled: false, siteKey: "" });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(verifyTurnstile(new Request("https://example.com"), {} as Env, undefined)).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("exposes enabled state and site key", () => {
    expect(turnstilePublicConfig(baseEnv)).toEqual({ enabled: true, siteKey: "site-key" });
  });

  it("requires a token when enabled", async () => {
    const error = await expectApiError(
      verifyTurnstile(new Request("https://example.com"), baseEnv, ""),
    );
    expect(error.status).toBe(400);
    expect(error.code).toBe("TURNSTILE_REQUIRED");
  });

  it("posts to siteverify and accepts a valid token", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(String(init?.body)).toContain("secret=secret-key");
      expect(String(init?.body)).toContain("response=token-123");
      expect(String(init?.body)).toContain("remoteip=1.2.3.4");
      return new Response(JSON.stringify({ success: true, action: "login" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://example.com", { headers: { "cf-connecting-ip": "1.2.3.4" } });
    await expect(verifyTurnstile(request, baseEnv, "token-123", "login")).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects failed verification and mismatched actions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 200 })),
    );
    const failed = await expectApiError(
      verifyTurnstile(new Request("https://example.com"), baseEnv, "token"),
    );
    expect(failed.status).toBe(403);
    expect(failed.code).toBe("TURNSTILE_FAILED");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ success: true, action: "register" }), { status: 200 }),
      ),
    );
    const mismatch = await expectApiError(
      verifyTurnstile(new Request("https://example.com"), baseEnv, "token", "login"),
    );
    expect(mismatch.code).toBe("TURNSTILE_FAILED");
  });

  it("returns TURNSTILE_UNAVAILABLE when siteverify is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 500 })));
    const error = await expectApiError(
      verifyTurnstile(new Request("https://example.com"), baseEnv, "token"),
    );
    expect(error.status).toBe(503);
    expect(error.code).toBe("TURNSTILE_UNAVAILABLE");
  });
});

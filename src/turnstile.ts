import { ApiError } from "./http";
import type { Env } from "./types";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface TurnstilePublicConfig {
  enabled: boolean;
  siteKey: string;
}

interface SiteverifyResult {
  success?: boolean;
  "error-codes"?: string[];
  action?: string;
  hostname?: string;
}

export function turnstilePublicConfig(env: Env): TurnstilePublicConfig {
  const secret = env.TURNSTILE_SECRET_KEY?.trim() ?? "";
  const siteKey = env.TURNSTILE_SITE_KEY?.trim() ?? "";
  return { enabled: secret.length > 0, siteKey };
}

export async function verifyTurnstile(
  request: Request,
  env: Env,
  token: unknown,
  expectedAction?: string,
): Promise<void> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return;

  const responseToken = typeof token === "string" ? token.trim() : "";
  if (!responseToken) {
    throw new ApiError(400, "TURNSTILE_REQUIRED", "请完成人机验证（Turnstile）后再提交");
  }

  const form = new URLSearchParams({ secret, response: responseToken });
  const remoteIp = request.headers.get("cf-connecting-ip")?.trim();
  if (remoteIp) form.set("remoteip", remoteIp);

  let result: SiteverifyResult;
  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    result = (await response.json()) as SiteverifyResult;
  } catch (error) {
    console.error("Turnstile siteverify failed", error);
    throw new ApiError(503, "TURNSTILE_UNAVAILABLE", "人机验证服务暂时不可用，请稍后重试");
  }

  if (!result.success) {
    throw new ApiError(403, "TURNSTILE_FAILED", "人机验证未通过，请重试");
  }
  if (expectedAction && result.action && result.action !== expectedAction) {
    throw new ApiError(403, "TURNSTILE_FAILED", "人机验证动作不匹配，请重试");
  }
}

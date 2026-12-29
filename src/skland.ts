import { hmacSha256Hex, md5Hex } from "./crypto";
import { getDid } from "./fingerprint";
import { sanitizeMessage, sleep } from "./time";
import type { Env, Game } from "./types";

export const SESSION_INVALID_CODE = 10000;
/** 森空岛业务码 10002：`用户未登录`，通常表示 cred/token 已过期或与当前会话不匹配。 */
export const LOGIN_REQUIRED_CODE = 10002;
export const ATTENDANCE_ALREADY_SIGNED_CODE = 10001;
export const BAD_REQUEST_CODE = 10001;
export const CLOCK_SKEW_THRESHOLD_SECONDS = 180;

export type FailureKind =
  | "bad_request"
  | "session_invalid"
  | "signature"
  | "clock_skew"
  | "auth"
  | "server"
  | "network"
  | "parse"
  | "fingerprint"
  | "unknown";

export interface SklandCallSuccess {
  ok: true;
  outcome: "success" | "already_signed";
  code: number;
  message: string;
  data: unknown;
  cred: string;
  token: string;
  refreshedCredential: boolean;
}

export interface SklandCallFailure {
  ok: false;
  outcome: "failed";
  code: number;
  message: string;
  kind: FailureKind;
  cred: string;
  token: string;
  refreshedCredential: boolean;
}

export type SklandCallResult = SklandCallSuccess | SklandCallFailure;

export function isBenignBusinessError(code: number, message: string): boolean {
  if (code === 0) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("重复签到") ||
    lower.includes("已签到") ||
    lower.includes("已经签到") ||
    lower.includes("already signed") ||
    (code === ATTENDANCE_ALREADY_SIGNED_CODE && lower.includes("签到"))
  );
}

export function isBadRequestError(code: number, message: string): boolean {
  if (code === 0 || isBenignBusinessError(code, message)) return false;
  const lower = message.toLowerCase();
  return (
    code === BAD_REQUEST_CODE ||
    lower.includes("参数错误") ||
    lower.includes("参数不合法") ||
    lower.includes("参数非法") ||
    lower.includes("invalid parameter") ||
    lower.includes("invalid argument") ||
    lower.includes("bad request")
  );
}

export function isSessionInvalid(code: number, message: string): boolean {
  if (code === 0) return false;
  if (isBenignBusinessError(code, message) || isBadRequestError(code, message)) return false;
  const lower = message.toLowerCase();
  // 2026-12 线上实测：过期 cred 调游戏数据接口会返回 HTTP 401 + code=10002「用户未登录」，
  // 而不是 10000「请求异常」。两者都必须视为会话失效，才能触发 hytoken 换 cred 并重试。
  const loginRequired =
    code === LOGIN_REQUIRED_CODE &&
    (message.includes("登录") || lower.includes("login") || lower.includes("not logged"));
  return (
    code === SESSION_INVALID_CODE ||
    message.includes("请求异常") ||
    lower.includes("unauthorized") ||
    loginRequired
  );
}

export function classifyBusinessError(
  code: number,
  message: string,
  clockSkewSeconds: number | null = null,
): FailureKind {
  const lower = message.toLowerCase();
  if (clockSkewSeconds !== null && Math.abs(clockSkewSeconds) >= CLOCK_SKEW_THRESHOLD_SECONDS) {
    return "clock_skew";
  }
  if (isBadRequestError(code, message)) return "bad_request";
  if (isSessionInvalid(code, message)) return "session_invalid";
  if (lower.includes("数美") || lower.includes("deviceprofile") || lower.includes("device_id")) {
    return "fingerprint";
  }
  if (
    lower.includes("sign") ||
    lower.includes("timestamp") ||
    lower.includes("expire") ||
    lower.includes("过期") ||
    lower.includes("签名") ||
    lower.includes("时间")
  ) {
    return "signature";
  }
  if (
    code === 401 ||
    code === 403 ||
    code === 10001 ||
    code === 10002 ||
    lower.includes("cred") ||
    lower.includes("token") ||
    lower.includes("auth") ||
    lower.includes("登录") ||
    lower.includes("认证")
  ) {
    return "auth";
  }
  if (code >= 500 || code === -1) return "server";
  return "unknown";
}

export function calculateSign(
  path: string,
  signInput: string,
  ts: string,
  did: string,
  token: string,
): string {
  const headerJson = `{"platform":"1","timestamp":"${ts}","dId":"${did}","vName":"1.45.1"}`;
  const raw = `${path}${signInput}${ts}${headerJson}`;
  return md5Hex(hmacSha256Hex(token, raw));
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: unknown }).cause;
    if (cause instanceof Error && cause.message && !error.message.includes(cause.message)) {
      return `${error.message}: ${cause.message}`;
    }
    return error.message;
  }
  return String(error);
}

export interface RefreshResult {
  cred: string;
  token: string;
  userId: string;
}

export async function refreshCredentialByHytoken(
  hytoken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RefreshResult> {
  if (!hytoken || !hytoken.trim()) throw new Error("缺少 hytoken，无法刷新凭证");

  const grantResponse = await fetchImpl("https://as.hypergryph.com/user/oauth2/v2/grant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: hytoken,
      appCode: "4ca99fa6b56cc2ba",
      type: 0,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const grantText = await grantResponse.text();
  let grantJson: Record<string, unknown>;
  try {
    grantJson = JSON.parse(grantText) as Record<string, unknown>;
  } catch {
    throw new Error(`OAuth grant 响应解析失败: ${sanitizeMessage(grantText, 200)}`);
  }
  if (grantJson.status !== 0) {
    const msg = typeof grantJson.msg === "string" ? grantJson.msg : "Unknown error";
    throw new Error(`OAuth grant failed: ${msg}`);
  }
  const grantData = grantJson.data as Record<string, unknown> | undefined;
  const skCode = grantData?.code;
  if (typeof skCode !== "string" || !skCode) {
    throw new Error("OAuth grant 响应缺少 data.code");
  }

  const credResponse = await fetchImpl(
    "https://zonai.skland.com/api/v1/user/auth/generate_cred_by_code",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: 1, code: skCode }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  const credText = await credResponse.text();
  let credJson: Record<string, unknown>;
  try {
    credJson = JSON.parse(credText) as Record<string, unknown>;
  } catch {
    throw new Error(`Generate cred 响应解析失败: ${sanitizeMessage(credText, 200)}`);
  }
  if (credJson.code !== 0) {
    const msg = typeof credJson.message === "string" ? credJson.message : "Unknown error";
    throw new Error(`Generate cred failed: ${msg}`);
  }
  const credData = credJson.data as Record<string, unknown> | undefined;
  const cred = credData?.cred;
  const token = credData?.token;
  const userId = credData?.userId;
  if (typeof cred !== "string" || !cred || typeof token !== "string" || !token) {
    throw new Error("Generate cred 响应缺少 cred/token");
  }
  return { cred, token, userId: typeof userId === "string" ? userId : "" };
}

export interface SklandCallInput {
  method: "GET" | "POST";
  path: string;
  query?: string;
  body?: string;
  cred: string;
  token: string;
  hytoken?: string;
  /** 预先获取的 dId；同一签到任务内复用同一个 dId，避免每个角色重复请求设备指纹。 */
  did?: string;
  extraHeaders?: Record<string, string>;
  fetchImpl?: typeof fetch;
  calculateSignImpl?: typeof calculateSign;
}

export async function callSklandApi(
  env: Env,
  input: SklandCallInput,
): Promise<SklandCallResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const signImpl = input.calculateSignImpl ?? calculateSign;

  let cred = input.cred;
  let token = input.token;
  let did = input.did?.trim() ?? "";
  let refreshedCredential = false;
  let credRefreshed = false;
  let didRotated = false;
  let needDidRefresh = false;
  let transportRetried = false;
  let parseRetried = false;
  let serverRetried = false;
  let lastFailure: SklandCallFailure | null = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (!did || needDidRefresh) {
      try {
        did = await getDid(env, {
          refresh: needDidRefresh,
          fetchImpl: input.fetchImpl,
        });
        needDidRefresh = false;
      } catch (error) {
        return {
          ok: false,
          outcome: "failed",
          code: -1,
          message: `设备指纹获取失败: ${sanitizeMessage(describeError(error), 300)}`,
          kind: "fingerprint",
          cred,
          token,
          refreshedCredential,
        };
      }
    }

    const ts = Math.floor(Date.now() / 1000).toString();
    const signInput = input.method === "GET" ? (input.query ?? "") : (input.body ?? "");
    const sign = signImpl(input.path, signInput, ts, did, token);
    const url =
      input.method === "GET" && input.query
        ? `https://zonai.skland.com${input.path}?${input.query}`
        : `https://zonai.skland.com${input.path}`;

    const headers: Record<string, string> = {
      cred,
      dId: did,
      sign,
      timestamp: ts,
      platform: "1",
      vName: "1.45.1",
      "Content-Type": "application/json",
      Origin: "https://game.skland.com",
      Referer: "https://game.skland.com/",
      "X-Requested-With": "com.hypergryph.skland",
      "User-Agent":
        "Mozilla/5.0 (Linux; Android 12; PHY110 Build/V417IR; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/110.0.5481.154 Safari/537.36; SKLand/1.54.0",
    };
    if (input.extraHeaders) {
      for (const [key, value] of Object.entries(input.extraHeaders)) {
        headers[key] = key.toLowerCase() === "token" ? token : value;
      }
    }

    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: input.method,
        headers,
        body: input.method === "POST" ? (input.body ?? "") : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      const message = `网络请求失败: ${sanitizeMessage(describeError(error), 300)}`;
      const failure: SklandCallFailure = {
        ok: false,
        outcome: "failed",
        code: -1,
        message,
        kind: "network",
        cred,
        token,
        refreshedCredential,
      };
      lastFailure = failure;
      if (!transportRetried) {
        transportRetried = true;
        await sleep(500);
        continue;
      }
      return failure;
    }

    let clockSkewSeconds: number | null = null;
    const dateHeader = response.headers.get("date");
    if (dateHeader) {
      const parsed = Date.parse(dateHeader);
      if (!Number.isNaN(parsed)) {
        clockSkewSeconds = Math.round((Date.now() - parsed) / 1000);
      }
    }

    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      lastFailure = {
        ok: false,
        outcome: "failed",
        code: -1,
        message: `读取响应失败: ${sanitizeMessage(describeError(error), 200)}`,
        kind: "network",
        cred,
        token,
        refreshedCredential,
      };
      continue;
    }

    let jsonValue: unknown;
    try {
      jsonValue = JSON.parse(text);
    } catch {
      const message = `响应解析失败: ${sanitizeMessage(text, 200)}`;
      const failure: SklandCallFailure = {
        ok: false,
        outcome: "failed",
        code: -1,
        message,
        kind: "parse",
        cred,
        token,
        refreshedCredential,
      };
      lastFailure = failure;
      if (!parseRetried) {
        parseRetried = true;
        continue;
      }
      return failure;
    }

    if (!jsonValue || typeof jsonValue !== "object" || Array.isArray(jsonValue)) {
      return {
        ok: false,
        outcome: "failed",
        code: -1,
        message: "响应格式异常: 非 JSON 对象",
        kind: "parse",
        cred,
        token,
        refreshedCredential,
      };
    }
    const json = jsonValue as Record<string, unknown>;
    const code = typeof json.code === "number" ? json.code : -1;
    const message = typeof json.message === "string" ? json.message : "unknown";

    if (code === 0) {
      return {
        ok: true,
        outcome: "success",
        code,
        message,
        data: json.data,
        cred,
        token,
        refreshedCredential,
      };
    }
    if (isBenignBusinessError(code, message)) {
      return {
        ok: true,
        outcome: "already_signed",
        code,
        message: message || "今日已签到",
        data: json.data,
        cred,
        token,
        refreshedCredential,
      };
    }

    const kind = classifyBusinessError(code, message, clockSkewSeconds);
    const formattedMessage = `API error: code=${code}, message=${message}`;
    lastFailure = {
      ok: false,
      outcome: "failed",
      code,
      message: formattedMessage,
      kind,
      cred,
      token,
      refreshedCredential,
    };

    if (kind === "bad_request") return lastFailure;

    if (kind === "session_invalid" || kind === "auth") {
      if (!credRefreshed && input.hytoken) {
        try {
          const refreshed = await refreshCredentialByHytoken(input.hytoken, fetchImpl);
          cred = refreshed.cred;
          token = refreshed.token;
          credRefreshed = true;
          refreshedCredential = true;
          continue;
        } catch (error) {
          return {
            ...lastFailure,
            message: `${formattedMessage}; 凭证刷新失败: ${sanitizeMessage(describeError(error), 200)}`,
          };
        }
      }
      if (!input.hytoken && !credRefreshed) {
        return {
          ...lastFailure,
          message: `${formattedMessage}; 缺少 hytoken，无法刷新凭证`,
        };
      }
      return lastFailure;
    }

    if (kind === "signature" || kind === "clock_skew") {
      if (!didRotated && !env.SKLAND_DID) {
        didRotated = true;
        needDidRefresh = true;
        continue;
      }
      return lastFailure;
    }

    if (kind === "server" && !serverRetried) {
      serverRetried = true;
      await sleep(500);
      continue;
    }

    return lastFailure;
  }

  return (
    lastFailure ?? {
      ok: false,
      outcome: "failed",
      code: -1,
      message: "Unknown error in callSklandApi",
      kind: "unknown",
      cred,
      token,
      refreshedCredential,
    }
  );
}

export interface AttendanceRoleInput {
  roleId: string;
  serverId: string;
  game: Game;
  bindingUid?: string;
}

export interface AttendanceAccountInput {
  cred: string;
  token: string;
  hytoken?: string;
}

export async function executeAttendance(
  env: Env,
  account: AttendanceAccountInput,
  role: AttendanceRoleInput,
  options: {
    fetchImpl?: typeof fetch;
    calculateSignImpl?: typeof calculateSign;
    /** 同一签到任务共享的 dId；传入后不再为每个角色单独获取设备指纹。 */
    did?: string;
  } = {},
): Promise<SklandCallResult> {
  let cred = account.cred;
  let token = account.token;
  let refreshedCredential = false;

  // 只需要 cred 作为主凭据；token 是签名密钥，缺失时尝试用 hytoken 一并刷新。
  if ((!cred || !token) && account.hytoken) {
    try {
      const refreshed = await refreshCredentialByHytoken(account.hytoken, options.fetchImpl);
      cred = refreshed.cred;
      token = refreshed.token;
      refreshedCredential = true;
    } catch (error) {
      return {
        ok: false,
        outcome: "failed",
        code: -1,
        message: `凭证缺失且刷新失败: ${sanitizeMessage(describeError(error), 200)}`,
        kind: "session_invalid",
        cred,
        token,
        refreshedCredential,
      };
    }
  }
  if (!cred) {
    return {
      ok: false,
      outcome: "failed",
      code: -1,
      message: "缺少 cred，且没有可用的 hytoken",
      kind: "session_invalid",
      cred,
      token,
      refreshedCredential,
    };
  }
  if (!token) {
    return {
      ok: false,
      outcome: "failed",
      code: -1,
      message: "缺少签名 token，且没有可用的 hytoken 刷新",
      kind: "session_invalid",
      cred,
      token,
      refreshedCredential,
    };
  }

  if (role.game === "endfield") {
    return callSklandApi(env, {
      method: "POST",
      path: "/web/v1/game/endfield/attendance",
      body: "{}",
      cred,
      token,
      hytoken: account.hytoken,
      did: options.did,
      extraHeaders: {
        "sk-game-role": `3_${role.roleId}_${role.serverId}`,
        token,
      },
      fetchImpl: options.fetchImpl,
      calculateSignImpl: options.calculateSignImpl,
    });
  }

  const uid = (role.bindingUid ?? "").trim();
  if (!uid) {
    return {
      ok: false,
      outcome: "failed",
      code: -1,
      message: "缺少明日方舟绑定 UID (bindingUid)",
      kind: "bad_request",
      cred,
      token,
      refreshedCredential,
    };
  }

  return callSklandApi(env, {
    method: "POST",
    path: "/api/v1/game/attendance",
    body: JSON.stringify({ gameId: 1, uid }),
    cred,
    token,
    hytoken: account.hytoken,
    did: options.did,
    fetchImpl: options.fetchImpl,
    calculateSignImpl: options.calculateSignImpl,
  });
}

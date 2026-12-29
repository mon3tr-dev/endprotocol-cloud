import { api, formatApiError } from "../api";
import type { Game, GameDataResponse, GameDataSessionResponse } from "../types";
import { getBrowserDid } from "./deviceDid";
import { md5Hex } from "./md5";

/**
 * 浏览器端森空岛客户端。
 *
 * 游戏数据（终末地 card/detail、明日方舟 player/info）、账号头像（/web/v1/user）与设备指纹
 * dId 全部由浏览器直接向 `zonai.skland.com` / `fp-it.portal101.cn` 拉取；Cloudflare Worker
 * 不请求任何游戏数据，只验证登录态并下发账号凭据（cred/token）；凭据失效时由 Worker 用
 * hytoken 做纯 OAuth 换票后返回新凭据（该步不涉及游戏数据）。
 *
 * 签名算法与 Worker 端 `src/skland.ts` 保持一致：
 * `md5(hmacSha256(token, path + signInput + timestamp + headerJson))`。
 */

const SKLAND_BASE = "https://zonai.skland.com";
export const GAME_DATA_CACHE_TTL_MS = 5 * 60 * 1000;

type FailureKind =
  | "bad_request"
  | "session_invalid"
  | "signature"
  | "auth"
  | "server"
  | "network"
  | "parse"
  | "fingerprint"
  | "unknown";

export class SklandDataError extends Error {
  readonly code: number;
  readonly kind: FailureKind;

  constructor(message: string, code: number, kind: FailureKind) {
    super(message);
    this.name = "SklandDataError";
    this.code = code;
    this.kind = kind;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function sanitizeText(value: string, maxLength = 200): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, maxLength);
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

/* ------------------------------ 签名 ------------------------------ */

async function hmacSha256Hex(key: string, data: string): Promise<string> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function calculateSign(
  path: string,
  signInput: string,
  timestamp: string,
  did: string,
  token: string,
): Promise<string> {
  const headerJson = `{"platform":"1","timestamp":"${timestamp}","dId":"${did}","vName":"1.45.1"}`;
  const raw = `${path}${signInput}${timestamp}${headerJson}`;
  return md5Hex(await hmacSha256Hex(token, raw));
}

/* --------------------------- 错误分类（同 Worker） --------------------------- */

function isBenignBusinessError(code: number, message: string): boolean {
  if (code === 0) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("重复签到") ||
    lower.includes("已签到") ||
    lower.includes("已经签到") ||
    lower.includes("already signed") ||
    (code === 10001 && lower.includes("签到"))
  );
}

function isBadRequestError(code: number, message: string): boolean {
  if (code === 0 || isBenignBusinessError(code, message)) return false;
  const lower = message.toLowerCase();
  return (
    code === 10001 ||
    lower.includes("参数错误") ||
    lower.includes("参数不合法") ||
    lower.includes("参数非法") ||
    lower.includes("invalid parameter") ||
    lower.includes("invalid argument") ||
    lower.includes("bad request")
  );
}

function isSessionInvalidError(code: number, message: string): boolean {
  if (code === 0) return false;
  if (isBenignBusinessError(code, message) || isBadRequestError(code, message)) return false;
  const lower = message.toLowerCase();
  // 过期 cred 实测返回 HTTP 401 + code=10002「用户未登录」；与 10000「请求异常」一样需要刷新凭据。
  const loginRequired =
    code === 10002 && (message.includes("登录") || lower.includes("login") || lower.includes("not logged"));
  return (
    code === 10000 ||
    message.includes("请求异常") ||
    lower.includes("unauthorized") ||
    loginRequired
  );
}

function classifyBusinessError(code: number, message: string): FailureKind {
  const lower = message.toLowerCase();
  if (isBadRequestError(code, message)) return "bad_request";
  if (isSessionInvalidError(code, message)) return "session_invalid";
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

/* ------------------------------ 请求核心 ------------------------------ */

async function callSkland(
  roleKey: string,
  path: string,
  query: string | undefined,
  session: GameDataSessionResponse,
): Promise<unknown> {
  let cred = session.account.cred;
  let token = session.account.token;
  let did: string;
  try {
    did = await getBrowserDid();
  } catch (error) {
    throw new SklandDataError(
      `设备指纹获取失败: ${sanitizeText(describeError(error), 300)}`,
      -1,
      "fingerprint",
    );
  }
  let credRefreshed = false;
  let didRefreshed = false;
  let transportRetried = false;
  let parseRetried = false;
  let serverRetried = false;
  let lastError: SklandDataError | null = null;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const sign = await calculateSign(path, query ?? "", timestamp, did, token);
    const url = query ? `${SKLAND_BASE}${path}?${query}` : `${SKLAND_BASE}${path}`;

    let response: Response;
    try {
      // 注意：浏览器禁止脚本设置 Origin / Referer / User-Agent / X-Requested-With，
      // 且 zonai.skland.com 的 CORS 预检白名单不含 X-Requested-With，这里只发送签名必需头。
      response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          cred,
          dId: did,
          sign,
          timestamp,
          platform: "1",
          vName: "1.45.1",
        },
      });
    } catch (error) {
      lastError = new SklandDataError(`网络请求失败: ${sanitizeText(describeError(error), 300)}`, -1, "network");
      if (!transportRetried) {
        transportRetried = true;
        await sleep(500);
        continue;
      }
      throw lastError;
    }

    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      lastError = new SklandDataError(`读取响应失败: ${sanitizeText(describeError(error), 200)}`, -1, "network");
      if (!parseRetried) {
        parseRetried = true;
        continue;
      }
      throw lastError;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      lastError = new SklandDataError(`响应解析失败: ${sanitizeText(text, 200)}`, -1, "parse");
      if (!parseRetried) {
        parseRetried = true;
        continue;
      }
      throw lastError;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new SklandDataError("响应格式异常: 非 JSON 对象", -1, "parse");
    }

    const record = parsed as Record<string, unknown>;
    const code = typeof record.code === "number" ? record.code : -1;
    const message = typeof record.message === "string" ? record.message : "unknown";
    if (code === 0) return record.data;
    if (isBenignBusinessError(code, message)) return record.data;

    const kind = classifyBusinessError(code, message);
    const formatted = `API error: code=${code}, message=${message}`;
    lastError = new SklandDataError(formatted, code, kind);
    if (kind === "bad_request") throw lastError;

    if (kind === "session_invalid" || kind === "auth") {
      if (!credRefreshed) {
        credRefreshed = true;
        try {
          const refreshed = await api.refreshGameDataCredential(roleKey);
          cred = refreshed.account.cred;
          token = refreshed.account.token;
          continue;
        } catch (error) {
          throw new SklandDataError(
            `${formatted}；凭证刷新失败: ${formatApiError(error)}`,
            code,
            kind,
          );
        }
      }
      throw lastError;
    }

    if (kind === "signature" || kind === "fingerprint") {
      if (!didRefreshed) {
        didRefreshed = true;
        try {
          did = await getBrowserDid(true);
          continue;
        } catch (error) {
          throw new SklandDataError(
            `${formatted}；设备指纹刷新失败: ${sanitizeText(describeError(error), 300)}`,
            code,
            kind,
          );
        }
      }
      throw lastError;
    }

    if (kind === "server" && !serverRetried) {
      serverRetried = true;
      await sleep(500);
      continue;
    }
    throw lastError;
  }

  throw lastError ?? new SklandDataError("请求未完成", -1, "unknown");
}

/* ------------------------------ 头像缓存 ------------------------------ */

// v2：旧键曾缓存过被游戏内头像污染的账号头像，升级后忽略旧值重新解析。
const AVATAR_CACHE_KEY = "ep-cloud-avatar-map-v2";
// 角色专属头像（终末地 base.avatarUrl / 明日方舟 status.avatar.url），按 roleKey 缓存。
const ROLE_AVATAR_CACHE_KEY = "ep-cloud-role-avatar-map";

function readJsonMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

function writeJsonMapEntry(key: string, id: string, value: string): void {
  try {
    const all = readJsonMap(key);
    if (all[id] === value) return;
    all[id] = value;
    localStorage.setItem(key, JSON.stringify(all));
  } catch {
    // localStorage 不可用（隐私模式/配额）时忽略，仅本轮内存中生效。
  }
}

/** 森空岛账号头像（`/web/v1/user` 的 `user.avatar`，bbs.hycdn.cn/asset/avatar/…）。 */
export function getCachedAvatarUrl(accountUserId: string): string | null {
  const value = readJsonMap(AVATAR_CACHE_KEY)[accountUserId];
  return typeof value === "string" && value ? value : null;
}

export function cacheAvatarUrl(accountUserId: string, avatar: string): void {
  writeJsonMapEntry(AVATAR_CACHE_KEY, accountUserId, avatar);
}

/** 角色专属头像（由该角色自己的游戏数据解析：终末地游戏内头像 / 明日方舟助理头像）。 */
export function getCachedRoleAvatarUrl(roleKey: string): string | null {
  const value = readJsonMap(ROLE_AVATAR_CACHE_KEY)[roleKey];
  return typeof value === "string" && value ? value : null;
}

export function cacheRoleAvatarUrl(roleKey: string, avatar: string): void {
  writeJsonMapEntry(ROLE_AVATAR_CACHE_KEY, roleKey, avatar);
}

/**
 * 从游戏数据中解析**该角色自己的头像**（与本地客户端角色列表一致）：
 * - 终末地：`card/detail` 的 `detail.base.avatarUrl`（游戏内头像，bbs.hycdn.cn/image/…）；
 * - 明日方舟：`player/info` 的 `status.avatar.url`（助理干员头像）。
 * 这不是账号头像，不能写到账号级字段，否则不同游戏的角色会互相串头像。
 */
function extractRoleAvatarFromGameData(game: Game, data: Record<string, unknown>): string | null {
  if (game === "endfield") {
    const detail = data.detail as { base?: { avatarUrl?: unknown } } | undefined;
    const avatar = detail?.base?.avatarUrl;
    return typeof avatar === "string" && avatar.trim() ? avatar.trim() : null;
  }
  const status = data.status as { avatar?: { url?: unknown } } | undefined;
  const avatar = status?.avatar?.url;
  return typeof avatar === "string" && avatar.trim() ? avatar.trim() : null;
}

/* ------------------------------ 对外接口 ------------------------------ */

const responseCache = new Map<string, { response: GameDataResponse; storedAt: number }>();
const gameDataInflight = new Map<string, Promise<GameDataResponse>>();
const avatarInflight = new Map<string, Promise<string | null>>();
const roleAvatarInflight = new Map<string, Promise<string | null>>();

/** 取会话凭据；缺少 cred/token 时让 Worker 用 hytoken 换新凭据（纯 OAuth 换票，不拉取数据）。 */
async function resolveSession(roleKey: string): Promise<GameDataSessionResponse> {
  const session = await api.getGameDataSession(roleKey);
  if (session.account.cred && session.account.token) return session;
  const refreshed = await api.refreshGameDataCredential(roleKey);
  return { ...session, account: refreshed.account };
}

export async function fetchGameData(
  roleKey: string,
  forceRefresh = false,
): Promise<GameDataResponse> {
  if (!roleKey) throw new SklandDataError("缺少角色标识", -1, "bad_request");

  if (!forceRefresh) {
    const cached = responseCache.get(roleKey);
    if (cached && Date.now() - cached.storedAt < GAME_DATA_CACHE_TTL_MS) {
      return { ...cached.response, cached: true };
    }
    const pending = gameDataInflight.get(roleKey);
    if (pending) return pending;
  }

  async function run(): Promise<GameDataResponse> {
    const session = await resolveSession(roleKey);
    const role = session.role;
    let path: string;
    let query: string | undefined;
    if (role.game === "endfield") {
      path = "/api/v1/game/endfield/card/detail";
      query = `roleId=${role.roleId}&serverId=${role.serverId}&userId=${session.account.userId}`;
    } else {
      const uid = (role.bindingUid ?? "").trim();
      if (!uid) {
        throw new SklandDataError("缺少明日方舟绑定 UID，请重新在客户端绑定角色", -1, "bad_request");
      }
      path = "/api/v1/game/player/info";
      query = `uid=${uid}`;
    }

    const data = await callSkland(roleKey, path, query, session);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new SklandDataError("上游未返回有效数据", -1, "parse");
    }
    const record = data as Record<string, unknown>;
    const response: GameDataResponse = {
      role: {
        key: role.key,
        roleId: role.roleId,
        game: role.game,
        serverId: role.serverId,
        nickname: role.nickname,
        level: role.level,
        accountUserId: role.accountUserId,
      },
      fetchedAt: new Date().toISOString(),
      cached: false,
      data: record,
    };
    responseCache.set(roleKey, { response, storedAt: Date.now() });
    // 只回写该角色自己的头像（按 roleKey），不触碰账号头像，也不影响同账号的其它角色。
    const avatar = extractRoleAvatarFromGameData(role.game, record);
    if (avatar && getCachedRoleAvatarUrl(role.key) !== avatar) {
      cacheRoleAvatarUrl(role.key, avatar);
      void api.updateRoleAvatar(role.key, avatar).catch(() => undefined);
    }
    return response;
  }

  let task: Promise<GameDataResponse>;
  task = run().finally(() => {
    if (gameDataInflight.get(roleKey) === task) gameDataInflight.delete(roleKey);
  });
  gameDataInflight.set(roleKey, task);
  return task;
}

/**
 * 浏览器端补全单个角色的游戏内头像（与本地客户端角色列表一致，不使用森空岛账号头像）。
 *
 * 复用 `fetchGameData` 直连上游并提取角色专属头像（终末地 `detail.base.avatarUrl`、
 * 明日方舟 `status.avatar.url`），写入本地缓存并回写 `role_index.avatar`。
 * 角色页在缺少角色头像时逐个调用；失败返回 `null`，页面显示首字母占位。
 */
export async function resolveRoleAvatar(roleKey: string): Promise<string | null> {
  if (!roleKey) return null;
  const cached = getCachedRoleAvatarUrl(roleKey);
  if (cached) return cached;
  const existing = roleAvatarInflight.get(roleKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const response = await fetchGameData(roleKey);
      const avatar = extractRoleAvatarFromGameData(response.role.game, response.data);
      if (!avatar) return null;
      if (getCachedRoleAvatarUrl(roleKey) !== avatar) {
        cacheRoleAvatarUrl(roleKey, avatar);
        void api.updateRoleAvatar(roleKey, avatar).catch(() => undefined);
      }
      return avatar;
    } catch {
      return null;
    } finally {
      roleAvatarInflight.delete(roleKey);
    }
  })();
  roleAvatarInflight.set(roleKey, task);
  return task;
}

/**
 * 浏览器端拉取终末地 Wiki 目录（`/web/v1/wiki/item/catalog`），供抽卡分析解析六星头像。
 * 服务端不参与请求；调用方应做好缓存，避免重复拉取这份较大的目录。
 */
export async function fetchWikiCatalog(roleKey: string): Promise<unknown> {
  const session = await resolveSession(roleKey);
  return callSkland(roleKey, "/web/v1/wiki/item/catalog", "typeMainId=1&onlyOnline=true", session);
}

/** 通过 `/web/v1/user` 解析账号头像 URL（仅用于账号级展示，不参与角色头像）。 */
export async function fetchSklandUserAvatar(roleKey: string): Promise<string | null> {
  const session = await resolveSession(roleKey);
  const data = await callSkland(roleKey, "/web/v1/user", undefined, session);
  const record = data as { user?: { avatar?: unknown } } | null;
  const avatar = record?.user?.avatar;
  return typeof avatar === "string" && avatar.trim() ? avatar.trim() : null;
}

export async function resolveAccountAvatar(
  roleKey: string,
  accountUserId: string,
): Promise<string | null> {
  const cached = getCachedAvatarUrl(accountUserId);
  if (cached) return cached;
  const existing = avatarInflight.get(accountUserId);
  if (existing) return existing;

  const task = (async () => {
    try {
      const avatar = await fetchSklandUserAvatar(roleKey);
      if (!avatar) return null;
      cacheAvatarUrl(accountUserId, avatar);
      void api.updateAccountAvatar(accountUserId, avatar).catch(() => undefined);
      return avatar;
    } catch {
      return null;
    } finally {
      avatarInflight.delete(accountUserId);
    }
  })();
  avatarInflight.set(accountUserId, task);
  return task;
}

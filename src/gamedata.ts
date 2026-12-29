import { authenticate, validationError } from "./auth";
import { readProfile, roleKey, writeProfile } from "./db";
import { ApiError, jsonResponse, readJsonBody, requireMethod } from "./http";
import { normalizeAvatarUrl } from "./profile";
import { refreshCredentialByHytoken } from "./skland";
import { sanitizeMessage } from "./time";
import type {
  CloudAccount,
  CloudProfile,
  Env,
  RoleIndexRow,
  UploadedRole,
} from "./types";

/** 浏览器端游戏数据缓存时长，与前端本地缓存保持一致。 */
export const GAME_DATA_CACHE_TTL_MS = 5 * 60 * 1000;

function credentialStatusOf(account: CloudAccount | undefined): "ready" | "refreshable" | "missing" {
  if (!account) return "missing";
  if (account.cred && account.token) return "ready";
  if (account.hytoken) return "refreshable";
  return "missing";
}

function decodePathParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function findAccountRole(
  profile: CloudProfile,
  row: RoleIndexRow,
): { account: CloudAccount; role: UploadedRole } | null {
  const preferred = profile.accounts.find((account) => account.userId === row.account_user_id);
  const candidates = preferred ? [preferred, ...profile.accounts.filter((a) => a !== preferred)] : profile.accounts;
  const key = row.role_key;
  for (const account of candidates) {
    const role = account.roles.find((item) => roleKey(item.game, item.roleId) === key);
    if (role) return { account, role };
  }
  return null;
}

async function loadProfile(env: Env, userId: string): Promise<CloudProfile> {
  let profile: CloudProfile | null = null;
  try {
    profile = await readProfile(env, userId);
  } catch (error) {
    throw new ApiError(
      500,
      "DATA_CORRUPTED",
      `云端数据文件无法解析: ${sanitizeMessage(error, 160)}`,
    );
  }
  if (!profile) {
    throw new ApiError(409, "DATA_NOT_UPLOADED", "云端数据不存在，请重新在客户端上传");
  }
  return profile;
}

export interface RoleContext {
  row: RoleIndexRow;
  profile: CloudProfile;
  account: CloudAccount;
  role: UploadedRole;
}

export async function resolveRoleContext(
  env: Env,
  userId: string,
  roleParam: string,
): Promise<RoleContext> {
  const key = decodePathParam(roleParam);
  if (!key) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在");

  const row = await env.DB.prepare(
    "SELECT * FROM role_index WHERE user_id = ? AND role_key = ?",
  )
    .bind(userId, key)
    .first<RoleIndexRow>();
  if (!row) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在或尚未上传云端数据");

  const profile = await loadProfile(env, userId);
  const found = findAccountRole(profile, row);
  if (!found) {
    throw new ApiError(409, "CREDENTIAL_MISSING", "云端数据缺少对应账号或角色凭据，请重新上传");
  }
  return { row, profile, account: found.account, role: found.role };
}

export function roleInfoOf(row: RoleIndexRow, role: UploadedRole) {
  return {
    key: row.role_key,
    roleId: row.role_id,
    game: row.game,
    serverId: row.server_id,
    nickname: row.nickname,
    level: row.level,
    accountUserId: row.account_user_id,
    bindingUid: role.bindingUid ?? "",
  };
}

function refreshErrorMessage(error: unknown): string {
  return sanitizeMessage(error instanceof Error ? error.message : String(error), 300);
}

export async function handleGameDataRoles(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["GET"]);
  const auth = await authenticate(request, env);
  const user = auth.user;

  let profile: CloudProfile | null = null;
  try {
    profile = await readProfile(env, user.id);
  } catch (error) {
    throw new ApiError(
      500,
      "DATA_CORRUPTED",
      `云端数据文件无法解析: ${sanitizeMessage(error, 160)}`,
    );
  }
  const accountById = new Map((profile?.accounts ?? []).map((account) => [account.userId, account]));

  const rows = await env.DB.prepare(
    `SELECT * FROM role_index WHERE user_id = ?
     ORDER BY game ASC, account_user_id ASC, role_id ASC`,
  )
    .bind(user.id)
    .all<RoleIndexRow>();

  return jsonResponse({
    data: (rows.results ?? []).map((row) => {
      const accountAvatar = accountById.get(row.account_user_id)?.avatar ?? null;
      // 只返回角色自己的游戏内头像；缺失时为 null，由浏览器直连游戏数据解析后回写。
      // 账号头像（森空岛个人头像）只用于账号级展示，绝不能作为角色头像兜底；
      // 与账号头像相同的旧值视为历史污染（上一版曾把账号头像写进角色行），同样不回传。
      const roleAvatar = row.avatar && row.avatar !== accountAvatar ? row.avatar : null;
      return {
        key: row.role_key,
        roleId: row.role_id,
        game: row.game,
        serverId: row.server_id,
        nickname: row.nickname,
        level: row.level,
        accountUserId: row.account_user_id,
        avatar: roleAvatar,
        credentialStatus: credentialStatusOf(accountById.get(row.account_user_id)),
      };
    }),
    meta: {
      total: rows.results?.length ?? 0,
      hasProfile: Boolean(profile && user.data_uploaded_at),
    },
  });
}

/**
 * 浏览器端直连森空岛所需的最小会话信息：角色参数与账号 `cred`/签名 `token`。
 *
 * 该接口只读取 D1 / R2 中已有的数据，**不发起任何外呼**：Worker 只负责验证登录态并下发凭据，
 * 游戏数据、设备指纹 `dId` 与头像解析全部由浏览器直连上游完成。
 * 若 `cred`/`token` 缺失，返回空字符串，由浏览器调用 `/refresh-credential` 换取新凭据。
 */
export async function handleGameDataSession(
  request: Request,
  env: Env,
  roleParam: string,
): Promise<Response> {
  requireMethod(request, ["GET"]);
  const auth = await authenticate(request, env);
  const ctx = await resolveRoleContext(env, auth.user.id, roleParam);
  const { account } = ctx;
  if ((!account.cred || !account.token) && !account.hytoken) {
    const missing = !account.cred ? "cred" : "签名 token";
    throw new ApiError(
      409,
      "CREDENTIAL_MISSING",
      `缺少 ${missing}，且没有可用的 hytoken，请重新在客户端登录并上传数据`,
    );
  }
  return jsonResponse({
    role: roleInfoOf(ctx.row, ctx.role),
    account: {
      userId: account.userId,
      cred: account.cred ?? "",
      token: account.token ?? "",
    },
  });
}

/**
 * 浏览器直连上游收到 401/10002「用户未登录」或 10000「请求异常」、或会话缺少 `cred`/`token` 时调用：
 * 用 R2 中的 `hytoken` 换取新 `cred`/`token`，写回 profile.json 后返回给浏览器重试。
 *
 * 这是唯一的凭据签发接口（仅访问鹰角通行证 OAuth 与森空岛 cred 换取，不请求任何游戏数据），
 * 之所以保留在 Worker 是因为 `as.hypergryph.com` 未开放浏览器跨域。
 */
export async function handleGameDataCredentialRefresh(
  request: Request,
  env: Env,
  roleParam: string,
): Promise<Response> {
  requireMethod(request, ["POST"]);
  const auth = await authenticate(request, env);
  const ctx = await resolveRoleContext(env, auth.user.id, roleParam);
  const { account } = ctx;
  if (!account.hytoken) {
    throw new ApiError(
      409,
      "CREDENTIAL_MISSING",
      "缺少 hytoken，无法刷新凭据，请在 EndProtocol 客户端重新登录并上传最新云端数据",
    );
  }
  let refreshed;
  try {
    refreshed = await refreshCredentialByHytoken(account.hytoken);
  } catch (error) {
    throw new ApiError(
      502,
      "CREDENTIAL_REFRESH_FAILED",
      `凭证刷新失败: ${refreshErrorMessage(error)}`,
    );
  }
  if (refreshed.userId && refreshed.userId !== account.userId) {
    throw new ApiError(
      502,
      "CREDENTIAL_REFRESH_FAILED",
      "凭证刷新失败: 返回的账号与云端账号不一致",
    );
  }
  account.cred = refreshed.cred;
  account.token = refreshed.token;
  try {
    await writeProfile(env, auth.user.id, ctx.profile);
  } catch (error) {
    console.warn("Failed to persist refreshed credentials to R2", error);
  }
  return jsonResponse({
    account: {
      userId: account.userId,
      cred: account.cred,
      token: account.token,
    },
  });
}

function parseAvatarBody(body: Record<string, unknown>): string {
  if (typeof body.avatar !== "string" || !body.avatar.trim()) {
    throw validationError([{ field: "avatar", message: "avatar 必须是非空的 http(s) 链接" }]);
  }
  const details: Array<{ field: string; message: string }> = [];
  const avatar = normalizeAvatarUrl(body.avatar, details, "avatar");
  if (details.length > 0) throw validationError(details);
  return avatar;
}

/**
 * 浏览器端解析出**账号头像**（`/web/v1/user` 的 `data.user.avatar`，森空岛个人头像）后回写到云端，
 * 仅供账号级展示（侧栏 / 账号列表）使用。
 *
 * 注意：这里只更新账号头像（R2 `profile.accounts[].avatar`），不会写入 `role_index.avatar`；
 * 角色行头像由各角色自己的游戏数据提供（见 `handleGameDataRoleAvatar`），两者互不兜底，
 * 避免森空岛账号头像被当成角色头像，也避免游戏内头像串到其它角色上。
 */
export async function handleGameDataAccountAvatar(
  request: Request,
  env: Env,
  accountUserParam: string,
): Promise<Response> {
  requireMethod(request, ["PUT"]);
  const auth = await authenticate(request, env);
  const accountUserId = decodePathParam(accountUserParam).trim();
  if (!accountUserId) {
    throw new ApiError(404, "ACCOUNT_NOT_FOUND", "账号不存在");
  }
  const body = await readJsonBody(request, 8 * 1024);
  const avatar = parseAvatarBody(body);

  const profile = await loadProfile(env, auth.user.id);
  const account = profile.accounts.find((item) => item.userId === accountUserId);
  if (!account) {
    throw new ApiError(404, "ACCOUNT_NOT_FOUND", "账号不存在或尚未上传云端数据");
  }
  account.avatar = avatar;
  await writeProfile(env, auth.user.id, profile);

  return jsonResponse({ accountUserId, avatar });
}

/**
 * 浏览器端拉取游戏数据后，回写**单个角色**的头像到 `role_index.avatar`：
 * - 终末地：`card/detail` 的 `detail.base.avatarUrl`（游戏内头像）；
 * - 明日方舟：`player/info` 的 `status.avatar.url`（助理干员头像）。
 *
 * 只影响该 `role_key` 对应的一行，不会改动同账号下其它角色，也不会改动账号头像（R2 中的
 * `profile.accounts[].avatar` 始终是森空岛个人头像），因此不会污染 R2 配置或其它游戏角色。
 */
export async function handleGameDataRoleAvatar(
  request: Request,
  env: Env,
  roleParam: string,
): Promise<Response> {
  requireMethod(request, ["PUT"]);
  const auth = await authenticate(request, env);
  const key = decodePathParam(roleParam).trim();
  if (!key) {
    throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在");
  }
  const body = await readJsonBody(request, 8 * 1024);
  const avatar = parseAvatarBody(body);

  const row = await env.DB.prepare(
    "SELECT role_key FROM role_index WHERE user_id = ? AND role_key = ?",
  )
    .bind(auth.user.id, key)
    .first<{ role_key: string }>();
  if (!row) {
    throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在或尚未上传云端数据");
  }

  // 角色头像回写不更新 updated_at：角色列表在无签到状态时按 updated_at 排序，避免头像导致顺序跳动。
  await env.DB.prepare(
    `UPDATE role_index SET avatar = ? WHERE user_id = ? AND role_key = ?`,
  )
    .bind(avatar, auth.user.id, key)
    .run();

  return jsonResponse({ roleKey: key, avatar });
}

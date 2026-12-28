import { authenticate } from "./auth";
import { readProfile, roleKey, writeProfile } from "./db";
import { getDid } from "./fingerprint";
import { ApiError, jsonResponse, requireMethod } from "./http";
import { callSklandApi } from "./skland";
import { nowIso, sanitizeMessage } from "./time";
import type { CloudAccount, CloudProfile, Env, RoleIndexRow, UploadedRole } from "./types";

const CACHE_TTL_MS = 5 * 60 * 1000;

interface GameDataCacheFile {
  fetchedAt: string;
  data: unknown;
}

function gameDataKey(userId: string, key: string): string {
  return `users/${userId}/gamedata/${key.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
}

function credentialStatusOf(account: CloudAccount | undefined): "ready" | "refreshable" | "missing" {
  if (!account) return "missing";
  if (account.cred && account.token) return "ready";
  if (account.hytoken) return "refreshable";
  return "missing";
}

function findAccountRole(
  profile: CloudProfile,
  row: RoleIndexRow,
): { account: CloudAccount; role: UploadedRole } | null {
  const preferred = profile.accounts.find((account) => account.userId === row.account_user_id);
  const candidates = preferred ? [preferred, ...profile.accounts.filter((a) => a !== preferred)] : profile.accounts;
  for (const account of candidates) {
    const role = account.roles.find((item) => roleKey(item.game, item.roleId) === row.role_key);
    if (role) return { account, role };
  }
  return null;
}

function decodeRoleParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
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
    data: (rows.results ?? []).map((row) => ({
      key: row.role_key,
      roleId: row.role_id,
      game: row.game,
      serverId: row.server_id,
      nickname: row.nickname,
      level: row.level,
      accountUserId: row.account_user_id,
      credentialStatus: credentialStatusOf(accountById.get(row.account_user_id)),
    })),
    meta: {
      total: rows.results?.length ?? 0,
      hasProfile: Boolean(profile && user.data_uploaded_at),
    },
  });
}

export async function handleGameDataDetail(
  request: Request,
  env: Env,
  roleParam: string,
): Promise<Response> {
  requireMethod(request, ["GET"]);
  const auth = await authenticate(request, env);
  const user = auth.user;
  const url = new URL(request.url);
  const forceRefresh = url.searchParams.get("refresh") === "1";

  const key = decodeRoleParam(roleParam);
  if (!key) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在");

  const row = await env.DB.prepare(
    "SELECT * FROM role_index WHERE user_id = ? AND role_key = ?",
  )
    .bind(user.id, key)
    .first<RoleIndexRow>();
  if (!row) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在或尚未上传云端数据");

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
  if (!profile) {
    throw new ApiError(409, "DATA_NOT_UPLOADED", "云端数据不存在，请重新在客户端上传");
  }
  const found = findAccountRole(profile, row);
  if (!found) {
    throw new ApiError(409, "CREDENTIAL_MISSING", "云端数据缺少对应账号或角色凭据，请重新上传");
  }
  const { account, role } = found;

  if (!account.cred && !account.hytoken) {
    throw new ApiError(409, "CREDENTIAL_MISSING", "缺少 cred，请重新在客户端登录并上传数据");
  }
  if (!account.token && !account.hytoken) {
    throw new ApiError(409, "CREDENTIAL_MISSING", "缺少签名 token，请重新在客户端登录并上传数据");
  }

  const roleInfo = {
    key: row.role_key,
    roleId: row.role_id,
    game: row.game,
    serverId: row.server_id,
    nickname: row.nickname,
    level: row.level,
    accountUserId: row.account_user_id,
  };

  const cacheKey = gameDataKey(user.id, row.role_key);
  if (!forceRefresh) {
    try {
      const cached = await env.DATA.get(cacheKey);
      if (cached) {
        const parsed = (await cached.json()) as Partial<GameDataCacheFile>;
        const fetchedMs = parsed.fetchedAt ? Date.parse(parsed.fetchedAt) : NaN;
        if (
          typeof parsed.fetchedAt === "string" &&
          Number.isFinite(fetchedMs) &&
          Date.now() - fetchedMs < CACHE_TTL_MS &&
          parsed.data !== undefined
        ) {
          return jsonResponse({
            role: roleInfo,
            fetchedAt: parsed.fetchedAt,
            cached: true,
            data: parsed.data,
          });
        }
      }
    } catch (error) {
      console.warn("Failed to read game data cache", { key: row.role_key, error });
    }
  }

  let did: string | undefined;
  try {
    did = await getDid(env);
  } catch (error) {
    console.warn("Failed to acquire dId for game data request", {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  let result;
  if (row.game === "endfield") {
    const query = `roleId=${role.roleId}&serverId=${role.serverId}&userId=${account.userId}`;
    result = await callSklandApi(env, {
      method: "GET",
      path: "/api/v1/game/endfield/card/detail",
      query,
      cred: account.cred,
      token: account.token,
      hytoken: account.hytoken || undefined,
      did,
    });
  } else {
    const uid = (role.bindingUid ?? "").trim();
    if (!uid) {
      throw new ApiError(409, "CREDENTIAL_MISSING", "缺少明日方舟绑定 UID，请重新在客户端绑定角色");
    }
    result = await callSklandApi(env, {
      method: "GET",
      path: "/api/v1/game/player/info",
      query: `uid=${uid}`,
      cred: account.cred,
      token: account.token,
      hytoken: account.hytoken || undefined,
      did,
    });
  }

  if (!result.ok || result.data == null) {
    const reason = result.ok
      ? `上游未返回有效数据${result.message ? `: ${result.message}` : ""}`
      : result.message;
    throw new ApiError(502, "GAME_DATA_UPSTREAM_ERROR", `获取游戏数据失败: ${reason}`, [
      { field: "kind", message: result.ok ? "empty_data" : result.kind },
    ]);
  }

  if (
    result.refreshedCredential &&
    (result.cred !== account.cred || result.token !== account.token)
  ) {
    account.cred = result.cred;
    account.token = result.token;
    try {
      await writeProfile(env, user.id, profile);
    } catch (error) {
      console.warn("Failed to persist refreshed credentials to R2", error);
    }
  }

  const fetchedAt = nowIso();
  try {
    await env.DATA.put(
      cacheKey,
      JSON.stringify({ fetchedAt, data: result.data } satisfies GameDataCacheFile),
      { httpMetadata: { contentType: "application/json; charset=utf-8" } },
    );
  } catch (error) {
    console.warn("Failed to write game data cache", { key: row.role_key, error });
  }

  return jsonResponse({
    role: roleInfo,
    fetchedAt,
    cached: false,
    data: result.data,
  });
}

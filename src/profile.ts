import { authenticate, validationError } from "./auth";
import {
  audit,
  deleteR2Prefix,
  getRequiredConsentVersion,
  getUserById,
  profileKey,
  publicUser,
  readProfile,
  roleKey,
  userPrefix,
  writeProfile,
} from "./db";
import { ApiError, type ErrorDetail, jsonResponse, readJsonBody, requireMethod } from "./http";
import { nowIso, sanitizeMessage } from "./time";
import type {
  CheckinStatus,
  CloudAccount,
  CloudProfile,
  Env,
  Game,
  UploadedRole,
  UserRow,
} from "./types";

const MAX_ACCOUNTS = 50;
const MAX_ROLES = 200;
const MAX_ROLES_PER_ACCOUNT = 200;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanString(
  value: unknown,
  field: string,
  details: ErrorDetail[],
  options: { required?: boolean; max?: number; defaultValue?: string; trim?: boolean } = {},
): string {
  const { required = false, max = 256, defaultValue = "", trim = true } = options;
  if (value === undefined || value === null) {
    if (required) details.push({ field, message: "该字段不能为空" });
    return defaultValue;
  }
  if (typeof value !== "string") {
    details.push({ field, message: "必须是字符串" });
    return defaultValue;
  }
  const result = trim ? value.trim() : value;
  if (required && !result) {
    details.push({ field, message: "该字段不能为空" });
    return defaultValue;
  }
  if (result.length > max) {
    details.push({ field, message: `长度不能超过 ${max} 个字符` });
    return defaultValue;
  }
  if (CONTROL_CHARS.test(result)) {
    details.push({ field, message: "不能包含控制字符" });
    return defaultValue;
  }
  return result;
}

export interface ParsedUpload {
  accounts: CloudAccount[];
  autoSignRoleIds?: string[];
  source: CloudProfile["source"];
}

export function parseUploadPayload(body: Record<string, unknown>): ParsedUpload {
  const details: ErrorDetail[] = [];

  let autoSignRoleIds: string[] | undefined;
  if (body.autoSignRoleIds !== undefined) {
    if (
      !Array.isArray(body.autoSignRoleIds) ||
      body.autoSignRoleIds.some((id) => typeof id !== "string")
    ) {
      details.push({ field: "autoSignRoleIds", message: "必须是字符串数组" });
    } else if (body.autoSignRoleIds.length > 1000) {
      details.push({ field: "autoSignRoleIds", message: "最多包含 1000 个 roleId" });
    } else {
      autoSignRoleIds = body.autoSignRoleIds.map((id) => (id as string).trim());
    }
  }
  const autoSignSet = autoSignRoleIds ? new Set(autoSignRoleIds) : null;

  const source: CloudProfile["source"] = {
    app: "EndProtocol",
    appVersion: "",
    exportedAt: nowIso(),
  };
  if (body.source !== undefined) {
    if (!isPlainObject(body.source)) {
      details.push({ field: "source", message: "必须是对象" });
    } else {
      if (typeof body.source.app === "string") {
        source.app = sanitizeMessage(body.source.app, 60) || "EndProtocol";
      }
      if (typeof body.source.appVersion === "string") {
        source.appVersion = sanitizeMessage(body.source.appVersion, 60);
      }
      if (typeof body.source.exportedAt === "string" && body.source.exportedAt.trim()) {
        source.exportedAt = sanitizeMessage(body.source.exportedAt, 64);
      }
    }
  }

  const accounts: CloudAccount[] = [];
  const seenAccounts = new Set<string>();
  const seenRoles = new Set<string>();
  let totalRoles = 0;

  if (!Array.isArray(body.accounts)) {
    details.push({ field: "accounts", message: "必须是账号数组" });
  } else if (body.accounts.length === 0) {
    details.push({ field: "accounts", message: "至少需要上传一个账号" });
  } else if (body.accounts.length > MAX_ACCOUNTS) {
    details.push({ field: "accounts", message: `最多上传 ${MAX_ACCOUNTS} 个账号` });
  } else {
    body.accounts.forEach((rawAccount, accountIndex) => {
      const prefix = `accounts[${accountIndex}]`;
      if (!isPlainObject(rawAccount)) {
        details.push({ field: prefix, message: "账号必须是对象" });
        return;
      }

      const userId = cleanString(rawAccount.userId, `${prefix}.userId`, details, {
        required: true,
        max: 128,
      });
      if (userId) {
        if (seenAccounts.has(userId)) {
          details.push({ field: `${prefix}.userId`, message: "账号 userId 重复" });
        }
        seenAccounts.add(userId);
      }
      const nickname = cleanString(rawAccount.nickname, `${prefix}.nickname`, details, {
        max: 80,
      });
      const avatar = normalizeAvatarUrl(rawAccount.avatar, details, `${prefix}.avatar`);
      const cred = cleanString(rawAccount.cred, `${prefix}.cred`, details, { max: 8192 });
      const token = cleanString(rawAccount.token, `${prefix}.token`, details, { max: 8192 });
      const hytoken = cleanString(rawAccount.hytoken, `${prefix}.hytoken`, details, {
        max: 8192,
      });
      // 云端签到只依赖 cred（token 为签名密钥，缺失时可由 hytoken 刷新）；不再要求 device_token。
      if (!cred && !hytoken) {
        details.push({
          field: prefix,
          message: "cred 与 hytoken 不能同时为空",
        });
      }

      const roles: UploadedRole[] = [];
      if (rawAccount.roles !== undefined && !Array.isArray(rawAccount.roles)) {
        details.push({ field: `${prefix}.roles`, message: "必须是角色数组" });
      } else {
        const rawRoles = (rawAccount.roles as unknown[] | undefined) ?? [];
        if (rawRoles.length > MAX_ROLES_PER_ACCOUNT) {
          details.push({
            field: `${prefix}.roles`,
            message: `每个账号最多 ${MAX_ROLES_PER_ACCOUNT} 个角色`,
          });
        } else {
          rawRoles.forEach((rawRole, roleIndex) => {
            const rolePrefix = `${prefix}.roles[${roleIndex}]`;
            if (!isPlainObject(rawRole)) {
              details.push({ field: rolePrefix, message: "角色必须是对象" });
              return;
            }
            const roleId = cleanString(rawRole.roleId, `${rolePrefix}.roleId`, details, {
              required: true,
              max: 128,
            });
            const gameRaw = cleanString(rawRole.game, `${rolePrefix}.game`, details, {
              required: true,
              max: 32,
            });
            const game = gameRaw.toLowerCase() as Game;
            if (game !== "endfield" && game !== "arknights") {
              details.push({
                field: `${rolePrefix}.game`,
                message: "game 必须是 endfield 或 arknights",
              });
              return;
            }
            const serverId = cleanString(rawRole.serverId, `${rolePrefix}.serverId`, details, {
              required: game === "endfield",
              max: 64,
            });
            const roleNickname = cleanString(
              rawRole.nickname,
              `${rolePrefix}.nickname`,
              details,
              { max: 80 },
            );
            const bindingUid = cleanString(
              rawRole.bindingUid,
              `${rolePrefix}.bindingUid`,
              details,
              { required: game === "arknights", max: 128 },
            );

            let level = 0;
            if (rawRole.level !== undefined && rawRole.level !== null) {
              if (
                typeof rawRole.level !== "number" ||
                !Number.isFinite(rawRole.level) ||
                rawRole.level < 0 ||
                rawRole.level > 9999
              ) {
                details.push({
                  field: `${rolePrefix}.level`,
                  message: "level 必须是 0-9999 之间的数字",
                });
              } else {
                level = Math.trunc(rawRole.level);
              }
            }

            let u8Authorized = true;
            if (rawRole.u8Authorized !== undefined) {
              if (typeof rawRole.u8Authorized !== "boolean") {
                details.push({
                  field: `${rolePrefix}.u8Authorized`,
                  message: "u8Authorized 必须是布尔值",
                });
              } else {
                u8Authorized = rawRole.u8Authorized;
              }
            }

            let cloudSign: boolean;
            if (rawRole.cloudSign !== undefined) {
              if (typeof rawRole.cloudSign !== "boolean") {
                details.push({
                  field: `${rolePrefix}.cloudSign`,
                  message: "cloudSign 必须是布尔值",
                });
                cloudSign = false;
              } else {
                cloudSign = rawRole.cloudSign;
              }
            } else if (autoSignSet) {
              cloudSign = autoSignSet.has(roleId);
            } else {
              cloudSign = true;
            }

            if (roleId) {
              const key = roleKey(game, roleId);
              if (seenRoles.has(key)) {
                details.push({
                  field: `${rolePrefix}.roleId`,
                  message: `重复的角色标识 ${key}`,
                });
              }
              seenRoles.add(key);
            }

            totalRoles += 1;
            roles.push({
              roleId,
              serverId,
              game,
              nickname: roleNickname,
              level,
              bindingUid,
              cloudSign,
              u8Authorized,
            });
          });
        }
      }

      accounts.push({ userId, nickname, avatar, cred, token, hytoken, roles });
    });
  }

  if (totalRoles > MAX_ROLES) {
    details.push({ field: "accounts", message: `角色总数不能超过 ${MAX_ROLES}` });
  }
  if (details.length > 0) throw validationError(details);

  return { accounts, autoSignRoleIds, source };
}

/**
 * 规范化账号头像 URL（可选字段）：空值返回空串；非法值写入 `details` 并返回空串。
 * 只接受 http(s) 链接，避免把 `javascript:` / `data:` 等写进可被 `<img>` 渲染的字段。
 */
export function normalizeAvatarUrl(
  value: unknown,
  details: ErrorDetail[],
  field: string,
): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    details.push({ field, message: "必须是字符串" });
    return "";
  }
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length > 1024) {
    details.push({ field, message: "长度不能超过 1024 个字符" });
    return "";
  }
  if (CONTROL_CHARS.test(trimmed)) {
    details.push({ field, message: "不能包含控制字符" });
    return "";
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      details.push({ field, message: "必须是 http(s) 链接" });
      return "";
    }
  } catch {
    details.push({ field, message: "必须是合法的 http(s) 链接" });
    return "";
  }
  return trimmed;
}

export function assertClientUploadAllowed(request: Request): void {
  const client = request.headers.get("x-endprotocol-client")?.trim().toLowerCase();
  if (client !== "endprotocol") {
    throw new ApiError(
      403,
      "CLIENT_UPLOAD_REQUIRED",
      "云端数据仅允许通过 EndProtocol 客户端上传，网站不支持上传",
    );
  }
}

export async function handleData(request: Request, env: Env): Promise<Response> {
  const auth = await authenticate(request, env);
  const user = auth.user;

  if (request.method === "GET") {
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
    const requiredVersion = getRequiredConsentVersion(env);
    const accounts = (profile?.accounts ?? []).map((account) => {
      const endfield = account.roles.filter((role) => role.game === "endfield").length;
      const arknights = account.roles.filter((role) => role.game === "arknights").length;
      return {
        userId: account.userId,
        nickname: account.nickname,
        avatar: account.avatar ?? null,
        roleCount: account.roles.length,
        games: { endfield, arknights },
        credentialStatus:
          account.cred && account.token
            ? "ready"
            : account.hytoken
              ? "refreshable"
              : "missing",
      };
    });
    return jsonResponse({
      uploaded: Boolean(profile && user.data_uploaded_at),
      uploadedAt: user.data_uploaded_at,
      revision: user.data_revision ?? 0,
      accountCount: user.account_count ?? 0,
      roleCount: user.role_count ?? 0,
      consent: {
        requiredVersion,
        granted: Boolean(user.consent_granted),
        version: user.consent_version,
        grantedAt: user.consent_granted_at,
        revokedAt: user.consent_revoked_at,
      },
      accounts,
    });
  }

  if (request.method === "PUT") {
    assertClientUploadAllowed(request);
    const body = await readJsonBody(request);
    const requiredVersion = getRequiredConsentVersion(env);

    if (body.consent !== true) {
      throw new ApiError(
        400,
        "CONSENT_REQUIRED",
        "必须明确同意云端数据托管（consent: true）后才能上传数据",
      );
    }
    if (body.consentVersion !== requiredVersion) {
      throw new ApiError(400, "CONSENT_VERSION_MISMATCH", "同意条款版本不匹配", [
        {
          field: "consentVersion",
          message: `必须等于当前版本 ${requiredVersion}`,
        },
      ]);
    }

    const parsed = parseUploadPayload(body);
    const now = nowIso();
    const revision = (user.data_revision ?? 0) + 1;
    const roleCount = parsed.accounts.reduce((sum, account) => sum + account.roles.length, 0);
    const profile: CloudProfile = {
      schemaVersion: 1,
      revision,
      uploadedAt: now,
      consent: {
        version: requiredVersion,
        grantedAt: now,
        source: "api",
      },
      source: parsed.source,
      accounts: parsed.accounts,
    };

    await writeProfile(env, user.id, profile);

    // 保留浏览器端按角色解析出的游戏内头像：账号头像（新/旧）都不是角色头像，
    // 与任一账号头像相同的旧值被视为历史污染并丢弃，由浏览器重新解析。
    let previousAccountAvatar = new Map<string, string>();
    try {
      const existingProfile = await readProfile(env, user.id);
      previousAccountAvatar = new Map(
        (existingProfile?.accounts ?? []).map((account) => [account.userId, account.avatar || ""]),
      );
    } catch {
      // 旧数据损坏时忽略，按无历史头像处理
    }
    const nextAccountAvatar = new Map(
      parsed.accounts.map((account) => [account.userId, account.avatar || ""]),
    );
    type PreservedRoleRow = {
      role_key: string;
      account_user_id: string;
      avatar: string | null;
      last_status: CheckinStatus | null;
      last_run_id: string | null;
      last_run_date: string | null;
      last_checked_at: string | null;
      last_code: number | null;
      last_error: string | null;
      created_at: string;
    };
    const existingRoleRows = await env.DB.prepare(
      `SELECT role_key, account_user_id, avatar, last_status, last_run_id, last_run_date,
              last_checked_at, last_code, last_error, created_at
       FROM role_index WHERE user_id = ?`,
    )
      .bind(user.id)
      .all<PreservedRoleRow>();
    const preservedRoleAvatar = new Map<string, string>();
    const preservedRoleState = new Map<string, PreservedRoleRow>();
    for (const row of existingRoleRows.results ?? []) {
      preservedRoleState.set(row.role_key, row);
      const avatar = row.avatar ?? "";
      if (!avatar) continue;
      if (avatar === (previousAccountAvatar.get(row.account_user_id) ?? "")) continue;
      if (avatar === (nextAccountAvatar.get(row.account_user_id) ?? "")) continue;
      preservedRoleAvatar.set(row.role_key, avatar);
    }

    const statements = [
      env.DB.prepare(
        `UPDATE users
         SET consent_granted = 1, consent_version = ?, consent_granted_at = ?, consent_revoked_at = NULL,
             data_revision = ?, data_uploaded_at = ?, account_count = ?, role_count = ?, updated_at = ?
         WHERE id = ?`,
      ).bind(
        requiredVersion,
        now,
        revision,
        now,
        parsed.accounts.length,
        roleCount,
        now,
        user.id,
      ),
      env.DB.prepare("DELETE FROM role_index WHERE user_id = ?").bind(user.id),
    ];
    for (const account of parsed.accounts) {
      for (const role of account.roles) {
        const key = roleKey(role.game, role.roleId);
        const previous = preservedRoleState.get(key);
        statements.push(
          env.DB.prepare(
            `INSERT INTO role_index (
               user_id, role_key, role_id, account_user_id, game, server_id, nickname, level, avatar,
               cloud_sign, last_status, last_run_id, last_run_date, last_checked_at, last_code,
               last_error, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).bind(
            user.id,
            key,
            role.roleId,
            account.userId,
            role.game,
            role.serverId,
            role.nickname || null,
            role.level,
            preservedRoleAvatar.get(key) ?? null,
            role.cloudSign ? 1 : 0,
            previous?.last_status ?? null,
            previous?.last_run_id ?? null,
            previous?.last_run_date ?? null,
            previous?.last_checked_at ?? null,
            previous?.last_code ?? null,
            previous?.last_error ?? null,
            previous?.created_at ?? now,
            now,
          ),
        );
      }
    }
    await env.DB.batch(statements);
    await audit(env, user.id, "data.upload", {
      revision,
      accounts: parsed.accounts.length,
      roles: roleCount,
    });
    const updated = await getUserById(env, user.id);
    return jsonResponse({
      uploaded: true,
      uploadedAt: now,
      revision,
      accountCount: parsed.accounts.length,
      roleCount,
      consent: {
        requiredVersion,
        granted: true,
        version: requiredVersion,
        grantedAt: now,
        revokedAt: null,
      },
      user: publicUser((updated ?? user) as UserRow),
    });
  }

  if (request.method === "DELETE") {
    const now = nowIso();
    await deleteR2Prefix(env, userPrefix(user.id));
    await env.DB.batch([
      env.DB.prepare("DELETE FROM run_items WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM runs WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM gacha_index WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM role_index WHERE user_id = ?").bind(user.id),
      env.DB.prepare(
        `UPDATE users
         SET consent_granted = 0, consent_version = NULL, consent_granted_at = NULL,
             consent_revoked_at = ?, data_revision = 0, data_uploaded_at = NULL,
             account_count = 0, role_count = 0, updated_at = ?
         WHERE id = ?`,
      ).bind(now, now, user.id),
    ]);
    await audit(env, user.id, "data.delete", null);
    const updated = await getUserById(env, user.id);
    return jsonResponse({
      revoked: true,
      user: publicUser(updated as UserRow),
    });
  }

  throw new ApiError(405, "METHOD_NOT_ALLOWED", `Method ${request.method} is not allowed`);
}


export async function handleProfileSync(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["GET"]);
  assertClientUploadAllowed(request);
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

  return jsonResponse({
    uploaded: Boolean(profile && user.data_uploaded_at),
    uploadedAt: user.data_uploaded_at,
    revision: user.data_revision ?? 0,
    accounts: profile?.accounts ?? [],
    source: profile?.source ?? null,
  });
}

export async function hasCloudData(env: Env, userId: string): Promise<boolean> {
  const object = await env.DATA.head(profileKey(userId));
  return Boolean(object);
}

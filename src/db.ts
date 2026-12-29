import { nowIso } from "./time";
import type {
  CloudProfile,
  Env,
  PublicUser,
  RoleIndexRow,
  RunRow,
  RunStatus,
  UserRow,
} from "./types";

export const SERVICE_NAME = "endprotocol-cloud";
export const SERVICE_VERSION = "1.0.0";
export const DEFAULT_CONSENT_VERSION = "2026-12-27";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function getRequiredConsentVersion(env: Env): string {
  return env.CONSENT_VERSION?.trim() || DEFAULT_CONSENT_VERSION;
}

export function profileKey(userId: string): string {
  return `users/${userId}/profile.json`;
}

export function runKey(userId: string, runId: string): string {
  return `users/${userId}/runs/${runId}.json`;
}

export function gachaKey(userId: string, roleKey: string): string {
  return `users/${userId}/gacha/${encodeURIComponent(roleKey)}.json`;
}

export function userPrefix(userId: string): string {
  return `users/${userId}/`;
}

export function userAvatarR2Key(userId: string): string {
  return `${userPrefix(userId)}avatar`;
}

/** 自定义头像 URL（带更新时间作为版本参数，更新后换 URL 以击穿缓存）。 */
export function userAvatarUrl(row: Pick<UserRow, "id" | "avatar_updated_at">): string | null {
  if (!row.avatar_updated_at) return null;
  const parsed = Date.parse(row.avatar_updated_at);
  const version = Number.isFinite(parsed)
    ? String(parsed)
    : encodeURIComponent(row.avatar_updated_at);
  return `/api/v1/users/${encodeURIComponent(row.id)}/avatar?v=${version}`;
}

export function makeUserId(): string {
  return `usr_${crypto.randomUUID()}`;
}

export function makeRunId(): string {
  return `run_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function roleKey(game: string, roleId: string): string {
  return `${game}:${roleId}`;
}

export function publicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    cloudEnabled: Boolean(row.cloud_enabled),
    consentGranted: Boolean(row.consent_granted),
    consentVersion: row.consent_version,
    consentGrantedAt: row.consent_granted_at,
    consentRevokedAt: row.consent_revoked_at,
    dataUploadedAt: row.data_uploaded_at,
    dataRevision: row.data_revision ?? 0,
    accountCount: row.account_count ?? 0,
    roleCount: row.role_count ?? 0,
    isAdmin: Boolean(row.is_admin),
    banned: Boolean(row.banned_at),
    bannedAt: row.banned_at ?? null,
    banReason: row.ban_reason ?? null,
    avatarUrl: userAvatarUrl(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const REGISTRATION_ENABLED_KEY = "registration_enabled";

/** 读取站点设置（默认回退值），表不存在时也安全回退。 */
export async function getSiteSetting(
  env: Env,
  key: string,
  fallback: string,
): Promise<string> {
  try {
    const row = await env.DB.prepare("SELECT value FROM site_settings WHERE key = ?")
      .bind(key)
      .first<{ value: string }>();
    return row?.value ?? fallback;
  } catch (error) {
    console.warn("Failed to read site setting", { key, error });
    return fallback;
  }
}

export async function setSiteSetting(
  env: Env,
  key: string,
  value: string,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(key, value, nowIso())
    .run();
}

export async function isRegistrationEnabled(env: Env): Promise<boolean> {
  return (await getSiteSetting(env, REGISTRATION_ENABLED_KEY, "1")) !== "0";
}

/** 彻底删除某个用户：R2 前缀 + D1 全部关联数据（供本人删除与管理员删除复用）。 */
export async function deleteUserAccount(env: Env, userId: string): Promise<void> {
  await deleteR2Prefix(env, userPrefix(userId));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM run_items WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM runs WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM gacha_index WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM role_index WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM audit_log WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId),
  ]);
}

export async function getUserById(env: Env, userId: string): Promise<UserRow | null> {
  return env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
}

export async function readProfile(env: Env, userId: string): Promise<CloudProfile | null> {
  const object = await env.DATA.get(profileKey(userId));
  if (!object) return null;
  const text = await object.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("云端数据文件损坏，无法解析");
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray((parsed as CloudProfile).accounts)
  ) {
    throw new Error("云端数据格式无效");
  }
  return parsed as CloudProfile;
}

export async function writeProfile(
  env: Env,
  userId: string,
  profile: CloudProfile,
): Promise<void> {
  await env.DATA.put(profileKey(userId), JSON.stringify(profile), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    customMetadata: {
      revision: String(profile.revision),
      uploadedAt: profile.uploadedAt,
    },
  });
}

export async function deleteR2Prefix(env: Env, prefix: string): Promise<number> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const listed = await env.DATA.list({ prefix, cursor, limit: 1000 });
    for (const object of listed.objects) keys.push(object.key);
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);

  let deleted = 0;
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    if (batch.length > 0) {
      await env.DATA.delete(batch);
      deleted += batch.length;
    }
  }
  return deleted;
}

export async function audit(
  env: Env,
  userId: string | null,
  action: string,
  detail?: unknown,
): Promise<void> {
  try {
    const text =
      detail === undefined
        ? null
        : typeof detail === "string"
          ? detail
          : JSON.stringify(detail);
    await env.DB.prepare(
      "INSERT INTO audit_log (user_id, action, detail, created_at) VALUES (?, ?, ?, ?)",
    )
      .bind(userId, action, text ? text.slice(0, 1000) : null, nowIso())
      .run();
  } catch (error) {
    console.warn("Failed to write audit log", error);
  }
}

export interface RunSummary {
  id: string;
  kind: RunRow["kind"];
  runDate: string;
  status: RunStatus;
  trigger: string | null;
  total: number;
  succeeded: number;
  alreadySigned: number;
  failed: number;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  error: string | null;
}

export function runSummary(row: RunRow): RunSummary {
  const started = Date.parse(row.started_at);
  const finished = row.finished_at ? Date.parse(row.finished_at) : NaN;
  return {
    id: row.id,
    kind: row.kind,
    runDate: row.run_date,
    status: row.status,
    trigger: row.trigger,
    total: row.total ?? 0,
    succeeded: row.succeeded ?? 0,
    alreadySigned: row.already_signed ?? 0,
    failed: row.failed ?? 0,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    durationMs:
      Number.isFinite(started) && Number.isFinite(finished)
        ? Math.max(0, finished - started)
        : null,
    error: row.error,
  };
}

export interface RoleView {
  key: string;
  roleId: string;
  game: string;
  serverId: string;
  nickname: string | null;
  level: number | null;
  accountUserId: string;
  avatar: string | null;
  cloudSign: boolean;
  lastStatus: RoleIndexRow["last_status"];
  lastRunId: string | null;
  lastRunDate: string | null;
  lastCheckedAt: string | null;
  lastCode: number | null;
  lastError: string | null;
  updatedAt: string;
}

export function roleView(row: RoleIndexRow): RoleView {
  return {
    key: row.role_key,
    roleId: row.role_id,
    game: row.game,
    serverId: row.server_id,
    nickname: row.nickname,
    level: row.level,
    accountUserId: row.account_user_id,
    avatar: row.avatar ?? null,
    cloudSign: Boolean(row.cloud_sign),
    lastStatus: row.last_status,
    lastRunId: row.last_run_id,
    lastRunDate: row.last_run_date,
    lastCheckedAt: row.last_checked_at,
    lastCode: row.last_code,
    lastError: row.last_error,
    updatedAt: row.updated_at,
  };
}

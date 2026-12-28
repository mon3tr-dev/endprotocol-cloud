import { requireAdmin, validationError } from "./auth";
import { loadRunItems } from "./attendance";
import {
  audit,
  deleteUserAccount,
  getUserById,
  isRegistrationEnabled,
  publicUser,
  readProfile,
  REGISTRATION_ENABLED_KEY,
  roleView,
  runSummary,
  setSiteSetting,
} from "./db";
import { ApiError, jsonResponse, readJsonBody, requireMethod, type ErrorDetail } from "./http";
import { nowIso, sanitizeMessage, shanghaiDateKey } from "./time";
import type {
  AuthContext,
  CloudProfile,
  Env,
  RoleIndexRow,
  RunRow,
  UserRow,
} from "./types";

function parsePagination(
  url: URL,
  defaults: { limit?: number; maxLimit?: number } = {},
): { limit: number; offset: number } {
  const defaultLimit = defaults.limit ?? 50;
  const maxLimit = defaults.maxLimit ?? 200;
  const details: ErrorDetail[] = [];
  const rawLimit = url.searchParams.get("limit");
  const rawOffset = url.searchParams.get("offset");
  let limit = defaultLimit;
  let offset = 0;
  if (rawLimit !== null) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > maxLimit) {
      details.push({ field: "limit", message: `limit 必须是 1-${maxLimit} 之间的整数` });
    } else {
      limit = parsed;
    }
  }
  if (rawOffset !== null) {
    const parsed = Number(rawOffset);
    if (!Number.isInteger(parsed) || parsed < 0) {
      details.push({ field: "offset", message: "offset 必须是不小于 0 的整数" });
    } else {
      offset = parsed;
    }
  }
  if (details.length > 0) throw validationError(details);
  return { limit, offset };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function accountSummaries(profile: CloudProfile | null) {
  return (profile?.accounts ?? []).map((account) => {
    const endfield = account.roles.filter((role) => role.game === "endfield").length;
    const arknights = account.roles.filter((role) => role.game === "arknights").length;
    return {
      userId: account.userId,
      nickname: account.nickname,
      roleCount: account.roles.length,
      games: { endfield, arknights },
      credentialStatus:
        account.cred && account.token
          ? ("ready" as const)
          : account.hytoken
            ? ("refreshable" as const)
            : ("missing" as const),
    };
  });
}

async function handleOverview(env: Env): Promise<Response> {
  const userStats = await env.DB.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN banned_at IS NOT NULL THEN 1 ELSE 0 END) AS banned,
       SUM(CASE WHEN is_admin = 1 THEN 1 ELSE 0 END) AS admins,
       SUM(CASE WHEN banned_at IS NULL AND cloud_enabled = 1 AND consent_granted = 1
                 AND data_uploaded_at IS NOT NULL THEN 1 ELSE 0 END) AS active
     FROM users`,
  ).first<{ total: number; banned: number; admins: number; active: number }>();

  const roleStats = await env.DB.prepare(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN last_status = 'failed' THEN 1 ELSE 0 END) AS failed
     FROM role_index`,
  ).first<{ total: number; failed: number }>();

  const today = shanghaiDateKey();
  const runStats = await env.DB.prepare(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN run_date = ? THEN 1 ELSE 0 END) AS today,
            SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) AS running
     FROM runs`,
  )
    .bind(today)
    .first<{ total: number; today: number; running: number }>();

  const auditRows = await env.DB.prepare(
    `SELECT a.id, a.user_id, a.action, a.detail, a.created_at,
            u.email AS user_email, u.display_name AS user_display_name
     FROM audit_log a
     LEFT JOIN users u ON u.id = a.user_id
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT 10`,
  ).all<{
    id: number;
    user_id: string | null;
    action: string;
    detail: string | null;
    created_at: string;
    user_email: string | null;
    user_display_name: string | null;
  }>();

  return jsonResponse({
    users: {
      total: userStats?.total ?? 0,
      active: userStats?.active ?? 0,
      banned: userStats?.banned ?? 0,
      admins: userStats?.admins ?? 0,
    },
    roles: {
      total: roleStats?.total ?? 0,
      failed: roleStats?.failed ?? 0,
    },
    runs: {
      total: runStats?.total ?? 0,
      today: runStats?.today ?? 0,
      running: runStats?.running ?? 0,
    },
    registrationEnabled: await isRegistrationEnabled(env),
    today,
    recentAudit: (auditRows.results ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      userEmail: row.user_email,
      userDisplayName: row.user_display_name,
      action: row.action,
      detail: row.detail,
      createdAt: row.created_at,
    })),
  });
}

async function handleSettings(request: Request, env: Env, actorId: string): Promise<Response> {
  if (request.method === "GET") {
    return jsonResponse({ registrationEnabled: await isRegistrationEnabled(env) });
  }
  if (request.method === "PUT" || request.method === "PATCH") {
    const body = await readJsonBody(request, 16 * 1024);
    if (typeof body.registrationEnabled !== "boolean") {
      throw validationError([
        { field: "registrationEnabled", message: "registrationEnabled 必须是布尔值" },
      ]);
    }
    await setSiteSetting(env, REGISTRATION_ENABLED_KEY, body.registrationEnabled ? "1" : "0");
    await audit(env, actorId, "admin.settings.update", {
      registrationEnabled: body.registrationEnabled,
    });
    return jsonResponse({ registrationEnabled: body.registrationEnabled });
  }
  throw new ApiError(405, "METHOD_NOT_ALLOWED", `Method ${request.method} is not allowed`);
}

async function handleUsersList(request: Request, env: Env, url: URL): Promise<Response> {
  requireMethod(request, ["GET"]);
  const { limit, offset } = parsePagination(url, { limit: 20, maxLimit: 100 });
  const details: ErrorDetail[] = [];
  const status = url.searchParams.get("status");
  if (status !== null && !["active", "banned", "admin", "inactive"].includes(status)) {
    details.push({
      field: "status",
      message: "status 必须是 active、inactive、banned 或 admin",
    });
  }
  const searchRaw = url.searchParams.get("search");
  const search = searchRaw?.trim() ?? "";
  if (search.length > 100) {
    details.push({ field: "search", message: "搜索关键字不能超过 100 个字符" });
  }
  if (details.length > 0) throw validationError(details);

  const clauses: string[] = ["1 = 1"];
  const params: unknown[] = [];
  if (status === "active") {
    clauses.push(
      "banned_at IS NULL AND cloud_enabled = 1 AND consent_granted = 1 AND data_uploaded_at IS NOT NULL",
    );
  } else if (status === "banned") {
    clauses.push("banned_at IS NOT NULL");
  } else if (status === "admin") {
    clauses.push("is_admin = 1");
  } else if (status === "inactive") {
    clauses.push("(cloud_enabled = 0 OR consent_granted = 0 OR data_uploaded_at IS NULL)");
  }
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    clauses.push(
      `(email LIKE ? ESCAPE '\\' OR COALESCE(display_name, '') LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\')`,
    );
    params.push(pattern, pattern, pattern);
  }
  const where = clauses.join(" AND ");
  const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS count FROM users WHERE ${where}`)
    .bind(...params)
    .first<{ count: number }>();
  const rows = await env.DB.prepare(
    `SELECT * FROM users WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit, offset)
    .all<UserRow>();

  return jsonResponse({
    data: (rows.results ?? []).map((row) => publicUser(row)),
    meta: { total: totalRow?.count ?? 0, limit, offset },
  });
}

async function loadAdminUser(env: Env, userId: string): Promise<UserRow> {
  const user = await getUserById(env, userId);
  if (!user) throw new ApiError(404, "USER_NOT_FOUND", "用户不存在");
  return user;
}

async function handleUserDetail(env: Env, userId: string): Promise<Response> {
  const user = await loadAdminUser(env, userId);
  let profile: CloudProfile | null = null;
  try {
    profile = await readProfile(env, userId);
  } catch (error) {
    console.warn("Failed to read profile for admin user detail", {
      userId,
      error: sanitizeMessage(error, 160),
    });
  }
  const roleRows = await env.DB.prepare(
    "SELECT * FROM role_index WHERE user_id = ? ORDER BY game ASC, account_user_id ASC, role_id ASC",
  )
    .bind(userId)
    .all<RoleIndexRow>();
  const runRows = await env.DB.prepare(
    "SELECT * FROM runs WHERE user_id = ? ORDER BY started_at DESC, id DESC LIMIT 10",
  )
    .bind(userId)
    .all<RunRow>();

  return jsonResponse({
    user: publicUser(user),
    accounts: accountSummaries(profile),
    roles: (roleRows.results ?? []).map(roleView),
    runs: (runRows.results ?? []).map(runSummary),
  });
}

async function handleBan(
  request: Request,
  env: Env,
  admin: AuthContext,
  userId: string,
): Promise<Response> {
  requireMethod(request, ["POST"]);
  const target = await loadAdminUser(env, userId);
  if (target.id === admin.user.id) {
    throw new ApiError(400, "CANNOT_MODIFY_SELF", "不能封禁当前登录的管理员账号");
  }
  if (target.is_admin) {
    throw new ApiError(400, "CANNOT_BAN_ADMIN", "不能封禁管理员账号");
  }
  let reason: string | null = null;
  try {
    const body = await readJsonBody(request, 16 * 1024, { allowEmpty: true });
    if (body.reason !== undefined && body.reason !== null) {
      if (typeof body.reason !== "string") {
        throw validationError([{ field: "reason", message: "reason 必须是字符串" }]);
      }
      const trimmed = body.reason.trim();
      if (trimmed.length > 200) {
        throw validationError([{ field: "reason", message: "封禁原因不能超过 200 个字符" }]);
      }
      reason = trimmed || null;
    }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code !== "INVALID_JSON") throw error;
  }
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE users SET banned_at = ?, ban_reason = ?, updated_at = ? WHERE id = ?",
    ).bind(now, reason, now, target.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(target.id),
  ]);
  await audit(env, admin.user.id, "admin.user.ban", {
    userId: target.id,
    email: target.email,
    reason,
  });
  const updated = await loadAdminUser(env, target.id);
  return jsonResponse({ user: publicUser(updated) });
}

async function handleUnban(
  request: Request,
  env: Env,
  admin: AuthContext,
  userId: string,
): Promise<Response> {
  requireMethod(request, ["POST"]);
  const target = await loadAdminUser(env, userId);
  const now = nowIso();
  await env.DB.prepare(
    "UPDATE users SET banned_at = NULL, ban_reason = NULL, updated_at = ? WHERE id = ?",
  )
    .bind(now, target.id)
    .run();
  await audit(env, admin.user.id, "admin.user.unban", {
    userId: target.id,
    email: target.email,
  });
  const updated = await loadAdminUser(env, target.id);
  return jsonResponse({ user: publicUser(updated) });
}

async function handleDeleteUser(
  request: Request,
  env: Env,
  admin: AuthContext,
  userId: string,
): Promise<Response> {
  requireMethod(request, ["DELETE"]);
  const target = await loadAdminUser(env, userId);
  if (target.id === admin.user.id) {
    throw new ApiError(400, "CANNOT_DELETE_SELF", "不能删除当前登录的管理员账号");
  }
  if (target.is_admin) {
    throw new ApiError(400, "CANNOT_DELETE_ADMIN", "不能删除管理员账号");
  }
  await deleteUserAccount(env, target.id);
  await audit(env, admin.user.id, "admin.user.delete", {
    userId: target.id,
    email: target.email,
    displayName: target.display_name,
  });
  return new Response(null, { status: 204 });
}

async function handleRolesList(request: Request, env: Env, url: URL): Promise<Response> {
  requireMethod(request, ["GET"]);
  const { limit, offset } = parsePagination(url, { limit: 50, maxLimit: 200 });
  const details: ErrorDetail[] = [];
  const userId = url.searchParams.get("userId")?.trim() ?? "";
  const game = url.searchParams.get("game");
  if (game !== null && game !== "endfield" && game !== "arknights") {
    details.push({ field: "game", message: "game 必须是 endfield 或 arknights" });
  }
  const status = url.searchParams.get("status");
  if (status !== null && !["success", "already_signed", "failed", "never"].includes(status)) {
    details.push({
      field: "status",
      message: "status 必须是 success、already_signed、failed 或 never",
    });
  }
  const searchRaw = url.searchParams.get("search");
  const search = searchRaw?.trim() ?? "";
  if (search.length > 100) {
    details.push({ field: "search", message: "搜索关键字不能超过 100 个字符" });
  }
  if (details.length > 0) throw validationError(details);

  const clauses = ["1 = 1"];
  const params: unknown[] = [];
  if (userId) {
    clauses.push("r.user_id = ?");
    params.push(userId);
  }
  if (game !== null) {
    clauses.push("r.game = ?");
    params.push(game);
  }
  if (status === "never") {
    clauses.push("r.last_status IS NULL");
  } else if (status !== null) {
    clauses.push("r.last_status = ?");
    params.push(status);
  }
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    clauses.push(
      `(r.role_id LIKE ? ESCAPE '\\' OR COALESCE(r.nickname, '') LIKE ? ESCAPE '\\'
        OR r.server_id LIKE ? ESCAPE '\\' OR r.account_user_id LIKE ? ESCAPE '\\'
        OR u.email LIKE ? ESCAPE '\\' OR COALESCE(u.display_name, '') LIKE ? ESCAPE '\\')`,
    );
    params.push(pattern, pattern, pattern, pattern, pattern, pattern);
  }
  const where = clauses.join(" AND ");
  const totalRow = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM role_index r JOIN users u ON u.id = r.user_id WHERE ${where}`,
  )
    .bind(...params)
    .first<{ count: number }>();
  const rows = await env.DB.prepare(
    `SELECT r.*, u.email AS user_email, u.display_name AS user_display_name
     FROM role_index r JOIN users u ON u.id = r.user_id
     WHERE ${where}
     ORDER BY r.updated_at DESC, r.role_key ASC
     LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit, offset)
    .all<RoleIndexRow & { user_email: string | null; user_display_name: string | null }>();

  return jsonResponse({
    data: (rows.results ?? []).map((row) => ({
      ...roleView(row),
      userId: row.user_id,
      userEmail: row.user_email,
      userDisplayName: row.user_display_name,
    })),
    meta: { total: totalRow?.count ?? 0, limit, offset },
  });
}

async function handleCheckinsList(request: Request, env: Env, url: URL): Promise<Response> {
  requireMethod(request, ["GET"]);
  const { limit, offset } = parsePagination(url, { limit: 20, maxLimit: 100 });
  const details: ErrorDetail[] = [];
  const userId = url.searchParams.get("userId")?.trim() ?? "";
  const kind = url.searchParams.get("kind");
  if (kind !== null && !["manual", "schedule", "retry"].includes(kind)) {
    details.push({ field: "kind", message: "kind 必须是 manual、schedule 或 retry" });
  }
  const status = url.searchParams.get("status");
  if (status !== null && !["running", "completed", "failed", "skipped"].includes(status)) {
    details.push({
      field: "status",
      message: "status 必须是 running、completed、failed 或 skipped",
    });
  }
  if (details.length > 0) throw validationError(details);

  const clauses = ["1 = 1"];
  const params: unknown[] = [];
  if (userId) {
    clauses.push("r.user_id = ?");
    params.push(userId);
  }
  if (kind !== null) {
    clauses.push("r.kind = ?");
    params.push(kind);
  }
  if (status !== null) {
    clauses.push("r.status = ?");
    params.push(status);
  }
  const where = clauses.join(" AND ");
  const totalRow = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM runs r JOIN users u ON u.id = r.user_id WHERE ${where}`,
  )
    .bind(...params)
    .first<{ count: number }>();
  const rows = await env.DB.prepare(
    `SELECT r.*, u.email AS user_email, u.display_name AS user_display_name
     FROM runs r JOIN users u ON u.id = r.user_id
     WHERE ${where}
     ORDER BY r.started_at DESC, r.id DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit, offset)
    .all<RunRow & { user_email: string | null; user_display_name: string | null }>();

  return jsonResponse({
    data: (rows.results ?? []).map((row) => ({
      ...runSummary(row),
      userId: row.user_id,
      userEmail: row.user_email,
      userDisplayName: row.user_display_name,
    })),
    meta: { total: totalRow?.count ?? 0, limit, offset },
  });
}

async function handleCheckinDetail(
  request: Request,
  env: Env,
  runId: string,
): Promise<Response> {
  requireMethod(request, ["GET"]);
  const run = await env.DB.prepare("SELECT * FROM runs WHERE id = ?").bind(runId).first<RunRow>();
  if (!run) throw new ApiError(404, "RUN_NOT_FOUND", "签到记录不存在");
  const user = await getUserById(env, run.user_id);
  const items = await loadRunItems(env, run);
  return jsonResponse({
    run: runSummary(run),
    user: user
      ? { id: user.id, email: user.email, displayName: user.display_name }
      : { id: run.user_id, email: null, displayName: null },
    items,
  });
}

async function handleAuditList(request: Request, env: Env, url: URL): Promise<Response> {
  requireMethod(request, ["GET"]);
  const { limit, offset } = parsePagination(url, { limit: 50, maxLimit: 200 });
  const action = url.searchParams.get("action")?.trim() ?? "";
  const userId = url.searchParams.get("userId")?.trim() ?? "";
  const clauses = ["1 = 1"];
  const params: unknown[] = [];
  if (action) {
    clauses.push("a.action LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(action)}%`);
  }
  if (userId) {
    clauses.push("a.user_id = ?");
    params.push(userId);
  }
  const where = clauses.join(" AND ");
  const totalRow = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM audit_log a WHERE ${where}`,
  )
    .bind(...params)
    .first<{ count: number }>();
  const rows = await env.DB.prepare(
    `SELECT a.id, a.user_id, a.action, a.detail, a.created_at,
            u.email AS user_email, u.display_name AS user_display_name
     FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
     WHERE ${where}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit, offset)
    .all<{
      id: number;
      user_id: string | null;
      action: string;
      detail: string | null;
      created_at: string;
      user_email: string | null;
      user_display_name: string | null;
    }>();

  return jsonResponse({
    data: (rows.results ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      userEmail: row.user_email,
      userDisplayName: row.user_display_name,
      action: row.action,
      detail: row.detail,
      createdAt: row.created_at,
    })),
    meta: { total: totalRow?.count ?? 0, limit, offset },
  });
}

export async function handleAdmin(
  request: Request,
  env: Env,
  parts: string[],
  url: URL,
): Promise<Response> {
  const auth = await requireAdmin(request, env);
  const admin = auth.user;

  if (parts.length === 0 || (parts.length === 1 && parts[0] === "overview")) {
    requireMethod(request, ["GET"]);
    return handleOverview(env);
  }

  if (parts.length === 1 && parts[0] === "settings") {
    return handleSettings(request, env, admin.id);
  }

  if (parts[0] === "users") {
    if (parts.length === 1) return handleUsersList(request, env, url);
    if (parts.length === 2) {
      if (request.method === "DELETE") return handleDeleteUser(request, env, auth, parts[1]);
      requireMethod(request, ["GET"]);
      return handleUserDetail(env, parts[1]);
    }
    if (parts.length === 3 && parts[2] === "ban") {
      return handleBan(request, env, auth, parts[1]);
    }
    if (parts.length === 3 && parts[2] === "unban") {
      return handleUnban(request, env, auth, parts[1]);
    }
  }

  if (parts.length === 1 && parts[0] === "roles") {
    return handleRolesList(request, env, url);
  }

  if (parts[0] === "checkins") {
    if (parts.length === 1) return handleCheckinsList(request, env, url);
    if (parts.length === 2) return handleCheckinDetail(request, env, parts[1]);
  }

  if (parts.length === 1 && parts[0] === "audit") {
    return handleAuditList(request, env, url);
  }

  throw new ApiError(404, "NOT_FOUND", "API 路径不存在");
}

import { authenticate, validationError } from "./auth";
import {
  audit,
  getRequiredConsentVersion,
  publicUser,
  roleView,
  runSummary,
} from "./db";
import { ApiError, type ErrorDetail, jsonResponse, readJsonBody, requireMethod } from "./http";
import {
  PRIMARY_CLOCK,
  PRIMARY_CRON,
  RETRY_CLOCK,
  RETRY_CRON,
  SHANGHAI_TIMEZONE,
  nextShanghaiClock,
  nowIso,
  shanghaiDateKey,
} from "./time";
import type { Env, Game, RoleIndexRow, RunRow } from "./types";

export interface RoleStats {
  total: number;
  cloudSignEnabled: number;
  success: number;
  alreadySigned: number;
  failed: number;
  neverChecked: number;
  pendingToday: number;
}

function emptyStats(): RoleStats {
  return {
    total: 0,
    cloudSignEnabled: 0,
    success: 0,
    alreadySigned: 0,
    failed: 0,
    neverChecked: 0,
    pendingToday: 0,
  };
}

export function accumulate(stats: RoleStats, row: RoleIndexRow, today: string): void {
  stats.total += 1;
  const cloudSign = Boolean(row.cloud_sign);
  // 「今日」以 UTC+8 零点换日：只有 last_run_date 为今天的结果才计入今日状态，昨天的成功/失败不算今天。
  const ranToday = row.last_run_date === today && row.last_status !== null;
  if (cloudSign) {
    stats.cloudSignEnabled += 1;
    if (!ranToday) stats.pendingToday += 1;
  }
  if (ranToday && row.last_status === "success") stats.success += 1;
  else if (ranToday && row.last_status === "already_signed") stats.alreadySigned += 1;
  else if (ranToday && row.last_status === "failed") stats.failed += 1;
  else stats.neverChecked += 1;
}

async function getRoleStats(
  env: Env,
  userId: string,
  today: string,
): Promise<{
  overall: RoleStats;
  byGame: Record<Game, RoleStats>;
}> {
  const rows = await env.DB.prepare("SELECT * FROM role_index WHERE user_id = ?")
    .bind(userId)
    .all<RoleIndexRow>();
  const overall = emptyStats();
  const byGame: Record<Game, RoleStats> = {
    endfield: emptyStats(),
    arknights: emptyStats(),
  };
  for (const row of rows.results ?? []) {
    accumulate(overall, row, today);
    if (row.game === "endfield" || row.game === "arknights") {
      accumulate(byGame[row.game], row, today);
    }
  }
  return { overall, byGame };
}

export async function handleOverview(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["GET"]);
  const auth = await authenticate(request, env);
  const user = auth.user;
  const nowMs = Date.now();
  const today = shanghaiDateKey(nowMs);

  const { overall, byGame } = await getRoleStats(env, user.id, today);
  const latestRow = await env.DB.prepare(
    "SELECT * FROM runs WHERE user_id = ? ORDER BY started_at DESC, id DESC LIMIT 1",
  )
    .bind(user.id)
    .first<RunRow>();
  const activeRow = await env.DB.prepare(
    "SELECT * FROM runs WHERE user_id = ? AND status = 'running' ORDER BY started_at DESC LIMIT 1",
  )
    .bind(user.id)
    .first<RunRow>();
  const todayScheduledRows = await env.DB.prepare(
    `SELECT * FROM runs WHERE user_id = ? AND run_date = ? AND kind IN ('schedule', 'retry')
     ORDER BY started_at ASC`,
  )
    .bind(user.id, today)
    .all<RunRow>();
  const todayRows = todayScheduledRows.results ?? [];
  const primaryRun = todayRows.find((row) => row.kind === "schedule") ?? null;
  const retryRun = todayRows.find((row) => row.kind === "retry") ?? null;

  return jsonResponse({
    user: publicUser(user),
    requiredConsentVersion: getRequiredConsentVersion(env),
    serverTime: new Date(nowMs).toISOString(),
    schedule: {
      timezone: SHANGHAI_TIMEZONE,
      primaryClock: PRIMARY_CLOCK,
      retryClock: RETRY_CLOCK,
      primaryCron: PRIMARY_CRON,
      retryCron: RETRY_CRON,
      nextPrimaryAt: nextShanghaiClock(8, 0, nowMs),
      nextRetryAt: nextShanghaiClock(16, 0, nowMs),
    },
    roles: {
      ...overall,
      byGame,
    },
    today: {
      date: today,
      primaryRun: primaryRun ? runSummary(primaryRun) : null,
      retryRun: retryRun ? runSummary(retryRun) : null,
    },
    latestRun: latestRow ? runSummary(latestRow) : null,
    activeRun: activeRow ? runSummary(activeRow) : null,
  });
}

function parseLimitOffset(url: URL): { limit: number; offset: number } {
  const details: ErrorDetail[] = [];
  const rawLimit = url.searchParams.get("limit");
  const rawOffset = url.searchParams.get("offset");
  let limit = 50;
  let offset = 0;
  if (rawLimit !== null) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
      details.push({ field: "limit", message: "limit 必须是 1-200 之间的整数" });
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

export async function handleRoles(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["GET"]);
  const auth = await authenticate(request, env);
  const url = new URL(request.url);
  const { limit, offset } = parseLimitOffset(url);
  const details: ErrorDetail[] = [];

  const game = url.searchParams.get("game");
  if (game !== null && game !== "endfield" && game !== "arknights") {
    details.push({ field: "game", message: "game 必须是 endfield 或 arknights" });
  }
  const status = url.searchParams.get("status");
  if (
    status !== null &&
    !["success", "already_signed", "failed", "never"].includes(status)
  ) {
    details.push({
      field: "status",
      message: "status 必须是 success、already_signed、failed 或 never",
    });
  }
  const cloudSign = url.searchParams.get("cloudSign");
  if (cloudSign !== null && cloudSign !== "true" && cloudSign !== "false") {
    details.push({ field: "cloudSign", message: "cloudSign 必须是 true 或 false" });
  }
  const searchRaw = url.searchParams.get("search");
  const search = searchRaw?.trim() ?? "";
  if (search.length > 100) {
    details.push({ field: "search", message: "搜索关键字不能超过 100 个字符" });
  }
  if (details.length > 0) throw validationError(details);

  const clauses = ["user_id = ?"];
  const params: unknown[] = [auth.user.id];
  if (game !== null) {
    clauses.push("game = ?");
    params.push(game);
  }
  if (status === "never") {
    clauses.push("last_status IS NULL");
  } else if (status !== null) {
    clauses.push("last_status = ?");
    params.push(status);
  }
  if (cloudSign !== null) {
    clauses.push("cloud_sign = ?");
    params.push(cloudSign === "true" ? 1 : 0);
  }
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    clauses.push(
      `(role_id LIKE ? ESCAPE '\\' OR COALESCE(nickname, '') LIKE ? ESCAPE '\\' OR server_id LIKE ? ESCAPE '\\' OR account_user_id LIKE ? ESCAPE '\\')`,
    );
    params.push(pattern, pattern, pattern, pattern);
  }
  const where = clauses.join(" AND ");
  const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS count FROM role_index WHERE ${where}`)
    .bind(...params)
    .first<{ count: number }>();
  const rows = await env.DB.prepare(
    `SELECT * FROM role_index WHERE ${where}
     ORDER BY CASE last_status
       WHEN 'failed' THEN 0
       WHEN 'success' THEN 1
       WHEN 'already_signed' THEN 2
       ELSE 3
     END ASC, updated_at DESC, role_key ASC
     LIMIT ? OFFSET ?`,
  )
    .bind(...params, limit, offset)
    .all<RoleIndexRow>();

  return jsonResponse({
    data: (rows.results ?? []).map(roleView),
    meta: {
      total: totalRow?.count ?? 0,
      limit,
      offset,
    },
  });
}

export async function handleRoleUpdate(
  request: Request,
  env: Env,
  roleParam: string,
): Promise<Response> {
  requireMethod(request, ["PATCH"]);
  const auth = await authenticate(request, env);
  const body = await readJsonBody(request, 16 * 1024);
  if (typeof body.cloudSign !== "boolean") {
    throw validationError([{ field: "cloudSign", message: "cloudSign 必须是布尔值" }]);
  }

  let key: string;
  try {
    key = decodeURIComponent(roleParam);
  } catch {
    key = roleParam;
  }
  if (!key) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在");

  let row = await env.DB.prepare(
    "SELECT * FROM role_index WHERE user_id = ? AND role_key = ?",
  )
    .bind(auth.user.id, key)
    .first<RoleIndexRow>();

  if (!row && !key.includes(":")) {
    const matches = await env.DB.prepare(
      "SELECT * FROM role_index WHERE user_id = ? AND role_id = ?",
    )
      .bind(auth.user.id, key)
      .all<RoleIndexRow>();
    const results = matches.results ?? [];
    if (results.length > 1) {
      throw new ApiError(
        409,
        "AMBIGUOUS_ROLE",
        "存在多个同名的游戏角色，请使用完整的 roleKey（game:roleId）",
      );
    }
    row = results[0] ?? null;
  }
  if (!row) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在");

  const now = nowIso();
  await env.DB.prepare(
    `UPDATE role_index SET cloud_sign = ?, updated_at = ? WHERE user_id = ? AND role_key = ?`,
  )
    .bind(body.cloudSign ? 1 : 0, now, auth.user.id, row.role_key)
    .run();
  const updated = await env.DB.prepare(
    "SELECT * FROM role_index WHERE user_id = ? AND role_key = ?",
  )
    .bind(auth.user.id, row.role_key)
    .first<RoleIndexRow>();
  await audit(env, auth.user.id, "role.toggle", {
    roleKey: row.role_key,
    cloudSign: body.cloudSign,
  });
  return jsonResponse({ role: roleView((updated ?? row) as RoleIndexRow) });
}

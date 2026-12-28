import { authenticate, validationError } from "./auth";
import {
  audit,
  makeRunId,
  readProfile,
  roleKey,
  runKey,
  runSummary,
  writeProfile,
} from "./db";
import { ApiError, type ErrorDetail, jsonResponse, readJsonBody, requireMethod } from "./http";
import { getDid } from "./fingerprint";
import { executeAttendance } from "./skland";
import { nowIso, sanitizeMessage, shanghaiDateKey } from "./time";
import type {
  CheckinStatus,
  CloudAccount,
  CloudProfile,
  Env,
  Game,
  RoleIndexRow,
  RunItemRow,
  RunKind,
  RunRow,
  UploadedRole,
} from "./types";

export interface RunTarget {
  roleKey: string;
  roleId: string;
  game: Game;
  serverId: string;
  accountUserId: string;
  nickname: string | null;
}

export function targetFromRoleRow(row: RoleIndexRow): RunTarget {
  return {
    roleKey: row.role_key,
    roleId: row.role_id,
    game: row.game,
    serverId: row.server_id,
    accountUserId: row.account_user_id,
    nickname: row.nickname,
  };
}

export interface RunDetailItem {
  roleKey: string;
  roleId: string;
  game: Game;
  accountUserId: string;
  nickname: string | null;
  status: "success" | "already_signed" | "failed";
  code: number | null;
  message: string | null;
  durationMs: number | null;
  finishedAt: string;
  credentialRefreshed: boolean;
  response: unknown;
}

export interface RunDetailFile {
  schemaVersion: 1;
  runId: string;
  userId: string;
  kind: RunKind;
  runDate: string;
  status: string;
  startedAt: string;
  finishedAt: string;
  counts: { total: number; succeeded: number; alreadySigned: number; failed: number };
  items: RunDetailItem[];
}

function clipResponse(data: unknown): unknown {
  if (data === undefined || data === null) return null;
  try {
    const serialized = JSON.stringify(data);
    if (serialized.length > 16_000) {
      return { truncated: true, size: serialized.length };
    }
    return data;
  } catch {
    return null;
  }
}

export interface ExecuteRunParams {
  runId: string;
  userId: string;
  kind: RunKind;
  runDate: string;
  trigger: string;
  startedAt: string;
  targets: RunTarget[];
  /** 本次任务共享的 dId；未提供时在任务开始时获取一次。 */
  did?: string;
}

interface RoleLookup {
  account: CloudAccount;
  role: UploadedRole;
}

function buildRoleLookup(profile: CloudProfile): Map<string, RoleLookup> {
  const map = new Map<string, RoleLookup>();
  for (const account of profile.accounts) {
    for (const role of account.roles) {
      map.set(`${account.userId}|${roleKey(role.game, role.roleId)}`, { account, role });
    }
  }
  return map;
}

export async function executeRun(env: Env, params: ExecuteRunParams): Promise<void> {
  const { runId, userId, kind, runDate, startedAt, targets } = params;
  const detailItems: RunDetailItem[] = [];
  const recorded = new Set<string>();
  const counts = { succeeded: 0, alreadySigned: 0, failed: 0 };
  let finishedAt = "";

  const recordItem = async (
    target: RunTarget,
    status: "success" | "already_signed" | "failed",
    code: number | null,
    message: string | null,
    durationMs: number,
    finishedAtValue: string,
  ): Promise<void> => {
    const cleanMessage = message === null ? null : sanitizeMessage(message, 500);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT OR REPLACE INTO run_items (
           run_id, user_id, role_key, role_id, game, account_user_id, nickname,
           status, code, message, duration_ms, finished_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        runId,
        userId,
        target.roleKey,
        target.roleId,
        target.game,
        target.accountUserId,
        target.nickname,
        status,
        code,
        cleanMessage,
        durationMs,
        finishedAtValue,
      ),
      env.DB.prepare(
        `UPDATE role_index
         SET last_status = ?, last_run_id = ?, last_run_date = ?, last_checked_at = ?,
             last_code = ?, last_error = ?, updated_at = ?
         WHERE user_id = ? AND role_key = ?`,
      ).bind(
        status,
        runId,
        runDate,
        finishedAtValue,
        code,
        status === "failed" ? cleanMessage : null,
        finishedAtValue,
        userId,
        target.roleKey,
      ),
    ]);
    recorded.add(target.roleKey);
  };

  try {
    const profile = await readProfile(env, userId);
    if (!profile) throw new Error("云端数据不存在，请重新上传");
    const lookup = buildRoleLookup(profile);

    // 整个任务只获取一次设备指纹 dId，后续所有角色共享，不再逐角色重复请求。
    let runDid = params.did?.trim() || "";
    if (!runDid) {
      try {
        runDid = await getDid(env);
      } catch (error) {
        console.warn("Failed to acquire dId for run, falling back to per-call resolution", {
          runId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    for (const target of targets) {
      const itemStarted = Date.now();
      const found = lookup.get(`${target.accountUserId}|${target.roleKey}`);
      let status: "success" | "already_signed" | "failed" = "failed";
      let code: number | null = -1;
      let message = "云端数据缺少对应账号或角色凭据";
      let credentialRefreshed = false;
      let response: unknown = null;

      if (found) {
        const { account, role } = found;
        const result = await executeAttendance(
          env,
          { cred: account.cred, token: account.token, hytoken: account.hytoken },
          {
            roleId: target.roleId,
            serverId: target.serverId,
            game: target.game,
            bindingUid: role.bindingUid,
          },
          { did: runDid || undefined },
        );
        status = result.ok ? result.outcome : "failed";
        code = result.code;
        message = result.message;
        credentialRefreshed = result.refreshedCredential;
        response = result.ok ? clipResponse(result.data) : null;

        if (result.refreshedCredential && (result.cred !== account.cred || result.token !== account.token)) {
          account.cred = result.cred;
          account.token = result.token;
          try {
            await writeProfile(env, userId, profile);
          } catch (error) {
            console.warn("Failed to persist refreshed credentials to R2", error);
          }
        }
      }

      const itemFinished = nowIso();
      const durationMs = Math.max(0, Date.now() - itemStarted);
      await recordItem(target, status, code, message, durationMs, itemFinished);
      if (status === "success") counts.succeeded += 1;
      else if (status === "already_signed") counts.alreadySigned += 1;
      else counts.failed += 1;

      detailItems.push({
        roleKey: target.roleKey,
        roleId: target.roleId,
        game: target.game,
        accountUserId: target.accountUserId,
        nickname: target.nickname,
        status,
        code,
        message: sanitizeMessage(message, 500),
        durationMs,
        finishedAt: itemFinished,
        credentialRefreshed,
        response,
      });
    }

    finishedAt = nowIso();
    const detail: RunDetailFile = {
      schemaVersion: 1,
      runId,
      userId,
      kind,
      runDate,
      status: "completed",
      startedAt,
      finishedAt,
      counts: { total: targets.length, ...counts },
      items: detailItems,
    };
    try {
      await env.DATA.put(runKey(userId, runId), JSON.stringify(detail), {
        httpMetadata: { contentType: "application/json; charset=utf-8" },
      });
    } catch (error) {
      console.warn("Failed to write run detail to R2", { runId, error });
    }
    await env.DB.prepare(
      `UPDATE runs
       SET status = 'completed', succeeded = ?, already_signed = ?, failed = ?,
           finished_at = ?, error = NULL
       WHERE id = ?`,
    )
      .bind(counts.succeeded, counts.alreadySigned, counts.failed, finishedAt, runId)
      .run();
  } catch (error) {
    const reason = sanitizeMessage(
      error instanceof Error ? error.message : String(error),
      300,
    );
    const failureMessage = sanitizeMessage(`运行中断: ${reason}`, 500);
    console.error("Run execution aborted", { runId, userId, reason });
    finishedAt = nowIso();

    for (const target of targets) {
      if (recorded.has(target.roleKey)) continue;
      try {
        const briefMessage = sanitizeMessage(`未能执行: ${reason}`, 500);
        await recordItem(target, "failed", -1, briefMessage, 0, finishedAt);
        counts.failed += 1;
        detailItems.push({
          roleKey: target.roleKey,
          roleId: target.roleId,
          game: target.game,
          accountUserId: target.accountUserId,
          nickname: target.nickname,
          status: "failed",
          code: -1,
          message: briefMessage,
          durationMs: 0,
          finishedAt,
          credentialRefreshed: false,
          response: null,
        });
      } catch (innerError) {
        console.error("Failed to record aborted run item", { runId, error: innerError });
      }
    }

    const detail: RunDetailFile = {
      schemaVersion: 1,
      runId,
      userId,
      kind,
      runDate,
      status: "failed",
      startedAt,
      finishedAt,
      counts: { total: targets.length, ...counts },
      items: detailItems,
    };
    try {
      await env.DATA.put(runKey(userId, runId), JSON.stringify(detail), {
        httpMetadata: { contentType: "application/json; charset=utf-8" },
      });
    } catch (innerError) {
      console.warn("Failed to write failed run detail to R2", { runId, error: innerError });
    }
    try {
      await env.DB.prepare(
        `UPDATE runs
         SET status = 'failed', succeeded = ?, already_signed = ?, failed = ?,
             finished_at = ?, error = ?
         WHERE id = ?`,
      )
        .bind(counts.succeeded, counts.alreadySigned, counts.failed, finishedAt, failureMessage, runId)
        .run();
    } catch (innerError) {
      console.error("Failed to finalize failed run", { runId, error: innerError });
    }
  }
}

export async function createRunningRun(
  env: Env,
  input: {
    runId: string;
    userId: string;
    kind: RunKind;
    runDate: string;
    trigger: string;
    total: number;
    startedAt: string;
    r2Key: string;
  },
): Promise<boolean> {
  const result = await env.DB.prepare(
    `INSERT INTO runs (id, user_id, kind, run_date, status, trigger, total, started_at, r2_key)
     SELECT ?, ?, ?, ?, 'running', ?, ?, ?, ?
     WHERE NOT EXISTS (
       SELECT 1 FROM runs WHERE user_id = ? AND status = 'running'
     )`,
  )
    .bind(
      input.runId,
      input.userId,
      input.kind,
      input.runDate,
      input.trigger,
      input.total,
      input.startedAt,
      input.r2Key,
      input.userId,
    )
    .run();
  const changes = result.meta?.changes ?? 0;
  return changes > 0;
}

async function getActiveRun(env: Env, userId: string): Promise<RunRow | null> {
  return env.DB.prepare(
    `SELECT * FROM runs WHERE user_id = ? AND status = 'running' ORDER BY started_at DESC LIMIT 1`,
  )
    .bind(userId)
    .first<RunRow>();
}

function parseListQuery(url: URL): { limit: number; offset: number } {
  const details: ErrorDetail[] = [];
  const rawLimit = url.searchParams.get("limit");
  const rawOffset = url.searchParams.get("offset");
  let limit = 20;
  let offset = 0;
  if (rawLimit !== null) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      details.push({ field: "limit", message: "limit 必须是 1-100 之间的整数" });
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

export async function handleCheckins(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (request.method === "POST") {
    throw new ApiError(
      405,
      "MANUAL_CHECKIN_DISABLED",
      "不允许手动签到，云端仅在每日 UTC+8 08:00 自动签到、16:00 重试失败角色",
    );
  }
  requireMethod(request, ["GET"]);
  const auth = await authenticate(request, env);
  const user = auth.user;

  if (request.method === "GET") {
    const url = new URL(request.url);
    const { limit, offset } = parseListQuery(url);
    const details: ErrorDetail[] = [];
    const kind = url.searchParams.get("kind");
    const status = url.searchParams.get("status");
    if (kind !== null && !["manual", "schedule", "retry"].includes(kind)) {
      details.push({ field: "kind", message: "kind 必须是 manual、schedule 或 retry" });
    }
    if (status !== null && !["running", "completed", "failed", "skipped"].includes(status)) {
      details.push({
        field: "status",
        message: "status 必须是 running、completed、failed 或 skipped",
      });
    }
    if (details.length > 0) throw validationError(details);

    const clauses = ["user_id = ?"];
    const params: unknown[] = [user.id];
    if (kind !== null) {
      clauses.push("kind = ?");
      params.push(kind);
    }
    if (status !== null) {
      clauses.push("status = ?");
      params.push(status);
    }
    const where = clauses.join(" AND ");
    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS count FROM runs WHERE ${where}`)
      .bind(...params)
      .first<{ count: number }>();
    const rows = await env.DB.prepare(
      `SELECT * FROM runs WHERE ${where} ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?`,
    )
      .bind(...params, limit, offset)
      .all<RunRow>();
    return jsonResponse({
      data: (rows.results ?? []).map(runSummary),
      meta: {
        total: totalRow?.count ?? 0,
        limit,
        offset,
      },
    });
  }

  // POST /api/v1/checkins
  const body = await readJsonBody(request, 64 * 1024, { allowEmpty: true });
  let requestedKeys: string[] | null = null;
  if (body.roleKeys !== undefined) {
    if (
      !Array.isArray(body.roleKeys) ||
      body.roleKeys.some((key) => typeof key !== "string" || !key.trim())
    ) {
      throw validationError([{ field: "roleKeys", message: "必须是字符串数组" }]);
    }
    if (body.roleKeys.length === 0) {
      throw validationError([{ field: "roleKeys", message: "roleKeys 不能为空数组，省略该字段表示全部角色" }]);
    }
    if (body.roleKeys.length > 200) {
      throw validationError([{ field: "roleKeys", message: "最多指定 200 个角色" }]);
    }
    requestedKeys = Array.from(new Set((body.roleKeys as string[]).map((key) => key.trim())));
  }

  if (!user.consent_granted) {
    throw new ApiError(409, "CONSENT_REQUIRED", "尚未同意云端数据托管或已撤回同意，请先上传数据");
  }
  if (!user.data_uploaded_at) {
    throw new ApiError(409, "DATA_NOT_UPLOADED", "云端数据尚未上传，请先上传数据");
  }

  try {
    const loadedProfile = await readProfile(env, user.id);
    if (!loadedProfile) {
      throw new ApiError(409, "DATA_NOT_UPLOADED", "云端数据不存在，请重新上传");
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(500, "DATA_CORRUPTED", `云端数据文件无法解析: ${sanitizeMessage(error, 160)}`);
  }

  const roleRows = await env.DB.prepare(
    "SELECT * FROM role_index WHERE user_id = ? ORDER BY game ASC, account_user_id ASC, role_id ASC",
  )
    .bind(user.id)
    .all<RoleIndexRow>();
  let targets = (roleRows.results ?? []).map(targetFromRoleRow);

  if (requestedKeys) {
    const availableKeys = new Set<string>();
    for (const row of roleRows.results ?? []) {
      availableKeys.add(row.role_key);
    }
    const unknown = requestedKeys.filter((key) => !availableKeys.has(key));
    if (unknown.length > 0) {
      throw validationError(
        unknown.map((key) => ({ field: "roleKeys", message: `找不到角色 ${key}` })),
      );
    }
    const wanted = new Set(requestedKeys);
    targets = targets.filter((target) => wanted.has(target.roleKey));
  }

  if (targets.length === 0) {
    throw new ApiError(409, "NO_ROLES", "没有可签到的角色，请先上传包含角色的数据");
  }

  const active = await getActiveRun(env, user.id);
  if (active) {
    throw new ApiError(409, "RUN_IN_PROGRESS", "已有签到任务正在执行，请稍后再试", [
      { field: "runId", message: active.id },
    ]);
  }

  const startedAt = nowIso();
  const runId = makeRunId();
  const runDate = shanghaiDateKey(startedAt);
  const created = await createRunningRun(env, {
    runId,
    userId: user.id,
    kind: "manual",
    runDate,
    trigger: "manual",
    total: targets.length,
    startedAt,
    r2Key: runKey(user.id, runId),
  });
  if (!created) {
    const nowActive = await getActiveRun(env, user.id);
    throw new ApiError(409, "RUN_IN_PROGRESS", "已有签到任务正在执行，请稍后再试", [
      { field: "runId", message: nowActive?.id ?? "unknown" },
    ]);
  }

  await audit(env, user.id, "checkin.manual", {
    runId,
    total: targets.length,
    filtered: requestedKeys !== null,
  });

  ctx.waitUntil(
    executeRun(env, {
      runId,
      userId: user.id,
      kind: "manual",
      runDate,
      trigger: "manual",
      startedAt,
      targets,
    }).catch((error) => {
      console.error("Manual run execution failed unexpectedly", { runId, error });
    }),
  );

  const runRow: RunRow = {
    id: runId,
    user_id: user.id,
    kind: "manual",
    run_date: runDate,
    status: "running",
    trigger: "manual",
    total: targets.length,
    succeeded: 0,
    already_signed: 0,
    failed: 0,
    started_at: startedAt,
    finished_at: null,
    r2_key: runKey(user.id, runId),
    error: null,
  };
  return jsonResponse(
    { run: runSummary(runRow) },
    202,
    { Location: `/api/v1/checkins/${runId}` },
  );
}

export interface CheckinDetailItem {
  roleKey: string;
  roleId: string;
  game: Game;
  accountUserId: string;
  nickname: string | null;
  status: CheckinStatus;
  code: number | null;
  message: string | null;
  durationMs: number | null;
  finishedAt: string;
  credentialRefreshed: boolean;
  response: unknown;
}

/** 读取任意签到任务的逐角色结果（D1 摘要 + R2 详情），供本人与管理员接口复用。 */
export async function loadRunItems(env: Env, run: RunRow): Promise<CheckinDetailItem[]> {
  const itemRows = await env.DB.prepare(
    "SELECT * FROM run_items WHERE run_id = ? ORDER BY finished_at ASC, role_key ASC",
  )
    .bind(run.id)
    .all<RunItemRow>();

  const detailsByKey = new Map<string, RunDetailItem>();
  if (run.r2_key) {
    try {
      const object = await env.DATA.get(run.r2_key);
      if (object) {
        const parsed = (await object.json()) as Partial<RunDetailFile>;
        if (Array.isArray(parsed.items)) {
          for (const item of parsed.items) {
            if (item && typeof item.roleKey === "string") {
              detailsByKey.set(item.roleKey, item as RunDetailItem);
            }
          }
        }
      }
    } catch (error) {
      console.warn("Failed to read run detail from R2", { runId: run.id, error });
    }
  }

  return (itemRows.results ?? []).map((row) => {
    const detail = detailsByKey.get(row.role_key);
    return {
      roleKey: row.role_key,
      roleId: row.role_id,
      game: row.game,
      accountUserId: row.account_user_id,
      nickname: row.nickname,
      status: row.status,
      code: row.code,
      message: row.message,
      durationMs: row.duration_ms,
      finishedAt: row.finished_at,
      credentialRefreshed: Boolean(detail?.credentialRefreshed),
      response: detail?.response ?? null,
    };
  });
}

export async function handleCheckinDetail(
  request: Request,
  env: Env,
  runId: string,
): Promise<Response> {
  requireMethod(request, ["GET"]);
  const auth = await authenticate(request, env);
  const run = await env.DB.prepare("SELECT * FROM runs WHERE id = ? AND user_id = ?")
    .bind(runId, auth.user.id)
    .first<RunRow>();
  if (!run) throw new ApiError(404, "RUN_NOT_FOUND", "签到记录不存在");

  const items = await loadRunItems(env, run);

  return jsonResponse({
    run: runSummary(run),
    items,
  });
}

import {
  audit,
  makeRunId,
  readProfile,
  runKey,
} from "./db";
import { createRunningRun, executeRun, targetFromRoleRow } from "./attendance";
import type { ExecuteRunParams } from "./attendance";
import { getDid } from "./fingerprint";
import { PRIMARY_CRON, RETRY_CRON, nowIso, sanitizeMessage, shanghaiDateKey } from "./time";
import type { Env, RoleIndexRow, RunKind, UserRow } from "./types";

async function listEligibleUsers(env: Env): Promise<UserRow[]> {
  const users: UserRow[] = [];
  const pageSize = 100;
  let offset = 0;
  for (;;) {
    const page = await env.DB.prepare(
      `SELECT * FROM users
       WHERE cloud_enabled = 1 AND consent_granted = 1 AND data_uploaded_at IS NOT NULL
         AND banned_at IS NULL
       ORDER BY created_at ASC
       LIMIT ? OFFSET ?`,
    )
      .bind(pageSize, offset)
      .all<UserRow>();
    const results = page.results ?? [];
    users.push(...results);
    if (results.length < pageSize) break;
    offset += pageSize;
  }
  return users;
}

async function insertSkippedRun(
  env: Env,
  input: {
    userId: string;
    kind: RunKind;
    runDate: string;
    trigger: string;
    total: number;
    error: string;
  },
): Promise<void> {
  const now = nowIso();
  const runId = makeRunId();
  try {
    await env.DB.prepare(
      `INSERT INTO runs (
         id, user_id, kind, run_date, status, trigger, total,
         started_at, finished_at, r2_key, error
       ) VALUES (?, ?, ?, ?, 'skipped', ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        runId,
        input.userId,
        input.kind,
        input.runDate,
        input.trigger,
        input.total,
        now,
        now,
        runKey(input.userId, runId),
        input.error,
      )
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.toLowerCase().includes("unique")) {
      console.warn("Failed to insert skipped run", { userId: input.userId, error });
    }
  }
}

async function runPool(
  env: Env,
  plans: ExecuteRunParams[],
  concurrency = 4,
): Promise<void> {
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, plans.length) }, async () => {
    for (;;) {
      const current = index;
      index += 1;
      const plan = plans[current];
      if (!plan) return;
      try {
        await executeRun(env, plan);
      } catch (error) {
        console.error("Scheduled run failed unexpectedly", {
          runId: plan.runId,
          userId: plan.userId,
          error,
        });
      }
    }
  });
  await Promise.all(workers);
}

export async function runScheduledTick(
  env: Env,
  kind: "schedule" | "retry",
  scheduledTimeMs: number,
  ctx: Pick<ExecutionContext, "waitUntil">,
): Promise<void> {
  const trigger = kind === "retry" ? "cron:16:00" : "cron:08:00";
  const runDate = shanghaiDateKey(scheduledTimeMs);
  const now = nowIso();

  try {
    await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now).run();
  } catch (error) {
    console.warn("Failed to clean expired sessions", error);
  }

  const users = await listEligibleUsers(env);
  const plans: ExecuteRunParams[] = [];

  // 同一轮定时任务只获取一次 dId，由该轮所有用户/角色共享。
  let tickDid: string | undefined;
  if (users.length > 0) {
    try {
      tickDid = await getDid(env);
    } catch (error) {
      console.warn("Failed to acquire dId for scheduled tick, falling back per run", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  for (const user of users) {
    const existing = await env.DB.prepare(
      "SELECT id FROM runs WHERE user_id = ? AND run_date = ? AND kind = ? LIMIT 1",
    )
      .bind(user.id, runDate, kind)
      .first<{ id: string }>();
    if (existing) continue;

    const active = await env.DB.prepare(
      "SELECT id FROM runs WHERE user_id = ? AND status = 'running' ORDER BY started_at DESC LIMIT 1",
    )
      .bind(user.id)
      .first<{ id: string }>();
    if (active) {
      await audit(env, user.id, `${kind}.skipped`, {
        date: runDate,
        reason: "run_in_progress",
        activeRunId: active.id,
      });
      continue;
    }

    let profileOk = true;
    try {
      const profile = await readProfile(env, user.id);
      if (!profile) profileOk = false;
    } catch {
      profileOk = false;
    }
    if (!profileOk) {
      await insertSkippedRun(env, {
        userId: user.id,
        kind,
        runDate,
        trigger,
        total: 0,
        error: "云端数据不存在或无法解析，已跳过本次定时签到",
      });
      await audit(env, user.id, `${kind}.skipped`, {
        date: runDate,
        reason: "profile_missing_or_corrupt",
      });
      continue;
    }

    const targetRows =
      kind === "schedule"
        ? await env.DB.prepare(
            `SELECT * FROM role_index WHERE user_id = ? AND cloud_sign = 1
             ORDER BY game ASC, account_user_id ASC, role_id ASC`,
          )
            .bind(user.id)
            .all<RoleIndexRow>()
        : await env.DB.prepare(
            `SELECT * FROM role_index
             WHERE user_id = ? AND cloud_sign = 1 AND last_status = 'failed' AND last_run_date = ?
             ORDER BY game ASC, account_user_id ASC, role_id ASC`,
          )
            .bind(user.id, runDate)
            .all<RoleIndexRow>();

    const targets = (targetRows.results ?? []).map(targetFromRoleRow);
    if (targets.length === 0) continue;

    const runId = makeRunId();
    const startedAt = nowIso();
    let created = false;
    try {
      created = await createRunningRun(env, {
        runId,
        userId: user.id,
        kind,
        runDate,
        trigger,
        total: targets.length,
        startedAt,
        r2Key: runKey(user.id, runId),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.toLowerCase().includes("unique")) {
        continue;
      }
      console.error("Failed to create scheduled run", { userId: user.id, kind, error });
      continue;
    }
    if (!created) {
      await audit(env, user.id, `${kind}.skipped`, {
        date: runDate,
        reason: "run_in_progress",
      });
      continue;
    }

    plans.push({
      runId,
      userId: user.id,
      kind,
      runDate,
      trigger,
      startedAt,
      targets,
      did: tickDid,
    });
    await audit(env, user.id, `${kind}.run`, { runId, date: runDate, total: targets.length });
  }

  if (plans.length > 0) {
    ctx.waitUntil(runPool(env, plans, 4));
  }
}

export async function handleScheduled(
  controller: ScheduledController,
  env: Env,
  ctx: ExecutionContext,
): Promise<void> {
  const scheduledTimeMs = controller.scheduledTime ?? Date.now();
  if (controller.cron === PRIMARY_CRON) {
    await runScheduledTick(env, "schedule", scheduledTimeMs, ctx);
    return;
  }
  if (controller.cron === RETRY_CRON) {
    await runScheduledTick(env, "retry", scheduledTimeMs, ctx);
    return;
  }
  console.warn("Ignoring unknown cron expression", sanitizeMessage(controller.cron, 80));
}

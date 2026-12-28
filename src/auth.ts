import {
  hashPassword,
  randomToken,
  sha256Hex,
  verifyPassword,
} from "./crypto";
import {
  audit,
  deleteUserAccount,
  getRequiredConsentVersion,
  getUserById,
  isRegistrationEnabled,
  makeUserId,
  publicUser,
  SESSION_TTL_MS,
} from "./db";
import { ApiError, type ErrorDetail, jsonResponse, readJsonBody, requireMethod } from "./http";
import { nowIso } from "./time";
import { verifyTurnstile } from "./turnstile";
import type { AuthContext, Env, UserRow } from "./types";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUMMY_SALT = "A".repeat(22);
const DUMMY_HASH = "A".repeat(43);

export function validationError(details: ErrorDetail[]): ApiError {
  return new ApiError(400, "VALIDATION_ERROR", "请求参数校验失败", details);
}

function validatePasswordValue(
  value: unknown,
  field: string,
  details: ErrorDetail[],
): string | null {
  if (typeof value !== "string" || value.length === 0) {
    details.push({ field, message: "密码不能为空" });
    return null;
  }
  if (value.length < 8) {
    details.push({ field, message: "密码长度至少为 8 位" });
    return null;
  }
  if (value.length > 128) {
    details.push({ field, message: "密码长度不能超过 128 位" });
    return null;
  }
  return value;
}

export async function authenticate(request: Request, env: Env): Promise<AuthContext> {
  const header = request.headers.get("authorization");
  if (!header) {
    throw new ApiError(401, "UNAUTHORIZED", "缺少 Authorization: Bearer <token> 认证头");
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  if (!token) {
    throw new ApiError(401, "UNAUTHORIZED", "Authorization 头格式应为 Bearer <token>");
  }

  const tokenHash = sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT u.*, s.expires_at AS session_expires_at, s.last_used_at AS session_last_used_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<UserRow & { session_expires_at: string; session_last_used_at: string }>();

  if (!row) {
    throw new ApiError(401, "SESSION_INVALID", "登录会话不存在或已失效，请重新登录");
  }
  if (Date.parse(row.session_expires_at) <= Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    throw new ApiError(401, "SESSION_INVALID", "登录会话已过期，请重新登录");
  }
  if (row.banned_at) {
    throw new ApiError(
      403,
      "ACCOUNT_BANNED",
      row.ban_reason ? `账号已被封禁：${row.ban_reason}` : "账号已被封禁，请联系管理员",
    );
  }

  const lastUsed = Date.parse(row.session_last_used_at);
  if (!Number.isFinite(lastUsed) || Date.now() - lastUsed > 5 * 60 * 1000) {
    await env.DB.prepare("UPDATE sessions SET last_used_at = ? WHERE token_hash = ?")
      .bind(nowIso(), tokenHash)
      .run();
  }

  const { session_expires_at: _expires, session_last_used_at: _lastUsed, ...user } = row;
  return { user, tokenHash };
}

/** 管理员权限校验：必须已登录且 users.is_admin = 1。 */
export async function requireAdmin(request: Request, env: Env): Promise<AuthContext> {
  const auth = await authenticate(request, env);
  if (!auth.user.is_admin) {
    throw new ApiError(403, "FORBIDDEN", "需要管理员权限");
  }
  return auth;
}

async function createSession(
  request: Request,
  env: Env,
  userId: string,
): Promise<{ token: string; expiresAt: string }> {
  const token = randomToken(32);
  const tokenHash = sha256Hex(token);
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 300) || null;
  await env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_used_at, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(tokenHash, userId, createdAt, expiresAt, createdAt, userAgent)
    .run();
  return { token, expiresAt };
}

export async function handleRegister(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["POST"]);
  if (!(await isRegistrationEnabled(env))) {
    throw new ApiError(403, "REGISTRATION_DISABLED", "新账号注册已关闭，请联系管理员");
  }
  const body = await readJsonBody(request);
  const details: ErrorDetail[] = [];

  const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!rawEmail) details.push({ field: "email", message: "邮箱不能为空" });
  else if (rawEmail.length > 254 || !EMAIL_PATTERN.test(rawEmail)) {
    details.push({ field: "email", message: "邮箱格式不正确" });
  }
  const password = validatePasswordValue(body.password, "password", details);

  let displayName: string | null = null;
  if (body.displayName !== undefined && body.displayName !== null) {
    if (typeof body.displayName !== "string") {
      details.push({ field: "displayName", message: "显示名称必须是字符串" });
    } else {
      const trimmed = body.displayName.trim();
      if (trimmed.length > 40) {
        details.push({ field: "displayName", message: "显示名称不能超过 40 个字符" });
      } else {
        displayName = trimmed || null;
      }
    }
  }
  if (details.length > 0 || !password) throw validationError(details);
  await verifyTurnstile(request, env, body.turnstileToken, "register");

  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
    .bind(rawEmail)
    .first<{ id: string }>();
  if (existing) throw new ApiError(409, "EMAIL_TAKEN", "该邮箱已注册");

  const { hash, salt, iterations } = await hashPassword(password);
  const userId = makeUserId();
  const now = nowIso();
  try {
    await env.DB.prepare(
      `INSERT INTO users (id, email, display_name, password_hash, password_salt, password_iterations, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(userId, rawEmail, displayName, hash, salt, iterations, now, now)
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("unique")) {
      throw new ApiError(409, "EMAIL_TAKEN", "该邮箱已注册");
    }
    throw error;
  }

  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now).run();
  const session = await createSession(request, env, userId);
  const user = await getUserById(env, userId);
  await audit(env, userId, "auth.register", { email: rawEmail });
  return jsonResponse(
    {
      token: session.token,
      tokenType: "Bearer",
      expiresAt: session.expiresAt,
      user: publicUser(user as UserRow),
    },
    201,
  );
}

export async function handleLogin(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["POST"]);
  const body = await readJsonBody(request);
  const details: ErrorDetail[] = [];
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email) details.push({ field: "email", message: "邮箱不能为空" });
  if (typeof body.password !== "string" || !body.password) {
    details.push({ field: "password", message: "密码不能为空" });
  }
  if (details.length > 0) throw validationError(details);
  const password = body.password as string;
  await verifyTurnstile(request, env, body.turnstileToken, "login");

  const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?")
    .bind(email)
    .first<UserRow>();
  if (!user) {
    await verifyPassword(password, DUMMY_SALT, DUMMY_HASH, 100_000);
    throw new ApiError(401, "INVALID_CREDENTIALS", "邮箱或密码错误");
  }

  const valid = await verifyPassword(
    password,
    user.password_salt,
    user.password_hash,
    user.password_iterations,
  );
  if (!valid) throw new ApiError(401, "INVALID_CREDENTIALS", "邮箱或密码错误");
  if (user.banned_at) {
    throw new ApiError(
      403,
      "ACCOUNT_BANNED",
      user.ban_reason ? `账号已被封禁：${user.ban_reason}` : "账号已被封禁，请联系管理员",
    );
  }

  const now = nowIso();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now).run();
  const session = await createSession(request, env, user.id);
  await env.DB.prepare("UPDATE users SET updated_at = ? WHERE id = ?").bind(now, user.id).run();
  await audit(env, user.id, "auth.login", null);
  return jsonResponse({
    token: session.token,
    tokenType: "Bearer",
    expiresAt: session.expiresAt,
    user: publicUser(user),
  });
}

export async function handleLogout(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["POST"]);
  const auth = await authenticate(request, env);
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(auth.tokenHash).run();
  await audit(env, auth.user.id, "auth.logout", null);
  return jsonResponse({ ok: true });
}

export async function handleMe(request: Request, env: Env): Promise<Response> {
  const auth = await authenticate(request, env);

  if (request.method === "GET") {
    return jsonResponse({
      user: publicUser(auth.user),
      requiredConsentVersion: getRequiredConsentVersion(env),
      serverTime: nowIso(),
    });
  }

  if (request.method === "PATCH") {
    const body = await readJsonBody(request);
    const details: ErrorDetail[] = [];
    const sets: string[] = [];
    const values: unknown[] = [];

    if (body.displayName !== undefined) {
      if (body.displayName === null) {
        sets.push("display_name = ?");
        values.push(null);
      } else if (typeof body.displayName === "string") {
        const trimmed = body.displayName.trim();
        if (trimmed.length > 40) {
          details.push({ field: "displayName", message: "显示名称不能超过 40 个字符" });
        } else {
          sets.push("display_name = ?");
          values.push(trimmed || null);
        }
      } else {
        details.push({ field: "displayName", message: "显示名称必须是字符串或 null" });
      }
    }
    if (body.cloudEnabled !== undefined) {
      if (typeof body.cloudEnabled !== "boolean") {
        details.push({ field: "cloudEnabled", message: "cloudEnabled 必须是布尔值" });
      } else {
        sets.push("cloud_enabled = ?");
        values.push(body.cloudEnabled ? 1 : 0);
      }
    }
    if (details.length > 0) throw validationError(details);
    if (sets.length === 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "没有可更新的字段");
    }

    const now = nowIso();
    sets.push("updated_at = ?");
    values.push(now, auth.user.id);
    await env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`)
      .bind(...values)
      .run();
    await audit(env, auth.user.id, "user.update", { fields: Object.keys(body) });
    const user = await getUserById(env, auth.user.id);
    return jsonResponse({ user: publicUser(user as UserRow) });
  }

  if (request.method === "DELETE") {
    const body = await readJsonBody(request);
    if (typeof body.password !== "string" || !body.password) {
      throw new ApiError(400, "VALIDATION_ERROR", "删除账户需要提供密码", [
        { field: "password", message: "密码不能为空" },
      ]);
    }
    const valid = await verifyPassword(
      body.password,
      auth.user.password_salt,
      auth.user.password_hash,
      auth.user.password_iterations,
    );
    if (!valid) throw new ApiError(401, "INVALID_PASSWORD", "密码不正确，无法删除账户");

    await deleteUserAccount(env, auth.user.id);
    return new Response(null, { status: 204 });
  }

  throw new ApiError(405, "METHOD_NOT_ALLOWED", `Method ${request.method} is not allowed`);
}

export async function handleChangePassword(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["POST"]);
  const auth = await authenticate(request, env);
  const body = await readJsonBody(request);
  const details: ErrorDetail[] = [];

  if (typeof body.currentPassword !== "string" || !body.currentPassword) {
    details.push({ field: "currentPassword", message: "当前密码不能为空" });
  }
  const newPassword = validatePasswordValue(body.newPassword, "newPassword", details);
  if (details.length > 0 || !newPassword) throw validationError(details);
  if (body.currentPassword === newPassword) {
    throw new ApiError(400, "VALIDATION_ERROR", "新密码不能与当前密码相同", [
      { field: "newPassword", message: "新密码不能与当前密码相同" },
    ]);
  }

  const valid = await verifyPassword(
    body.currentPassword as string,
    auth.user.password_salt,
    auth.user.password_hash,
    auth.user.password_iterations,
  );
  if (!valid) throw new ApiError(401, "INVALID_PASSWORD", "当前密码不正确");

  const { hash, salt, iterations } = await hashPassword(newPassword);
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?, updated_at = ? WHERE id = ?`,
    ).bind(hash, salt, iterations, now, auth.user.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(
      auth.user.id,
      auth.tokenHash,
    ),
  ]);
  await audit(env, auth.user.id, "user.password_change", null);
  return jsonResponse({ ok: true });
}

import { authenticate } from "./auth";
import { audit, getUserById, publicUser, userAvatarR2Key } from "./db";
import { ApiError, jsonResponse, requireMethod } from "./http";
import { verifyTurnstile } from "./turnstile";
import { nowIso } from "./time";
import type { Env, UserRow } from "./types";

/** 头像上传大小上限（前端会先裁剪压缩到 256×256）。 */
const MAX_AVATAR_BYTES = 1024 * 1024;
/** 表单字段与边界开销容差。 */
const FORM_OVERHEAD_BYTES = 64 * 1024;
const TURNSTILE_ACTION = "avatar";
const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";

export function detectImageType(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

async function currentUserResponse(env: Env, userId: string): Promise<Response> {
  const user = await getUserById(env, userId);
  if (!user) throw new ApiError(401, "SESSION_INVALID", "登录会话已失效，请重新登录");
  return jsonResponse({ user: publicUser(user as UserRow) });
}

/**
 * 当前用户的自定义头像：
 * - `PUT`（multipart/form-data，字段 `file` + `turnstileToken`）：校验 Turnstile 后写入 R2；
 * - `DELETE`：移除头像。
 */
export async function handleMyAvatar(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["PUT", "DELETE"]);
  const auth = await authenticate(request, env);
  const key = userAvatarR2Key(auth.user.id);

  if (request.method === "DELETE") {
    await env.DATA.delete(key);
    const now = nowIso();
    await env.DB.prepare(
      "UPDATE users SET avatar_updated_at = NULL, updated_at = ? WHERE id = ?",
    )
      .bind(now, auth.user.id)
      .run();
    await audit(env, auth.user.id, "user.avatar.delete", null);
    return currentUserResponse(env, auth.user.id);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(contentLength) && contentLength > MAX_AVATAR_BYTES + FORM_OVERHEAD_BYTES) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "头像文件不能超过 1 MB");
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "请求体必须是 multipart/form-data");
  }

  const turnstileToken = form.get("turnstileToken");
  await verifyTurnstile(
    request,
    env,
    typeof turnstileToken === "string" ? turnstileToken : undefined,
    TURNSTILE_ACTION,
  );

  const file = form.get("file");
  if (!file || typeof file === "string") {
    throw new ApiError(400, "VALIDATION_ERROR", "缺少头像文件（file）", [
      { field: "file", message: "必须上传图片文件" },
    ]);
  }
  if (file.size === 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "头像文件为空", [
      { field: "file", message: "头像文件不能为空" },
    ]);
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "头像文件不能超过 1 MB");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const contentType = detectImageType(bytes);
  if (!contentType) {
    throw new ApiError(400, "VALIDATION_ERROR", "头像仅支持 JPEG、PNG 或 WebP 图片", [
      { field: "file", message: "文件内容不是受支持的图片格式" },
    ]);
  }

  await env.DATA.put(key, bytes, {
    httpMetadata: { contentType, cacheControl: IMMUTABLE_CACHE },
    customMetadata: { userId: auth.user.id },
  });
  const now = nowIso();
  await env.DB.prepare(
    "UPDATE users SET avatar_updated_at = ?, updated_at = ? WHERE id = ?",
  )
    .bind(now, now, auth.user.id)
    .run();
  await audit(env, auth.user.id, "user.avatar.update", {
    size: bytes.byteLength,
    contentType,
  });
  return currentUserResponse(env, auth.user.id);
}

/** 公开读取用户头像（URL 带 `?v=<更新时间>`，内容更新即换 URL，可长期缓存）。 */
export async function handleUserAvatar(
  request: Request,
  env: Env,
  userId: string,
): Promise<Response> {
  requireMethod(request, ["GET"]);
  const user = await getUserById(env, userId);
  if (!user || !user.avatar_updated_at) {
    throw new ApiError(404, "NOT_FOUND", "头像不存在");
  }
  const object = await env.DATA.get(userAvatarR2Key(userId));
  if (!object) throw new ApiError(404, "NOT_FOUND", "头像不存在");

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/octet-stream");
  headers.set("Cache-Control", IMMUTABLE_CACHE);
  if (object.httpEtag) headers.set("ETag", object.httpEtag);
  return new Response(object.body, { status: 200, headers });
}

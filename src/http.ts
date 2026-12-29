import type { Env } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ErrorDetail {
  field?: string;
  message: string;
}

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    const body: Record<string, unknown> = {
      error: error.message,
      code: error.code,
    };
    if (error.details !== undefined) body.details = error.details;
    return jsonResponse(body, error.status);
  }

  console.error("Unhandled API error", error);
  return jsonResponse(
    {
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    },
    500,
  );
}

export async function readJsonBody(
  request: Request,
  maxBytes = 1024 * 1024,
  options: { allowEmpty?: boolean } = {},
): Promise<Record<string, unknown>> {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  }
  if (!text.trim()) {
    if (options.allowEmpty) return {};
    throw new ApiError(400, "VALIDATION_ERROR", "Request body is required");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request body must be valid JSON");
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Request body must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

export function resolveCorsOrigin(request: Request, env: Env): string | null {
  const configured = (env.ALLOWED_ORIGINS ?? "*")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (configured.includes("*")) return "*";

  const origin = request.headers.get("origin");
  if (origin && configured.includes(origin)) return origin;
  return null;
}

export function applyCors(response: Response, request: Request, env: Env): Response {
  const allowed = resolveCorsOrigin(request, env);
  if (!allowed) return response;

  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", allowed);
  if (allowed !== "*") headers.append("Vary", "Origin");
  if (!headers.has("Access-Control-Expose-Headers")) {
    headers.set("Access-Control-Expose-Headers", "Content-Type");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function preflightResponse(request: Request, env: Env): Response {
  const allowed = resolveCorsOrigin(request, env);
  const headers = new Headers();
  if (allowed) {
    headers.set("Access-Control-Allow-Origin", allowed);
    if (allowed !== "*") headers.append("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, X-EndProtocol-Client, X-Gacha-Token",
  );
  headers.set("Access-Control-Max-Age", "86400");
  return new Response(null, { status: 204, headers });
}

export function requireMethod(request: Request, allowed: string[]): void {
  if (!allowed.includes(request.method)) {
    throw new ApiError(
      405,
      "METHOD_NOT_ALLOWED",
      `Method ${request.method} is not allowed`,
    );
  }
}

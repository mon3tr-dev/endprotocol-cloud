import {
  handleChangePassword,
  handleLogin,
  handleLogout,
  handleMe,
  handleRegister,
} from "./auth";
import { handleAdmin } from "./admin";
import { handleMyAvatar, handleUserAvatar } from "./avatar";
import {
  handleCheckinDetail,
  handleCheckins,
} from "./attendance";
import {
  SERVICE_NAME,
  SERVICE_VERSION,
  getRequiredConsentVersion,
  isRegistrationEnabled,
} from "./db";
import {
  handleGameDataAccountAvatar,
  handleGameDataCredentialRefresh,
  handleGameDataRoleAvatar,
  handleGameDataRoles,
  handleGameDataSession,
} from "./gamedata";
import {
  handleGachaList,
  handleGachaRelay,
  handleGachaRole,
  handleGachaToken,
} from "./gacha";
import {
  ApiError,
  applyCors,
  errorResponse,
  jsonResponse,
  preflightResponse,
} from "./http";
import { handleData, handleProfileSync } from "./profile";
import { handleOverview, handleRoleUpdate, handleRoles } from "./roles";
import { handleScheduled } from "./scheduled";
import { turnstilePublicConfig } from "./turnstile";
import {
  PRIMARY_CLOCK,
  PRIMARY_CRON,
  RETRY_CLOCK,
  RETRY_CRON,
  SHANGHAI_TIMEZONE,
  nowIso,
} from "./time";
import type { Env } from "./types";

async function healthPayload(env: Env): Promise<Record<string, unknown>> {
  return {
    status: "ok",
    service: SERVICE_NAME,
    version: SERVICE_VERSION,
    time: nowIso(),
    consentVersion: getRequiredConsentVersion(env),
    registration: {
      enabled: await isRegistrationEnabled(env),
    },
    turnstile: turnstilePublicConfig(env),
    upload: {
      clientOnly: true,
      header: "X-EndProtocol-Client",
      value: "endprotocol",
    },
    schedule: {
      timezone: SHANGHAI_TIMEZONE,
      primaryClock: PRIMARY_CLOCK,
      retryClock: RETRY_CLOCK,
      primaryCron: PRIMARY_CRON,
      retryCron: RETRY_CRON,
    },
  };
}

async function routeApi(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
): Promise<Response> {
  const segments = url.pathname.split("/").filter(Boolean);

  if (segments[0] !== "api" || segments[1] !== "v1") {
    throw new ApiError(404, "NOT_FOUND", "API 路径不存在");
  }

  const parts = segments.slice(2);

  if (parts.length === 0) {
    if (request.method !== "GET") {
      throw new ApiError(405, "METHOD_NOT_ALLOWED", `Method ${request.method} is not allowed`);
    }
    return jsonResponse({
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      health: "/api/v1/health",
    });
  }

  if (parts.length === 1 && parts[0] === "health") {
    if (request.method !== "GET") {
      throw new ApiError(405, "METHOD_NOT_ALLOWED", `Method ${request.method} is not allowed`);
    }
    return jsonResponse(await healthPayload(env));
  }

  if (parts.length === 2 && parts[0] === "auth") {
    if (parts[1] === "register") return handleRegister(request, env);
    if (parts[1] === "login") return handleLogin(request, env);
    if (parts[1] === "logout") return handleLogout(request, env);
  }

  if (parts[0] === "me") {
    if (parts.length === 1) return handleMe(request, env);
    if (parts.length === 2 && parts[1] === "avatar") {
      return handleMyAvatar(request, env);
    }
    if (parts.length === 2 && parts[1] === "password") {
      return handleChangePassword(request, env);
    }
  }

  if (parts[0] === "users" && parts.length === 3 && parts[2] === "avatar") {
    return handleUserAvatar(request, env, parts[1]);
  }

  if (parts.length === 1 && parts[0] === "data") {
    return handleData(request, env);
  }

  if (parts.length === 2 && parts[0] === "data" && parts[1] === "profile") {
    return handleProfileSync(request, env);
  }

  if (parts.length === 1 && parts[0] === "overview") {
    return handleOverview(request, env);
  }

  if (parts[0] === "roles") {
    if (parts.length === 1) return handleRoles(request, env);
    if (parts.length === 2) return handleRoleUpdate(request, env, parts[1]);
  }

  if (parts[0] === "checkins") {
    if (parts.length === 1) return handleCheckins(request, env, ctx);
    if (parts.length === 2) return handleCheckinDetail(request, env, parts[1]);
  }

  if (parts[0] === "game-data") {
    if (parts.length === 2 && parts[1] === "roles") {
      return handleGameDataRoles(request, env);
    }
    if (parts.length === 3 && parts[2] === "session") {
      return handleGameDataSession(request, env, parts[1]);
    }
    if (parts.length === 3 && parts[2] === "refresh-credential") {
      return handleGameDataCredentialRefresh(request, env, parts[1]);
    }
    if (parts.length === 4 && parts[1] === "accounts" && parts[3] === "avatar") {
      return handleGameDataAccountAvatar(request, env, parts[2]);
    }
    if (parts.length === 4 && parts[1] === "roles" && parts[3] === "avatar") {
      return handleGameDataRoleAvatar(request, env, parts[2]);
    }
  }

  if (parts[0] === "gacha") {
    if (parts.length === 1) return handleGachaList(request, env);
    if (parts.length === 3 && parts[1] === "roles") {
      return handleGachaRole(request, env, parts[2]);
    }
    if (parts.length === 4 && parts[1] === "roles" && parts[3] === "token") {
      return handleGachaToken(request, env, parts[2]);
    }
    if (parts.length === 5 && parts[1] === "roles" && parts[3] === "relay") {
      return handleGachaRelay(request, env, parts[2], parts[4], url);
    }
  }

  if (parts[0] === "admin") {
    return handleAdmin(request, env, parts.slice(1), url);
  }

  throw new ApiError(404, "NOT_FOUND", "API 路径不存在");
}

async function handleApiRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
): Promise<Response> {
  if (request.method === "OPTIONS") return preflightResponse(request, env);

  const startedAt = Date.now();
  const requestId = crypto.randomUUID().slice(0, 12);
  let response: Response;

  try {
    response = await routeApi(request, env, ctx, url);
  } catch (error) {
    response = errorResponse(error);
  }

  response = applyCors(response, request, env);
  const headers = new Headers(response.headers);
  headers.set("X-Request-Id", requestId);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  response = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });

  console.log(
    JSON.stringify({
      event: "api_request",
      requestId,
      method: request.method,
      path: url.pathname,
      status: response.status,
      durationMs: Date.now() - startedAt,
    }),
  );
  return response;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/api") {
      return handleApiRequest(request, env, ctx, url);
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not Found", { status: 404 });
  },

  async scheduled(
    controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    try {
      await handleScheduled(controller, env, ctx);
    } catch (error) {
      console.error("Scheduled handler failed", { cron: controller.cron, error });
    }
  },
} satisfies ExportedHandler<Env>;

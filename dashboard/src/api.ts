import type {
  DataResponse,
  ErrorDetail,
  HealthResponse,
  MeResponse,
  OverviewResponse,
  Paginated,
  PublicUser,
  RoleView,
  RunDetailResponse,
  RunKind,
  RunStatus,
  RunSummary,
  SessionResponse,
} from "./types";

const API_BASE = "/api/v1";
const TOKEN_KEY = "endprotocol-cloud-token";

export class ApiError extends Error {
  status: number;
  code: string;
  details: ErrorDetail[];

  constructor(status: number, code: string, message: string, details: ErrorDetail[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage failures (private mode, quota, etc.).
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
  silentUnauthorized?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, silentUnauthorized = false } = options;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = getStoredToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new ApiError(0, "NETWORK_ERROR", `网络请求失败: ${message}`);
  }

  if (response.status === 204) return undefined as T;

  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const record =
      payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
    const message =
      typeof record.error === "string"
        ? record.error
        : `请求失败（HTTP ${response.status}）`;
    const code = typeof record.code === "string" ? record.code : `HTTP_${response.status}`;
    const details = Array.isArray(record.details) ? (record.details as ErrorDetail[]) : [];
    if (
      auth &&
      response.status === 401 &&
      !silentUnauthorized &&
      (code === "SESSION_INVALID" || code === "UNAUTHORIZED")
    ) {
      unauthorizedHandler?.();
    }
    throw new ApiError(response.status, code, message, details);
  }

  return payload as T;
}

export function formatApiError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.details.length > 0) {
      const detailText = error.details
        .slice(0, 4)
        .map((detail) => `${detail.field}: ${detail.message}`)
        .join("；");
      return `${error.message}（${detailText}）`;
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return String(error);
}

export const api = {
  health(): Promise<HealthResponse> {
    return request<HealthResponse>("/health", { auth: false });
  },

  register(input: {
    email: string;
    password: string;
    displayName?: string;
    turnstileToken?: string;
  }): Promise<SessionResponse> {
    return request<SessionResponse>("/auth/register", {
      method: "POST",
      body: input,
      auth: false,
    });
  },

  login(input: {
    email: string;
    password: string;
    turnstileToken?: string;
  }): Promise<SessionResponse> {
    return request<SessionResponse>("/auth/login", {
      method: "POST",
      body: input,
      auth: false,
    });
  },

  logout(): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>("/auth/logout", { method: "POST" });
  },

  getMe(silentUnauthorized = false): Promise<MeResponse> {
    return request<MeResponse>("/me", { silentUnauthorized });
  },

  updateMe(input: { displayName?: string | null; cloudEnabled?: boolean }): Promise<{
    user: PublicUser;
  }> {
    return request<{ user: PublicUser }>("/me", { method: "PATCH", body: input });
  },

  deleteMe(password: string): Promise<void> {
    return request<void>("/me", { method: "DELETE", body: { password } });
  },

  changePassword(input: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>("/me/password", { method: "POST", body: input });
  },

  getData(): Promise<DataResponse> {
    return request<DataResponse>("/data");
  },

  deleteData(): Promise<{ revoked: boolean; user: PublicUser }> {
    return request<{ revoked: boolean; user: PublicUser }>("/data", { method: "DELETE" });
  },

  getOverview(): Promise<OverviewResponse> {
    return request<OverviewResponse>("/overview");
  },

  getRoles(params: {
    game?: string;
    status?: string;
    cloudSign?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<Paginated<RoleView>> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value));
    }
    const suffix = query.toString();
    return request<Paginated<RoleView>>(`/roles${suffix ? `?${suffix}` : ""}`);
  },

  updateRole(roleKey: string, cloudSign: boolean): Promise<{ role: RoleView }> {
    return request<{ role: RoleView }>(`/roles/${encodeURIComponent(roleKey)}`, {
      method: "PATCH",
      body: { cloudSign },
    });
  },

  getCheckins(params: {
    kind?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<Paginated<RunSummary>> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value));
    }
    const suffix = query.toString();
    return request<Paginated<RunSummary>>(`/checkins${suffix ? `?${suffix}` : ""}`);
  },


  getCheckin(runId: string): Promise<RunDetailResponse> {
    return request<RunDetailResponse>(`/checkins/${encodeURIComponent(runId)}`);
  },
};

export type { RunKind, RunStatus };

/** 分页拉取签到任务（最多 max 条），用于趋势与数据分析。 */
export async function fetchAllCheckins(max = 500): Promise<RunSummary[]> {
  const collected: RunSummary[] = [];
  let offset = 0;
  while (collected.length < max) {
    const limit = Math.min(100, max - collected.length);
    const page = await api.getCheckins({ limit, offset });
    collected.push(...page.data);
    offset += page.data.length;
    if (page.data.length === 0 || offset >= page.meta.total) break;
  }
  return collected;
}

/** 分页拉取全部角色索引（最多 max 条）。 */
export async function fetchAllRoles(max = 1000): Promise<RoleView[]> {
  const collected: RoleView[] = [];
  let offset = 0;
  while (collected.length < max) {
    const limit = Math.min(200, max - collected.length);
    const page = await api.getRoles({ limit, offset });
    collected.push(...page.data);
    offset += page.data.length;
    if (page.data.length === 0 || offset >= page.meta.total) break;
  }
  return collected;
}

import type {
  AdminAuditEntry,
  AdminOverview,
  AdminRoleRow,
  AdminRunDetailResponse,
  AdminRunRow,
  AdminUserDetail,
  DataResponse,
  ErrorDetail,
  GameDataCredentialRefreshResponse,
  GameDataRolesResponse,
  GameDataSessionResponse,
  GachaLibraryResponse,
  GachaPoolInfo,
  GachaRecord,
  GachaRoleResponse,
  GachaTokenResponse,
  GachaUploadResponse,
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
  headers?: Record<string, string>;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, silentUnauthorized = false } = options;
  const headers: Record<string, string> = { Accept: "application/json", ...(options.headers ?? {}) };
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isFormData) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = getStoredToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? (body as FormData)
            : JSON.stringify(body),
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

  uploadAvatar(file: Blob, turnstileToken?: string): Promise<{ user: PublicUser }> {
    const form = new FormData();
    form.append("file", file, "avatar.jpg");
    if (turnstileToken) form.append("turnstileToken", turnstileToken);
    return request<{ user: PublicUser }>("/me/avatar", { method: "PUT", body: form });
  },

  deleteAvatar(): Promise<{ user: PublicUser }> {
    return request<{ user: PublicUser }>("/me/avatar", { method: "DELETE" });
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

  /* ---------------------------- 游戏数据 ---------------------------- */

  getGameDataRoles(): Promise<GameDataRolesResponse> {
    return request<GameDataRolesResponse>("/game-data/roles");
  },

  /** 获取浏览器直连森空岛所需的角色参数与 cred/token（不含 hytoken）。 */
  getGameDataSession(roleKey: string): Promise<GameDataSessionResponse> {
    return request<GameDataSessionResponse>(
      `/game-data/${encodeURIComponent(roleKey)}/session`,
    );
  },

  /** 会话缺少凭据或上游返回会话失效（10000/10002 等）时，让服务端用 hytoken 换取新凭据。 */
  refreshGameDataCredential(roleKey: string): Promise<GameDataCredentialRefreshResponse> {
    return request<GameDataCredentialRefreshResponse>(
      `/game-data/${encodeURIComponent(roleKey)}/refresh-credential`,
      { method: "POST" },
    );
  },

  /** 浏览器端解析出森空岛账号头像（`/web/v1/user`）后回写云端，仅更新账号级头像。 */
  updateAccountAvatar(
    accountUserId: string,
    avatar: string,
  ): Promise<{ accountUserId: string; avatar: string }> {
    return request<{ accountUserId: string; avatar: string }>(
      `/game-data/accounts/${encodeURIComponent(accountUserId)}/avatar`,
      { method: "PUT", body: { avatar } },
    );
  },

  /** 浏览器端从游戏数据中解析出该角色的游戏内头像后回写云端，只影响这一个角色。 */
  updateRoleAvatar(
    roleKey: string,
    avatar: string,
  ): Promise<{ roleKey: string; avatar: string }> {
    return request<{ roleKey: string; avatar: string }>(
      `/game-data/roles/${encodeURIComponent(roleKey)}/avatar`,
      { method: "PUT", body: { avatar } },
    );
  },

  /* ---------------------------- 抽卡记录 ---------------------------- */

  getGachaList(): Promise<GachaLibraryResponse> {
    return request<GachaLibraryResponse>("/gacha");
  },

  getGachaRole(roleKey: string): Promise<GachaRoleResponse> {
    return request<GachaRoleResponse>(`/gacha/roles/${encodeURIComponent(roleKey)}`);
  },

  uploadGacha(
    roleKey: string,
    payload: {
      source: "web" | "client";
      lastSyncTime?: number | null;
      pools?: Record<string, GachaPoolInfo>;
      records?: GachaRecord[];
      weaponPools?: Record<string, GachaPoolInfo>;
      weaponRecords?: GachaRecord[];
    },
  ): Promise<GachaUploadResponse> {
    return request<GachaUploadResponse>(`/gacha/roles/${encodeURIComponent(roleKey)}`, {
      method: "PUT",
      body: payload,
    });
  },

  /** 用服务端保存的 hytoken 签发抽卡 u8token（仅凭证签发，不请求游戏数据）。 */
  getGachaToken(roleKey: string): Promise<GachaTokenResponse> {
    return request<GachaTokenResponse>(
      `/gacha/roles/${encodeURIComponent(roleKey)}/token`,
      { method: "POST" },
    );
  },

  /**
   * 抽卡上游接口需要走同源转发（Hypergryph 未对本站开放 CORS）。
   * Worker 只做无状态单页转发，不缓存、不落盘；浏览器负责完整同步流程。
   */
  relayGacha(
    roleKey: string,
    endpoint: string,
    params: Record<string, string | undefined>,
    gachaToken: string,
  ): Promise<Record<string, unknown>> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, value);
    }
    const suffix = query.toString();
    return request<Record<string, unknown>>(
      `/gacha/roles/${encodeURIComponent(roleKey)}/relay/${encodeURIComponent(endpoint)}${
        suffix ? `?${suffix}` : ""
      }`,
      { headers: { "X-Gacha-Token": gachaToken } },
    );
  },

  /* ---------------------------- 管理后台 ---------------------------- */

  getAdminOverview(): Promise<AdminOverview> {
    return request<AdminOverview>("/admin/overview");
  },

  getAdminSettings(): Promise<{ registrationEnabled: boolean }> {
    return request<{ registrationEnabled: boolean }>("/admin/settings");
  },

  updateAdminSettings(registrationEnabled: boolean): Promise<{ registrationEnabled: boolean }> {
    return request<{ registrationEnabled: boolean }>("/admin/settings", {
      method: "PUT",
      body: { registrationEnabled },
    });
  },

  getAdminUsers(params: {
    search?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<Paginated<PublicUser>> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value));
    }
    const suffix = query.toString();
    return request<Paginated<PublicUser>>(`/admin/users${suffix ? `?${suffix}` : ""}`);
  },

  getAdminUser(userId: string): Promise<AdminUserDetail> {
    return request<AdminUserDetail>(`/admin/users/${encodeURIComponent(userId)}`);
  },

  banAdminUser(userId: string, reason?: string): Promise<{ user: PublicUser }> {
    return request<{ user: PublicUser }>(`/admin/users/${encodeURIComponent(userId)}/ban`, {
      method: "POST",
      body: reason ? { reason } : {},
    });
  },

  unbanAdminUser(userId: string): Promise<{ user: PublicUser }> {
    return request<{ user: PublicUser }>(`/admin/users/${encodeURIComponent(userId)}/unban`, {
      method: "POST",
    });
  },

  deleteAdminUser(userId: string): Promise<void> {
    return request<void>(`/admin/users/${encodeURIComponent(userId)}`, { method: "DELETE" });
  },

  getAdminRoles(params: {
    userId?: string;
    game?: string;
    status?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<Paginated<AdminRoleRow>> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value));
    }
    const suffix = query.toString();
    return request<Paginated<AdminRoleRow>>(`/admin/roles${suffix ? `?${suffix}` : ""}`);
  },

  getAdminCheckins(params: {
    userId?: string;
    kind?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<Paginated<AdminRunRow>> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value));
    }
    const suffix = query.toString();
    return request<Paginated<AdminRunRow>>(`/admin/checkins${suffix ? `?${suffix}` : ""}`);
  },

  getAdminCheckin(runId: string): Promise<AdminRunDetailResponse> {
    return request<AdminRunDetailResponse>(`/admin/checkins/${encodeURIComponent(runId)}`);
  },

  getAdminAudit(params: {
    action?: string;
    userId?: string;
    limit?: number;
    offset?: number;
  }): Promise<Paginated<AdminAuditEntry>> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value));
    }
    const suffix = query.toString();
    return request<Paginated<AdminAuditEntry>>(`/admin/audit${suffix ? `?${suffix}` : ""}`);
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

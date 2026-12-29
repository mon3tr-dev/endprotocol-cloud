export interface Env {
  DB: D1Database;
  DATA: R2Bucket;
  ASSETS?: Fetcher;
  CONSENT_VERSION?: string;
  ALLOWED_ORIGINS?: string;
  SKLAND_DID?: string;
  FINGERPRINT_URL?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
}

export type Game = "endfield" | "arknights";
export type RunKind = "manual" | "schedule" | "retry";
export type RunStatus = "running" | "completed" | "failed" | "skipped";
export type CheckinStatus = "success" | "already_signed" | "failed";

export interface UserRow {
  id: string;
  email: string;
  display_name: string | null;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  cloud_enabled: number;
  consent_granted: number;
  consent_version: string | null;
  consent_granted_at: string | null;
  consent_revoked_at: string | null;
  data_revision: number;
  data_uploaded_at: string | null;
  account_count: number;
  role_count: number;
  is_admin: number;
  banned_at: string | null;
  ban_reason: string | null;
  /** 自定义头像最近一次更新时间（R2 `users/{userId}/avatar`）；为空表示未上传头像。 */
  avatar_updated_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoleIndexRow {
  user_id: string;
  role_key: string;
  role_id: string;
  account_user_id: string;
  game: Game;
  server_id: string;
  nickname: string | null;
  level: number | null;
  /** 账号头像 URL（来自客户端上传的森空岛头像，或浏览器端懒解析后回写）。 */
  avatar?: string | null;
  cloud_sign: number;
  last_status: CheckinStatus | null;
  last_run_id: string | null;
  last_run_date: string | null;
  last_checked_at: string | null;
  last_code: number | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface RunRow {
  id: string;
  user_id: string;
  kind: RunKind;
  run_date: string;
  status: RunStatus;
  trigger: string | null;
  total: number;
  succeeded: number;
  already_signed: number;
  failed: number;
  started_at: string;
  finished_at: string | null;
  r2_key: string;
  error: string | null;
}

export interface RunItemRow {
  run_id: string;
  user_id: string;
  role_key: string;
  role_id: string;
  game: Game;
  account_user_id: string;
  nickname: string | null;
  status: CheckinStatus;
  code: number | null;
  message: string | null;
  duration_ms: number | null;
  finished_at: string;
}

export interface UploadedRole {
  roleId: string;
  serverId: string;
  game: Game;
  nickname: string;
  level: number;
  bindingUid: string;
  cloudSign: boolean;
  /**
   * 角色是否已在客户端勾选「抽卡记录授权」（u8token）。
   * 旧客户端/旧云端数据没有该字段时按 true 处理（向后兼容），显式 false 时网页端禁止同步抽卡。
   */
  u8Authorized?: boolean;
}

export interface CloudAccount {
  userId: string;
  nickname: string;
  avatar?: string;
  cred: string;
  token: string;
  hytoken: string;
  roles: UploadedRole[];
}

export interface CloudProfile {
  schemaVersion: 1;
  revision: number;
  uploadedAt: string;
  consent: {
    version: string;
    grantedAt: string;
    source: string;
  };
  source: {
    app: string;
    appVersion: string;
    exportedAt: string;
  };
  accounts: CloudAccount[];
}

export interface PublicUser {
  id: string;
  email: string;
  displayName: string | null;
  cloudEnabled: boolean;
  consentGranted: boolean;
  consentVersion: string | null;
  consentGrantedAt: string | null;
  consentRevokedAt: string | null;
  dataUploadedAt: string | null;
  dataRevision: number;
  accountCount: number;
  roleCount: number;
  isAdmin: boolean;
  banned: boolean;
  bannedAt: string | null;
  banReason: string | null;
  createdAt: string;
  updatedAt: string;
  /** 自定义头像 URL（相对路径，未上传时为 null） */
  avatarUrl: string | null;
}

export interface AuthContext {
  user: UserRow;
  tokenHash: string;
}


/* ------------------------------ 抽卡记录 ------------------------------ */

export interface GachaPoolInfo {
  poolName: string;
  poolType: string;
}

export type GachaRecord = Record<string, unknown>;

export interface GachaDataset {
  schemaVersion: 1;
  roleKey: string;
  roleId: string;
  game: Game;
  revision: number;
  updatedAt: string;
  updatedBy: string;
  lastSyncTime: number | null;
  pools: Record<string, GachaPoolInfo>;
  records: GachaRecord[];
  weaponPools: Record<string, GachaPoolInfo>;
  weaponRecords: GachaRecord[];
}

export interface GachaSummary {
  roleKey: string;
  roleId: string;
  game: Game;
  nickname: string | null;
  revision: number;
  recordCount: number;
  weaponRecordCount: number;
  lastSyncTime: number | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

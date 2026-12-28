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
}

export interface CloudAccount {
  userId: string;
  nickname: string;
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
}

export interface AuthContext {
  user: UserRow;
  tokenHash: string;
}

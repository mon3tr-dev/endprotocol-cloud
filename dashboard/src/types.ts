export type Game = "endfield" | "arknights";
export type RunKind = "manual" | "schedule" | "retry";
export type RunStatus = "running" | "completed" | "failed" | "skipped";
export type CheckinStatus = "success" | "already_signed" | "failed";

export interface ErrorDetail {
  field: string;
  message: string;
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
  /** 自定义头像 URL（相对路径；未上传为 null） */
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionResponse {
  token: string;
  tokenType: string;
  expiresAt: string;
  user: PublicUser;
}

export interface MeResponse {
  user: PublicUser;
  requiredConsentVersion: string;
  serverTime: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  time: string;
  consentVersion: string;
  registration?: {
    enabled: boolean;
  };
  turnstile?: {
    enabled: boolean;
    siteKey: string;
  };
  upload?: {
    clientOnly: boolean;
    header: string;
    value: string;
  };
  schedule: {
    timezone: string;
    primaryClock: string;
    retryClock: string;
    primaryCron: string;
    retryCron: string;
  };
}

export interface RunSummary {
  id: string;
  kind: RunKind;
  runDate: string;
  status: RunStatus;
  trigger: string | null;
  total: number;
  succeeded: number;
  alreadySigned: number;
  failed: number;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  error: string | null;
}

export interface RunDetailItem {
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

export interface RunDetailResponse {
  run: RunSummary;
  items: RunDetailItem[];
}

export interface RoleStats {
  total: number;
  cloudSignEnabled: number;
  success: number;
  alreadySigned: number;
  failed: number;
  neverChecked: number;
  pendingToday: number;
}

export interface OverviewResponse {
  user: PublicUser;
  requiredConsentVersion: string;
  serverTime: string;
  schedule: {
    timezone: string;
    primaryClock: string;
    retryClock: string;
    primaryCron: string;
    retryCron: string;
    nextPrimaryAt: string;
    nextRetryAt: string;
  };
  roles: RoleStats & {
    byGame: Record<Game, RoleStats>;
  };
  today: {
    date: string;
    primaryRun: RunSummary | null;
    retryRun: RunSummary | null;
  };
  latestRun: RunSummary | null;
  activeRun: RunSummary | null;
}

export interface RoleView {
  key: string;
  roleId: string;
  game: Game;
  serverId: string;
  nickname: string | null;
  level: number | null;
  accountUserId: string;
  avatar?: string | null;
  cloudSign: boolean;
  lastStatus: CheckinStatus | null;
  lastRunId: string | null;
  lastRunDate: string | null;
  lastCheckedAt: string | null;
  lastCode: number | null;
  lastError: string | null;
  updatedAt: string;
}

export interface Paginated<T> {
  data: T[];
  meta: {
    total: number;
    limit: number;
    offset: number;
  };
}

export interface DataAccountSummary {
  userId: string;
  nickname: string;
  avatar?: string | null;
  roleCount: number;
  games: { endfield: number; arknights: number };
  credentialStatus: "ready" | "refreshable" | "missing";
}

export interface ConsentInfo {
  requiredVersion: string;
  granted: boolean;
  version: string | null;
  grantedAt: string | null;
  revokedAt: string | null;
}

export interface DataResponse {
  uploaded: boolean;
  uploadedAt: string | null;
  revision: number;
  accountCount: number;
  roleCount: number;
  consent: ConsentInfo;
  accounts: DataAccountSummary[];
}

/* ------------------------------------------------------------------ */
/* 游戏数据（浏览器直连森空岛接口拉取，云端仅下发会话凭据与 dId）        */
/* ------------------------------------------------------------------ */

export interface GameDataRoleItem {
  key: string;
  roleId: string;
  game: Game;
  serverId: string;
  nickname: string | null;
  level: number | null;
  accountUserId: string;
  avatar?: string | null;
  credentialStatus: "ready" | "refreshable" | "missing";
}

export interface GameDataRolesResponse {
  data: GameDataRoleItem[];
  meta: {
    total: number;
    hasProfile: boolean;
  };
}

export interface GameAccountCredential {
  userId: string;
  cred: string;
  token: string;
}

export interface GameDataSessionResponse {
  role: {
    key: string;
    roleId: string;
    game: Game;
    serverId: string;
    nickname: string | null;
    level: number | null;
    accountUserId: string;
    bindingUid: string;
  };
  account: GameAccountCredential;
}

export interface GameDataCredentialRefreshResponse {
  account: GameAccountCredential;
}

export interface GameDataResponse {
  role: {
    key: string;
    roleId: string;
    game: Game;
    serverId: string;
    nickname: string | null;
    level: number | null;
    accountUserId: string;
  };
  fetchedAt: string;
  cached: boolean;
  data: Record<string, unknown>;
}

/* ------------------------------------------------------------------ */
/* 管理后台                                                            */
/* ------------------------------------------------------------------ */

export interface AdminOverview {
  users: { total: number; active: number; banned: number; admins: number };
  roles: { total: number; failed: number };
  runs: { total: number; today: number; running: number };
  registrationEnabled: boolean;
  today: string;
  recentAudit: AdminAuditEntry[];
}

export interface AdminAuditEntry {
  id: number;
  userId: string | null;
  userEmail: string | null;
  userDisplayName: string | null;
  action: string;
  detail: string | null;
  createdAt: string;
}

export interface AdminUserDetail {
  user: PublicUser;
  accounts: DataAccountSummary[];
  roles: RoleView[];
  runs: RunSummary[];
}

export interface AdminRoleRow extends RoleView {
  userId: string;
  userEmail: string | null;
  userDisplayName: string | null;
}

export interface AdminRunRow extends RunSummary {
  userId: string;
  userEmail: string | null;
  userDisplayName: string | null;
}

export interface AdminRunDetailResponse {
  run: RunSummary;
  user: { id: string; email: string | null; displayName: string | null };
  items: RunDetailItem[];
}


/* ------------------------------------------------------------------ */
/* 抽卡记录                                                            */
/* ------------------------------------------------------------------ */

export interface GachaPoolInfo {
  poolName: string;
  poolType: string;
}

/** 卡池类型（页面分类用，对应终末地 poolType 前缀；weapon 为独立武器寻访分类） */
export type GachaPoolKind = "special" | "joint" | "normal" | "weapon";

/** 页面分类：GachaPoolKind 外加 all（全部角色：限定+联合+常驻，不含武器） */
export type GachaCategory = GachaPoolKind | "all";

/**
 * 单条抽卡记录（与客户端本地 GachaRecord / 云端清洗后的形状一致）。
 *
 * 终末地与《明日方舟》共用同一形状：rarity 是星数，seqId 是稳定唯一键，kind 为 draw。
 */
export interface GachaRecord {
  [key: string]: unknown;
  kind: string;
  poolId: string;
  poolName: string;
  nameText: string;
  charId?: string | null;
  charName?: string | null;
  weaponId?: string | null;
  weaponName?: string | null;
  weaponType?: string | null;
  rarity?: number | null;
  isFree?: boolean | null;
  isNew?: boolean | null;
  gachaTs: string;
  seqId: string;
  pos?: number | null;
}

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

export interface GachaRoleResponse {
  role: RoleView;
  summary: GachaSummary;
  dataset: GachaDataset | null;
}

export interface GachaMergeConflict {
  kind: "char" | "weapon";
  seqId: string;
  resolution: "existing" | "incoming" | "merged";
  fields?: string[];
  overwritten?: boolean;
}

export interface GachaMergeResult {
  addedRecords: number;
  addedWeaponRecords: number;
  updatedRecords: number;
  updatedWeaponRecords: number;
  unchangedRecords: number;
  unchangedWeaponRecords: number;
  retainedExistingRecords: number;
  retainedExistingWeaponRecords: number;
  removedExistingRecords: number;
  removedExistingWeaponRecords: number;
  conflictCount: number;
  conflicts: GachaMergeConflict[];
  conflictsTruncated: boolean;
  replaced: boolean;
  changed: boolean;
}

export interface GachaUploadResponse extends GachaRoleResponse {
  merge: GachaMergeResult;
}

export interface GachaTokenResponse {
  role: {
    key: string;
    roleId: string;
    game: Game;
    serverId: string;
    nickname: string | null;
    level: number | null;
    accountUserId: string;
    bindingUid: string;
  };
  token: string;
}

export interface GachaLibraryResponse {
  data: GachaSummary[];
}

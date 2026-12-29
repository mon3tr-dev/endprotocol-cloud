import { authenticate, validationError } from "./auth";
import {
  audit,
  gachaKey,
  roleView,
  type RoleView,
} from "./db";
import {
  resolveRoleContext,
  roleInfoOf,
  type RoleContext,
} from "./gamedata";
import { ApiError, type ErrorDetail, jsonResponse, readJsonBody, requireMethod } from "./http";
import { nowIso, sanitizeMessage } from "./time";
import type {
  Env,
  GachaDataset,
  GachaPoolInfo,
  GachaRecord,
  GachaSummary,
  Game,
  RoleIndexRow,
} from "./types";

/**
 * 云端抽卡记录：存储、追加合并与冲突检测、浏览器端同步辅助。
 *
 * 数据模型（与客户端本地文件保持一致）：
 * - 每个角色（`roleKey = game:roleId`）一份数据集，完整 JSON 保存在
 *   R2 `users/{userId}/gacha/{roleKey}.json`；
 * - D1 `gacha_index` 只保存统计与版本元数据，供列表展示；
 * - 终末地包含角色寻访（records）与武器寻访（weaponRecords）两套；
 *   明日方舟只有寻访记录（records），其 rarity 已 +1、seqId 已合成为 `poolId|gachaTs|pos`。
 *
 * 合并策略：抽卡记录只增不减，默认按 `seqId` 取并集；
 * - 同 `seqId` 且内容完全一致：视为重复，不产生变更；
 * - 同 `seqId` 内容不同：冲突。默认保留云端已有值（可补齐缺失字段），
 *   并在 `merge.conflicts` 中返回；显式 `conflictPolicy: "incoming"` 时采用传入值；
 * - 传入记录缺少云端已有 `seqId`：默认保留云端记录（`retainedExisting`）；
 *   仅当显式 `replaceExisting: true`（客户端已判定本地更新并完成冲突排查）时整体覆盖。
 */

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_RECORDS = 50_000;
const MAX_WEAPON_RECORDS = 50_000;
const MAX_POOLS = 500;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const MAX_CONFLICTS_REPORTED = 50;

const EF_WEBVIEW_BASE = "https://ef-webview.hypergryph.com";
const AK_WEBVIEW_BASE = "https://ak-webview.hypergryph.com";
const EF_USER_AGENT =
  "Mozilla/5.0 (Windows NT 6.2; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) QtWebEngine/5.15.8 Chrome/87.0.4280.144 Safari/537.36 PC/WIN/HGSDK HGWebPC/1.38.1";
const AK_USER_AGENT =
  "Mozilla/5.0 (Windows NT 6.2; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) QtWebEngine/5.15.8 Chrome/87.0.4280.144 Safari/537.36 PC/WIN/HGSDK HGWebPC/1.40.3";

const U8_GRANT_APP_CODE = "be36d44aa36bfb5b";
const BINDING_API_HOST = "binding-api-account-prod.hypergryph.com";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodePathParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function pushDetail(details: ErrorDetail[], field: string, message: string): void {
  if (details.length < 30) details.push({ field, message });
}

function cleanText(
  value: unknown,
  field: string,
  details: ErrorDetail[],
  options: { required?: boolean; max?: number; defaultValue?: string } = {},
): string {
  const { required = false, max = 256, defaultValue = "" } = options;
  if (value === undefined || value === null) {
    if (required) pushDetail(details, field, "该字段不能为空");
    return defaultValue;
  }
  if (typeof value !== "string") {
    pushDetail(details, field, "必须是字符串");
    return defaultValue;
  }
  const trimmed = value.trim();
  if (required && !trimmed) {
    pushDetail(details, field, "该字段不能为空");
    return defaultValue;
  }
  if (trimmed.length > max) {
    pushDetail(details, field, `长度不能超过 ${max} 个字符`);
    return defaultValue;
  }
  if (CONTROL_CHARS.test(trimmed)) {
    pushDetail(details, field, "不能包含控制字符");
    return defaultValue;
  }
  return trimmed;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const item = value[key];
      if (item === null || item === undefined) continue;
      out[key] = canonicalize(item);
    }
    return out;
  }
  return value;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

/* ------------------------------ 校验与清洗 ------------------------------ */

function sanitizeRecord(
  raw: unknown,
  field: string,
  details: ErrorDetail[],
): GachaRecord | null {
  if (!isPlainObject(raw)) {
    pushDetail(details, field, "记录必须是对象");
    return null;
  }
  const seqId = cleanText(raw.seqId, `${field}.seqId`, details, {
    required: true,
    max: 256,
  });
  let gachaTs = "";
  if (typeof raw.gachaTs === "number" && Number.isFinite(raw.gachaTs) && raw.gachaTs >= 0) {
    gachaTs = String(Math.trunc(raw.gachaTs));
  } else {
    gachaTs = cleanText(raw.gachaTs, `${field}.gachaTs`, details, {
      required: true,
      max: 32,
    });
  }
  if (gachaTs && !/^\d{1,20}$/.test(gachaTs)) {
    pushDetail(details, `${field}.gachaTs`, "必须是毫秒时间戳字符串");
  }

  const record: GachaRecord = {
    kind: cleanText(raw.kind, `${field}.kind`, details, { max: 32, defaultValue: "draw" }) || "draw",
    poolId: cleanText(raw.poolId, `${field}.poolId`, details, { required: true, max: 128 }),
    poolName: cleanText(raw.poolName, `${field}.poolName`, details, { max: 256 }),
    nameText: cleanText(raw.nameText, `${field}.nameText`, details, { max: 256 }),
    gachaTs,
    seqId,
  };

  const copyOptionalText = (key: string, max: number) => {
    if (raw[key] === undefined || raw[key] === null) return;
    const value = cleanText(raw[key], `${field}.${key}`, details, { max });
    if (value) record[key] = value;
  };
  const copyOptionalBool = (key: string) => {
    if (raw[key] === undefined || raw[key] === null) return;
    if (typeof raw[key] !== "boolean") {
      pushDetail(details, `${field}.${key}`, "必须是布尔值");
      return;
    }
    record[key] = raw[key];
  };
  const copyOptionalInt = (key: string, min: number, max: number) => {
    if (raw[key] === undefined || raw[key] === null) return;
    const value = raw[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
      pushDetail(details, `${field}.${key}`, `必须是 ${min}-${max} 之间的整数`);
      return;
    }
    record[key] = value;
  };

  if (raw.rarity !== undefined && raw.rarity !== null) {
    copyOptionalInt("rarity", 0, 10);
    if (record.rarity === undefined && raw.rarity !== null) {
      // 校验失败时已记录 detail
    }
  }

  // 角色与武器记录共用 kind = "draw"，不能按 kind 区分字段，统一按白名单保留：
  // 角色记录需要 charId/charName/isFree/pos（头像与展示依赖），武器记录需要 weaponId/weaponName/weaponType。
  copyOptionalText("charId", 128);
  copyOptionalText("charName", 128);
  copyOptionalText("weaponId", 128);
  copyOptionalText("weaponName", 128);
  copyOptionalText("weaponType", 128);
  copyOptionalBool("isFree");
  copyOptionalBool("isNew");
  copyOptionalInt("pos", 0, 99);
  return record;
}

function parsePools(
  raw: unknown,
  field: string,
  details: ErrorDetail[],
): Record<string, GachaPoolInfo> {
  const out: Record<string, GachaPoolInfo> = {};
  if (raw === undefined || raw === null) return out;
  if (!isPlainObject(raw)) {
    pushDetail(details, field, "必须是对象");
    return out;
  }
  const entries = Object.entries(raw);
  if (entries.length > MAX_POOLS) {
    pushDetail(details, field, `最多 ${MAX_POOLS} 个卡池`);
    return out;
  }
  for (const [poolId, info] of entries) {
    if (!poolId || poolId.length > 128 || CONTROL_CHARS.test(poolId)) {
      pushDetail(details, `${field}.${poolId}`, "卡池 id 非法");
      continue;
    }
    if (!isPlainObject(info)) {
      pushDetail(details, `${field}.${poolId}`, "卡池信息必须是对象");
      continue;
    }
    out[poolId] = {
      poolName: cleanText(info.poolName, `${field}.${poolId}.poolName`, details, { max: 256 }),
      poolType: cleanText(info.poolType, `${field}.${poolId}.poolType`, details, { max: 128 }),
    };
  }
  return out;
}

function parseRecords(
  raw: unknown,
  field: string,
  limit: number,
  details: ErrorDetail[],
): GachaRecord[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    pushDetail(details, field, "必须是数组");
    return [];
  }
  if (raw.length > limit) {
    pushDetail(details, field, `最多 ${limit} 条记录`);
    return [];
  }
  const out: GachaRecord[] = [];
  const seen = new Set<string>();
  raw.forEach((item, index) => {
    const record = sanitizeRecord(item, `${field}[${index}]`, details);
    if (!record) return;
    const key = String(record.seqId);
    if (seen.has(key)) {
      pushDetail(details, `${field}[${index}].seqId`, `seqId 重复: ${key}`);
      return;
    }
    seen.add(key);
    out.push(record);
  });
  return out;
}

interface ParsedGachaPayload {
  source: string;
  conflictPolicy: "existing" | "incoming";
  replaceExisting: boolean;
  lastSyncTime: number | null;
  pools: Record<string, GachaPoolInfo>;
  records: GachaRecord[];
  weaponPools: Record<string, GachaPoolInfo>;
  weaponRecords: GachaRecord[];
}

export function parseGachaPayload(
  body: Record<string, unknown>,
  request: Request,
): ParsedGachaPayload {
  const details: ErrorDetail[] = [];

  const headerSource = request.headers.get("x-endprotocol-client")?.trim().toLowerCase();
  let source = headerSource === "endprotocol" ? "client" : "web";
  if (body.source !== undefined) {
    if (body.source === "client" || body.source === "web") {
      source = body.source;
    } else {
      pushDetail(details, "source", "source 必须是 client 或 web");
    }
  }

  let conflictPolicy: "existing" | "incoming" = "existing";
  if (body.conflictPolicy !== undefined) {
    if (body.conflictPolicy === "existing" || body.conflictPolicy === "incoming") {
      conflictPolicy = body.conflictPolicy;
    } else {
      pushDetail(details, "conflictPolicy", "conflictPolicy 必须是 existing 或 incoming");
    }
  }

  let replaceExisting = false;
  if (body.replaceExisting !== undefined) {
    if (typeof body.replaceExisting !== "boolean") {
      pushDetail(details, "replaceExisting", "replaceExisting 必须是布尔值");
    } else {
      replaceExisting = body.replaceExisting;
    }
  }

  let lastSyncTime: number | null = null;
  if (body.lastSyncTime !== undefined && body.lastSyncTime !== null) {
    if (
      typeof body.lastSyncTime !== "number" ||
      !Number.isFinite(body.lastSyncTime) ||
      body.lastSyncTime < 0
    ) {
      pushDetail(details, "lastSyncTime", "lastSyncTime 必须是非负数字");
    } else {
      lastSyncTime = Math.trunc(body.lastSyncTime);
    }
  }

  const pools = parsePools(body.pools, "pools", details);
  const records = parseRecords(body.records, "records", MAX_RECORDS, details);
  const weaponPools = parsePools(body.weaponPools, "weaponPools", details);
  const weaponRecords = parseRecords(
    body.weaponRecords,
    "weaponRecords",
    MAX_WEAPON_RECORDS,
    details,
  );

  if (details.length > 0) throw validationError(details);
  return {
    source,
    conflictPolicy,
    replaceExisting,
    lastSyncTime,
    pools,
    records,
    weaponPools,
    weaponRecords,
  };
}

/* ------------------------------ 合并与冲突检测 ------------------------------ */

interface MergeConflict {
  kind: "char" | "weapon";
  seqId: string;
  resolution: "existing" | "incoming" | "merged";
  fields?: string[];
  overwritten?: boolean;
}

interface GachaMergeResult {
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
  conflicts: MergeConflict[];
  conflictsTruncated: boolean;
  replaced: boolean;
  changed: boolean;
}

function compareByPoolId(a: GachaRecord, b: GachaRecord): number {
  const aSeq = String(a.seqId);
  const bSeq = String(b.seqId);
  if (/^\d+$/.test(aSeq) && /^\d+$/.test(bSeq)) {
    const diff = Number(bSeq) - Number(aSeq);
    if (Number.isFinite(diff) && diff !== 0) return diff;
  }
  const ts = (Number(b.gachaTs) || 0) - (Number(a.gachaTs) || 0);
  if (ts !== 0) return ts;
  return aSeq < bSeq ? -1 : aSeq > bSeq ? 1 : 0;
}

function compareArknights(a: GachaRecord, b: GachaRecord): number {
  const ts = (Number(b.gachaTs) || 0) - (Number(a.gachaTs) || 0);
  if (ts !== 0) return ts;
  const pos = (Number(b.pos) || 0) - (Number(a.pos) || 0);
  if (pos !== 0) return pos;
  const aSeq = String(a.seqId);
  const bSeq = String(b.seqId);
  return aSeq < bSeq ? -1 : aSeq > bSeq ? 1 : 0;
}

function sortRecords(game: Game, records: GachaRecord[], weapon = false): GachaRecord[] {
  const comparator =
    game === "arknights" && !weapon ? compareArknights : compareByPoolId;
  return [...records].sort(comparator);
}

function poolsEqual(
  a: Record<string, GachaPoolInfo>,
  b: Record<string, GachaPoolInfo>,
): boolean {
  return canonicalJson(a) === canonicalJson(b);
}

export function mergeDataset(
  roleKey: string,
  roleId: string,
  game: Game,
  existing: GachaDataset | null,
  incoming: ParsedGachaPayload,
  now: string,
): { dataset: GachaDataset; merge: GachaMergeResult } {
  const merge: GachaMergeResult = {
    addedRecords: 0,
    addedWeaponRecords: 0,
    updatedRecords: 0,
    updatedWeaponRecords: 0,
    unchangedRecords: 0,
    unchangedWeaponRecords: 0,
    retainedExistingRecords: 0,
    retainedExistingWeaponRecords: 0,
    removedExistingRecords: 0,
    removedExistingWeaponRecords: 0,
    conflictCount: 0,
    conflicts: [],
    conflictsTruncated: false,
    replaced: false,
    changed: false,
  };
  const reportConflict = (conflict: MergeConflict) => {
    merge.conflictCount += 1;
    if (merge.conflicts.length < MAX_CONFLICTS_REPORTED) {
      merge.conflicts.push(conflict);
    } else {
      merge.conflictsTruncated = true;
    }
  };

  const recordConflict = (
    kind: "char" | "weapon",
    seqId: string,
    resolution: MergeConflict["resolution"],
    fields?: string[],
    overwritten = false,
  ) => {
    const conflict: MergeConflict = { kind, seqId, resolution };
    if (fields && fields.length > 0) conflict.fields = fields;
    if (overwritten) conflict.overwritten = true;
    reportConflict(conflict);
  };

  const mergeRecords = (
    kind: "char" | "weapon",
    existingRecords: GachaRecord[],
    incomingRecords: GachaRecord[],
  ): { records: GachaRecord[]; added: number; updated: number; unchanged: number; retained: number; removed: number } => {
    if (incoming.replaceExisting) {
      const existingMap = new Map(existingRecords.map((r) => [String(r.seqId), r]));
      const incomingMap = new Map<string, GachaRecord>();
      let added = 0;
      let updated = 0;
      let unchanged = 0;
      for (const rec of incomingRecords) {
        const key = String(rec.seqId);
        incomingMap.set(key, rec);
        const current = existingMap.get(key);
        if (!current) {
          added += 1;
        } else if (canonicalJson(current) === canonicalJson(rec)) {
          unchanged += 1;
        } else {
          updated += 1;
          const fields = Object.keys(rec).filter(
            (field) => canonicalJson(current[field]) !== canonicalJson(rec[field]),
          );
          recordConflict(kind, key, "incoming", fields, true);
        }
      }
      let removed = 0;
      for (const key of existingMap.keys()) {
        if (!incomingMap.has(key)) removed += 1;
      }
      merge.replaced = true;
      return {
        records: sortRecords(game, incomingRecords, kind === "weapon"),
        added,
        updated,
        unchanged,
        retained: 0,
        removed,
      };
    }

    const bySeq = new Map<string, GachaRecord>();
    for (const rec of existingRecords) bySeq.set(String(rec.seqId), rec);
    const existingKeys = new Set(bySeq.keys());
    const seenIncoming = new Set<string>();
    let added = 0;
    let updated = 0;
    let unchanged = 0;

    for (const rec of incomingRecords) {
      const key = String(rec.seqId);
      seenIncoming.add(key);
      const current = bySeq.get(key);
      if (!current) {
        bySeq.set(key, rec);
        added += 1;
        continue;
      }
      if (canonicalJson(current) === canonicalJson(rec)) {
        unchanged += 1;
        continue;
      }

      const patched: GachaRecord = { ...current };
      const differingFields: string[] = [];
      let unresolved = false;
      for (const [field, incomingValue] of Object.entries(rec)) {
        const currentValue = current[field];
        const currentMissing =
          currentValue === undefined ||
          currentValue === null ||
          (typeof currentValue === "string" && currentValue === "");
        const incomingMissing =
          incomingValue === undefined ||
          incomingValue === null ||
          (typeof incomingValue === "string" && incomingValue === "");
        if (currentMissing && !incomingMissing) {
          patched[field] = incomingValue;
          differingFields.push(field);
        } else if (
          !currentMissing &&
          !incomingMissing &&
          canonicalJson(currentValue) !== canonicalJson(incomingValue)
        ) {
          unresolved = true;
          differingFields.push(field);
        }
      }

      if (!unresolved && differingFields.length > 0) {
        bySeq.set(key, patched);
        updated += 1;
        recordConflict(kind, key, "merged", differingFields);
      } else if (incoming.conflictPolicy === "incoming") {
        bySeq.set(key, rec);
        updated += 1;
        recordConflict(kind, key, "incoming", differingFields, true);
      } else {
        recordConflict(kind, key, "existing", differingFields);
      }
    }

    let retained = 0;
    for (const key of existingKeys) {
      if (!seenIncoming.has(key)) retained += 1;
    }
    return {
      records: sortRecords(game, Array.from(bySeq.values()), kind === "weapon"),
      added,
      updated,
      unchanged,
      retained,
      removed: 0,
    };
  };

  const existingDataset: GachaDataset | null = existing;
  const previousRecords = existingDataset?.records ?? [];
  const previousWeaponRecords = existingDataset?.weaponRecords ?? [];
  const charResult = mergeRecords("char", previousRecords, incoming.records);
  const weaponResult =
    game === "endfield"
      ? mergeRecords("weapon", previousWeaponRecords, incoming.weaponRecords)
      : { records: [], added: 0, updated: 0, unchanged: 0, retained: 0, removed: 0 };

  merge.addedRecords = charResult.added;
  merge.addedWeaponRecords = weaponResult.added;
  merge.updatedRecords = charResult.updated;
  merge.updatedWeaponRecords = weaponResult.updated;
  merge.unchangedRecords = charResult.unchanged;
  merge.unchangedWeaponRecords = weaponResult.unchanged;
  merge.retainedExistingRecords = charResult.retained;
  merge.retainedExistingWeaponRecords = weaponResult.retained;
  merge.removedExistingRecords = charResult.removed;
  merge.removedExistingWeaponRecords = weaponResult.removed;

  const pools = incoming.replaceExisting
    ? incoming.pools
    : { ...(existingDataset?.pools ?? {}), ...incoming.pools };
  const weaponPools =
    game === "endfield"
      ? incoming.replaceExisting
        ? incoming.weaponPools
        : { ...(existingDataset?.weaponPools ?? {}), ...incoming.weaponPools }
      : {};

  let lastSyncTime: number | null;
  if (incoming.replaceExisting) {
    lastSyncTime = incoming.lastSyncTime ?? existingDataset?.lastSyncTime ?? null;
  } else {
    const values = [existingDataset?.lastSyncTime, incoming.lastSyncTime].filter(
      (value): value is number => typeof value === "number" && Number.isFinite(value),
    );
    lastSyncTime = values.length > 0 ? Math.max(...values) : null;
  }

  const recordsChanged =
    merge.addedRecords + merge.updatedRecords + merge.removedExistingRecords > 0;
  const weaponChanged =
    merge.addedWeaponRecords + merge.updatedWeaponRecords + merge.removedExistingWeaponRecords > 0;
  const poolsChanged =
    !existingDataset ||
    !poolsEqual(existingDataset.pools, pools) ||
    !poolsEqual(existingDataset.weaponPools ?? {}, weaponPools) ||
    (existingDataset.lastSyncTime ?? null) !== lastSyncTime;
  const changed = !existingDataset || recordsChanged || weaponChanged || poolsChanged;

  const baseRevision = existingDataset?.revision ?? 0;
  const dataset: GachaDataset = {
    schemaVersion: 1,
    roleKey,
    roleId,
    game,
    revision: changed ? baseRevision + 1 : baseRevision,
    updatedAt: changed ? now : existingDataset?.updatedAt ?? now,
    updatedBy: changed ? incoming.source : existingDataset?.updatedBy ?? incoming.source,
    lastSyncTime,
    pools,
    records: charResult.records,
    weaponPools,
    weaponRecords: weaponResult.records,
  };
  merge.changed = changed;
  return { dataset, merge };
}

/* ------------------------------ R2 / D1 存取 ------------------------------ */

async function readDataset(env: Env, userId: string, roleKey: string): Promise<GachaDataset | null> {
  const object = await env.DATA.get(gachaKey(userId, roleKey));
  if (!object) return null;
  const text = await object.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ApiError(500, "GACHA_DATA_CORRUPTED", "云端抽卡记录文件无法解析");
  }
  if (!isPlainObject(parsed) || !Array.isArray(parsed.records)) {
    throw new ApiError(500, "GACHA_DATA_CORRUPTED", "云端抽卡记录格式无效");
  }
  const dataset = parsed as unknown as GachaDataset;
  if (!Array.isArray(dataset.weaponRecords)) dataset.weaponRecords = [];
  if (!isPlainObject(dataset.pools)) dataset.pools = {};
  if (!isPlainObject(dataset.weaponPools)) dataset.weaponPools = {};
  return dataset;
}

async function writeDataset(env: Env, userId: string, dataset: GachaDataset): Promise<void> {
  await env.DATA.put(gachaKey(userId, dataset.roleKey), JSON.stringify(dataset), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    customMetadata: {
      revision: String(dataset.revision),
      updatedAt: dataset.updatedAt,
      updatedBy: dataset.updatedBy,
    },
  });
}

function summaryOf(roleKey: string, roleId: string, game: Game, nickname: string | null, dataset: GachaDataset | null): GachaSummary {
  return {
    roleKey,
    roleId,
    game,
    nickname,
    revision: dataset?.revision ?? 0,
    recordCount: dataset?.records.length ?? 0,
    weaponRecordCount: dataset?.weaponRecords.length ?? 0,
    lastSyncTime: dataset?.lastSyncTime ?? null,
    updatedAt: dataset?.updatedAt ?? null,
    updatedBy: dataset?.updatedBy ?? null,
  };
}

async function upsertIndex(
  env: Env,
  userId: string,
  dataset: GachaDataset,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO gacha_index (
       user_id, role_key, game, role_id, revision, record_count, weapon_record_count,
       last_sync_time, updated_at, updated_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, role_key) DO UPDATE SET
       game = excluded.game,
       role_id = excluded.role_id,
       revision = excluded.revision,
       record_count = excluded.record_count,
       weapon_record_count = excluded.weapon_record_count,
       last_sync_time = excluded.last_sync_time,
       updated_at = excluded.updated_at,
       updated_by = excluded.updated_by`,
  )
    .bind(
      userId,
      dataset.roleKey,
      dataset.game,
      dataset.roleId,
      dataset.revision,
      dataset.records.length,
      dataset.weaponRecords.length,
      dataset.lastSyncTime,
      dataset.updatedAt,
      dataset.updatedBy,
    )
    .run();
}

/* ------------------------------ 角色上下文 ------------------------------ */

async function loadRoleRow(env: Env, userId: string, roleKey: string): Promise<RoleIndexRow> {
  const row = await env.DB.prepare(
    "SELECT * FROM role_index WHERE user_id = ? AND role_key = ?",
  )
    .bind(userId, roleKey)
    .first<RoleIndexRow>();
  if (!row) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在或尚未上传云端数据");
  return row;
}

/* ------------------------------ 接口：列表 / 读取 / 上传 ------------------------------ */

export async function handleGachaList(request: Request, env: Env): Promise<Response> {
  requireMethod(request, ["GET"]);
  const auth = await authenticate(request, env);
  const rows = await env.DB.prepare(
    `SELECT r.role_key, r.role_id, r.game, r.server_id, r.nickname, r.level, r.account_user_id,
            COALESCE(g.revision, 0) AS revision,
            COALESCE(g.record_count, 0) AS record_count,
            COALESCE(g.weapon_record_count, 0) AS weapon_record_count,
            g.last_sync_time,
            COALESCE(g.updated_at, r.updated_at) AS gacha_updated_at,
            COALESCE(g.updated_by, '') AS updated_by
     FROM role_index r
     LEFT JOIN gacha_index g ON g.user_id = r.user_id AND g.role_key = r.role_key
     WHERE r.user_id = ?
     ORDER BY (g.updated_at IS NULL) ASC, g.updated_at DESC, r.game ASC, r.account_user_id ASC, r.role_id ASC`,
  )
    .bind(auth.user.id)
    .all<{
      role_key: string;
      role_id: string;
      game: Game;
      server_id: string;
      nickname: string | null;
      level: number | null;
      account_user_id: string;
      revision: number;
      record_count: number;
      weapon_record_count: number;
      last_sync_time: number | null;
      gacha_updated_at: string;
      updated_by: string;
    }>();

  return jsonResponse({
    data: (rows.results ?? []).map((row) => ({
      roleKey: row.role_key,
      roleId: row.role_id,
      game: row.game,
      nickname: row.nickname,
      revision: row.revision ?? 0,
      recordCount: row.record_count ?? 0,
      weaponRecordCount: row.weapon_record_count ?? 0,
      lastSyncTime: row.last_sync_time ?? null,
      updatedAt: row.revision > 0 ? row.gacha_updated_at : null,
      updatedBy: row.revision > 0 ? row.updated_by || null : null,
    })),
  });
}

export async function handleGachaRole(
  request: Request,
  env: Env,
  roleParam: string,
): Promise<Response> {
  const auth = await authenticate(request, env);
  const roleKey = decodePathParam(roleParam).trim();
  if (!roleKey) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在");
  const row = await loadRoleRow(env, auth.user.id, roleKey);

  if (request.method === "GET") {
    const dataset = await readDataset(env, auth.user.id, roleKey);
    return jsonResponse({
      role: roleView(row),
      summary: summaryOf(row.role_key, row.role_id, row.game, row.nickname, dataset),
      dataset,
    });
  }

  if (request.method === "PUT") {
    const body = await readJsonBody(request, MAX_BODY_BYTES);
    const incoming = parseGachaPayload(body, request);
    const existing = await readDataset(env, auth.user.id, roleKey);
    const now = nowIso();
    const { dataset, merge } = mergeDataset(
      row.role_key,
      row.role_id,
      row.game,
      existing,
      incoming,
      now,
    );
    if (merge.changed) {
      await writeDataset(env, auth.user.id, dataset);
      await upsertIndex(env, auth.user.id, dataset);
      await audit(env, auth.user.id, "gacha.upload", {
        roleKey: row.role_key,
        revision: dataset.revision,
        added: merge.addedRecords + merge.addedWeaponRecords,
        updated: merge.updatedRecords + merge.updatedWeaponRecords,
        conflicts: merge.conflictCount,
        source: incoming.source,
      });
    }
    return jsonResponse({
      role: roleView(row),
      summary: summaryOf(row.role_key, row.role_id, row.game, row.nickname, dataset),
      dataset,
      merge,
    });
  }

  throw new ApiError(405, "METHOD_NOT_ALLOWED", `Method ${request.method} is not allowed`);
}

/* ------------------------------ 抽卡令牌签发 ------------------------------ */

async function fetchU8TokenByHytoken(hytoken: string, bindingUid: string): Promise<string> {
  const grantController = new AbortController();
  const grantTimer = setTimeout(() => grantController.abort(), 15_000);
  let grantJson: Record<string, unknown>;
  try {
    const grantResponse = await fetch("https://as.hypergryph.com/user/oauth2/v2/grant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: 1,
        appCode: U8_GRANT_APP_CODE,
        token: hytoken,
      }),
      signal: grantController.signal,
    });
    const text = await grantResponse.text();
    try {
      grantJson = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`OAuth grant 响应解析失败: ${sanitizeMessage(text, 160)}`);
    }
    if (grantJson.status !== 0) {
      const msg = typeof grantJson.msg === "string" ? grantJson.msg : "Unknown error";
      throw new Error(`Gacha OAuth grant failed: ${msg}`);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Gacha OAuth grant timed out");
    }
    throw error;
  } finally {
    clearTimeout(grantTimer);
  }

  const grantData = isPlainObject(grantJson.data) ? grantJson.data : null;
  const oauthToken = grantData?.token;
  if (typeof oauthToken !== "string" || !oauthToken) {
    throw new Error("Gacha OAuth grant 响应缺少 token");
  }

  const bindController = new AbortController();
  const bindTimer = setTimeout(() => bindController.abort(), 15_000);
  try {
    const bindResponse = await fetch(
      `https://${BINDING_API_HOST}/account/binding/v1/u8_token_by_uid`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: bindingUid, token: oauthToken }),
        signal: bindController.signal,
      },
    );
    const text = await bindResponse.text();
    let bindJson: Record<string, unknown>;
    try {
      bindJson = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`u8_token_by_uid 响应解析失败: ${sanitizeMessage(text, 160)}`);
    }
    const data = isPlainObject(bindJson.data) ? bindJson.data : null;
    const token = data?.token;
    if (typeof token !== "string" || !token) {
      const msg =
        typeof bindJson.msg === "string" && bindJson.msg
          ? bindJson.msg
          : "no token in response";
      throw new Error(`u8_token_by_uid failed: ${msg}`);
    }
    return token;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("u8_token_by_uid timed out");
    }
    throw error;
  } finally {
    clearTimeout(bindTimer);
  }
}

export async function handleGachaToken(
  request: Request,
  env: Env,
  roleParam: string,
): Promise<Response> {
  requireMethod(request, ["POST"]);
  const auth = await authenticate(request, env);
  const roleKey = decodePathParam(roleParam).trim();
  if (!roleKey) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在");
  const ctx: RoleContext = await resolveRoleContext(env, auth.user.id, roleKey);
  const bindingUid = ctx.role.bindingUid?.trim() ?? "";
  if (!bindingUid) {
    throw new ApiError(
      409,
      "CREDENTIAL_MISSING",
      "该角色缺少渠道绑定 UID，请在 EndProtocol 客户端重新上传最新账号数据",
    );
  }
  // 旧版上传数据没有 u8Authorized 字段，按已授权兼容；显式 false 表示客户端关闭了抽卡授权。
  if (ctx.role.u8Authorized === false) {
    throw new ApiError(
      403,
      "GACHA_NOT_AUTHORIZED",
      "该角色未在 EndProtocol 客户端开启抽卡记录授权，请先在客户端账号页授权后重新上传",
    );
  }
  if (!ctx.account.hytoken) {
    throw new ApiError(
      409,
      "CREDENTIAL_MISSING",
      "缺少 hytoken，无法签发抽卡令牌，请在 EndProtocol 客户端重新登录并上传最新数据",
    );
  }
  let token: string;
  try {
    token = await fetchU8TokenByHytoken(ctx.account.hytoken, bindingUid);
  } catch (error) {
    throw new ApiError(
      502,
      "GACHA_TOKEN_FAILED",
      `抽卡令牌签发失败: ${sanitizeMessage(
        error instanceof Error ? error.message : String(error),
        240,
      )}`,
    );
  }
  return jsonResponse({
    role: roleInfoOf(ctx.row, ctx.role),
    token,
  });
}

/* ------------------------------ 浏览器端同步转发 ------------------------------ */

interface RelayEndpoint {
  path: string;
  params: string[];
}

const RELAY_ENDPOINTS: Record<Game, Record<string, RelayEndpoint>> = {
  endfield: {
    meta: { path: "/api/record/char/meta", params: [] },
    char: { path: "/api/record/char", params: ["pool_type", "pool_id", "seq_id"] },
    weapon: { path: "/api/record/weapon", params: ["seq_id"] },
  },
  arknights: {
    cate: { path: "/api/gacha/cate", params: [] },
    history: { path: "/api/gacha/history", params: ["category", "gachaTs", "pos"] },
  },
};

/**
 * 抽卡上游接口只允许 Hypergryph 官方页面跨域，浏览器无法直接请求；
 * 这里提供一个**无状态、不落盘**的同源转发通道：仅允许固定端点与参数白名单，
 * 浏览器负责逐页拉取、归一化并最终通过 `PUT /gacha/roles/{roleKey}` 存储。
 */
export async function handleGachaRelay(
  request: Request,
  env: Env,
  roleParam: string,
  endpoint: string,
  url: URL,
): Promise<Response> {
  requireMethod(request, ["GET"]);
  const auth = await authenticate(request, env);
  const roleKey = decodePathParam(roleParam).trim();
  if (!roleKey) throw new ApiError(404, "ROLE_NOT_FOUND", "角色不存在");
  const row = await loadRoleRow(env, auth.user.id, roleKey);

  const game = row.game;
  const config = RELAY_ENDPOINTS[game]?.[endpoint];
  if (!config) {
    throw new ApiError(400, "VALIDATION_ERROR", "不支持的抽卡同步端点");
  }

  const token = request.headers.get("x-gacha-token")?.trim() ?? "";
  if (!token || token.length > 4096 || CONTROL_CHARS.test(token)) {
    throw new ApiError(400, "GACHA_TOKEN_REQUIRED", "缺少有效的抽卡令牌（X-Gacha-Token）");
  }

  const upstream = new URL(`${game === "endfield" ? EF_WEBVIEW_BASE : AK_WEBVIEW_BASE}${config.path}`);
  if (game === "endfield") {
    upstream.searchParams.append("lang", "zh-cn");
    upstream.searchParams.append("token", token);
    upstream.searchParams.append("server_id", "1");
  } else {
    upstream.searchParams.append("code", token);
  }
  for (const key of config.params) {
    const value = url.searchParams.get(key);
    if (value !== null && value !== "") {
      upstream.searchParams.append(key, value.slice(0, 256));
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/json, text/plain, */*",
    "User-Agent": game === "endfield" ? EF_USER_AGENT : AK_USER_AGENT,
    Referer:
      game === "endfield"
        ? `${EF_WEBVIEW_BASE}/page/gacha_char?u8_token=${encodeURIComponent(token)}&channel=1&lang=zh-cn&platform=Windows&server=1&subChannel=1`
        : `${AK_WEBVIEW_BASE}/gacha?lang=zh-cn`,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  let upstreamResponse: Response;
  let text: string;
  try {
    upstreamResponse = await fetch(upstream.toString(), {
      method: "GET",
      headers,
      signal: controller.signal,
    });
    text = await upstreamResponse.text();
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError(504, "GACHA_UPSTREAM_TIMEOUT", "抽卡上游接口请求超时");
    }
    throw new ApiError(
      502,
      "GACHA_UPSTREAM_FAILED",
      `抽卡上游接口请求失败: ${sanitizeMessage(
        error instanceof Error ? error.message : String(error),
        200,
      )}`,
    );
  } finally {
    clearTimeout(timer);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    if (!upstreamResponse.ok) {
      throw new ApiError(
        502,
        "GACHA_UPSTREAM_FAILED",
        `抽卡上游接口异常（HTTP ${upstreamResponse.status}）`,
      );
    }
    throw new ApiError(502, "GACHA_UPSTREAM_FAILED", "抽卡上游接口返回了无法解析的响应");
  }
  if (!upstreamResponse.ok) {
    const record = isPlainObject(parsed) ? parsed : {};
    const msg =
      typeof record.msg === "string"
        ? record.msg
        : typeof record.message === "string"
          ? record.message
          : Array.isArray(record.message)
            ? record.message.join("; ")
            : `HTTP ${upstreamResponse.status}`;
    throw new ApiError(502, "GACHA_UPSTREAM_FAILED", `抽卡上游接口失败: ${sanitizeMessage(msg, 200)}`);
  }
  return jsonResponse(parsed);
}

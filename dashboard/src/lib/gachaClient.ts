import { api, formatApiError } from "../api";
import type {
  Game,
  GachaPoolInfo,
  GachaRecord,
  GachaUploadResponse,
} from "../types";

/**
 * 网页端抽卡同步：浏览器主导的完整拉取流程。
 *
 * 1. `POST /gacha/roles/{roleKey}/token` 由服务端用 hytoken 只签发 u8token（抽卡凭据）；
 * 2. 浏览器逐页通过同源无状态转发读取 Hypergryph 抽卡接口（上游只允许官方页面跨域，
 *    浏览器无法直连），每页都在浏览器内解析、归一化并累积；
 * 3. 浏览器把完整结果 PUT 回 `/gacha/roles/{roleKey}`，由服务端做追加合并、冲突检测与落盘。
 */

const EF_TAB_MAX_PAGES = 500;
const WEAPON_MAX_PAGES = 500;
const AK_MAX_PAGES_PER_CATEGORY = 200;

const EF_POOL_TYPE_SPECIAL = "E_CharacterGachaPoolType_Special";
const EF_POOL_TYPE_JOINT = "E_CharacterGachaPoolType_Joint";
const EF_POOL_TYPE_STANDARD = "E_CharacterGachaPoolType_Standard";
const EF_WEAPON_POOL_TYPE = "E_WeaponGachaPoolType";
const AK_POOL_TYPE_SPECIAL = "E_CharacterGachaPoolType_Special";
const AK_POOL_TYPE_STANDARD = "E_CharacterGachaPoolType_Standard";

interface EndfieldTab {
  key?: string;
  label?: string;
  poolType?: string;
  poolId?: string;
}

interface EndfieldMeta {
  tabs?: EndfieldTab[];
}

interface PageData<T> {
  list?: T[];
  hasMore?: boolean;
}

interface ArknightsCategory {
  id?: string;
  name?: string;
}

interface ArknightsRawRecord {
  poolId?: string;
  poolName?: string;
  charId?: string;
  charName?: string;
  rarity?: number;
  isNew?: boolean;
  gachaTs?: string | number;
  pos?: number;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function upstreamError(envelope: Record<string, unknown>, fallback: string): string {
  const code = typeof envelope.code === "number" ? envelope.code : null;
  const msg =
    typeof envelope.msg === "string" && envelope.msg
      ? envelope.msg
      : typeof envelope.message === "string" && envelope.message
        ? envelope.message
        : Array.isArray(envelope.message)
          ? envelope.message.join("; ")
          : "";
  if (code === 40100) return `抽卡令牌已失效（code=40100）：${msg || "Token is invalid"}`;
  if (code !== null && code !== 0) return `抽卡接口返回错误（code=${code}）：${msg || fallback}`;
  return fallback;
}

function endfieldPoolTypeOf(poolId: string): string {
  if (poolId.startsWith("joint_")) return EF_POOL_TYPE_JOINT;
  if (poolId.startsWith("standard")) return EF_POOL_TYPE_STANDARD;
  return EF_POOL_TYPE_SPECIAL;
}

function arknightsPoolTypeOf(poolId: string): string {
  return poolId.startsWith("CLASSIC") ? AK_POOL_TYPE_STANDARD : AK_POOL_TYPE_SPECIAL;
}

function stringValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function normalizeEndfieldRecord(raw: unknown): GachaRecord | null {
  const item = asRecord(raw);
  const seqId = stringValue(item.seqId);
  const gachaTs = stringValue(item.gachaTs);
  if (!seqId || !gachaTs) return null;
  const out: GachaRecord = {
    kind: stringValue(item.kind) || "draw",
    poolId: stringValue(item.poolId),
    poolName: stringValue(item.poolName),
    nameText: stringValue(item.nameText),
    gachaTs,
    seqId,
  };
  const copyText = (key: string) => {
    const value = stringValue(item[key]);
    if (value) out[key] = value;
  };
  const copyBool = (key: string) => {
    if (typeof item[key] === "boolean") out[key] = item[key];
  };
  const copyNumber = (key: string) => {
    const value = numberValue(item[key]);
    if (value !== undefined) out[key] = value;
  };
  copyText("charId");
  copyText("charName");
  copyNumber("rarity");
  copyBool("isFree");
  copyBool("isNew");
  return out;
}

function normalizeEndfieldWeaponRecord(raw: unknown): GachaRecord | null {
  const item = asRecord(raw);
  const seqId = stringValue(item.seqId);
  const gachaTs = stringValue(item.gachaTs);
  if (!seqId || !gachaTs) return null;
  const out: GachaRecord = {
    kind: stringValue(item.kind) || "draw",
    poolId: stringValue(item.poolId),
    poolName: stringValue(item.poolName),
    nameText: stringValue(item.nameText),
    gachaTs,
    seqId,
  };
  const copyText = (key: string) => {
    const value = stringValue(item[key]);
    if (value) out[key] = value;
  };
  const copyBool = (key: string) => {
    if (typeof item[key] === "boolean") out[key] = item[key];
  };
  const rarity = numberValue(item.rarity);
  if (rarity !== undefined) out.rarity = rarity;
  copyText("weaponId");
  copyText("weaponName");
  copyText("weaponType");
  copyBool("isNew");
  return out;
}

function normalizeArknightsRecord(raw: unknown): GachaRecord | null {
  const item = asRecord(raw) as ArknightsRawRecord;
  const poolId = stringValue(item.poolId);
  const gachaTs = stringValue(item.gachaTs);
  const pos = numberValue(item.pos) ?? 0;
  const charName = stringValue(item.charName);
  if (!poolId || !gachaTs) return null;
  return {
    kind: "draw",
    poolId,
    poolName: stringValue(item.poolName),
    nameText: charName,
    charId: stringValue(item.charId),
    charName,
    // 明日方舟接口的 rarity 是星数减一（5 = 六星），入库统一 +1 与终末地/本地客户端一致。
    rarity: (numberValue(item.rarity) ?? 0) + 1,
    isNew: typeof item.isNew === "boolean" ? item.isNew : undefined,
    gachaTs,
    seqId: `${poolId}|${gachaTs}|${pos}`,
    pos,
  };
}

async function relay<T>(
  roleKey: string,
  endpoint: string,
  params: Record<string, string | undefined>,
  token: string,
): Promise<{ data: T; envelope: Record<string, unknown> }> {
  const raw = await api.relayGacha(roleKey, endpoint, params, token);
  const envelope = asRecord(raw);
  const code = envelope.code;
  if (typeof code === "number" && code !== 0) {
    throw new Error(upstreamError(envelope, "抽卡接口返回错误"));
  }
  if (envelope.data === undefined) {
    throw new Error(upstreamError(envelope, "抽卡接口响应缺少 data"));
  }
  return { data: envelope.data as T, envelope };
}

async function syncEndfield(
  roleKey: string,
  token: string,
  onProgress?: (message: string) => void,
): Promise<{
  pools: Record<string, GachaPoolInfo>;
  records: GachaRecord[];
  weaponPools: Record<string, GachaPoolInfo>;
  weaponRecords: GachaRecord[];
}> {
  const metaData = (await relay<EndfieldMeta>(roleKey, "meta", {}, token)).data;
  const tabs = Array.isArray(metaData?.tabs) ? metaData.tabs : [];
  if (tabs.length === 0) {
    throw new Error("终末地抽卡接口未返回任何卡池（meta.tabs 为空），请确认抽卡授权有效");
  }

  const seenRecords = new Map<string, GachaRecord>();
  const pools: Record<string, GachaPoolInfo> = {};
  for (const tab of tabs) {
    if (tab.poolId) {
      pools[tab.poolId] = {
        poolName: tab.label ?? "",
        poolType: tab.poolType ?? endfieldPoolTypeOf(tab.poolId),
      };
    }
  }

  for (let index = 0; index < tabs.length; index += 1) {
    const tab = tabs[index];
    const poolType = tab.poolType ?? "";
    if (!poolType) continue;
    let seqId: string | undefined;
    for (let pageNo = 1; pageNo <= EF_TAB_MAX_PAGES; pageNo += 1) {
      onProgress?.(
        `角色寻访 ${index + 1}/${tabs.length} ${tab.label ?? tab.key ?? ""} 第 ${pageNo} 页…`,
      );
      const { data } = await relay<PageData<unknown>>(roleKey, "char", {
        pool_type: poolType,
        pool_id: tab.poolId,
        seq_id: seqId,
      }, token);
      const page = asRecord(data);
      const list = Array.isArray(page.list) ? page.list : [];
      for (const raw of list) {
        const record = normalizeEndfieldRecord(raw);
        if (!record) continue;
        const key = String(record.seqId);
        if (!seenRecords.has(key)) {
          seenRecords.set(key, record);
          const poolId = String(record.poolId ?? "");
          if (poolId && !pools[poolId]) {
            pools[poolId] = {
              poolName: String(record.poolName ?? ""),
              poolType: endfieldPoolTypeOf(poolId),
            };
          }
        }
      }
      if (page.hasMore !== true || list.length === 0) break;
      const last = asRecord(list[list.length - 1]);
      seqId = stringValue(last.seqId);
      if (!seqId) break;
      if (pageNo === EF_TAB_MAX_PAGES) {
        throw new Error(`卡池 ${tab.label ?? tab.key ?? ""} 超过安全翻页上限，已中止同步`);
      }
    }
  }

  const seenWeapons = new Map<string, GachaRecord>();
  let weaponSeq: string | undefined;
  for (let pageNo = 1; pageNo <= WEAPON_MAX_PAGES; pageNo += 1) {
    onProgress?.(`武器寻访 第 ${pageNo} 页…`);
    const { data } = await relay<PageData<unknown>>(
      roleKey,
      "weapon",
      { seq_id: weaponSeq },
      token,
    );
    const page = asRecord(data);
    const list = Array.isArray(page.list) ? page.list : [];
    for (const raw of list) {
      const record = normalizeEndfieldWeaponRecord(raw);
      if (!record) continue;
      const key = String(record.seqId);
      if (!seenWeapons.has(key)) seenWeapons.set(key, record);
    }
    if (page.hasMore !== true || list.length === 0) break;
    const last = asRecord(list[list.length - 1]);
    weaponSeq = stringValue(last.seqId);
    if (!weaponSeq) break;
    if (pageNo === WEAPON_MAX_PAGES) {
      throw new Error("武器寻访超过安全翻页上限，已中止同步");
    }
  }

  const weaponPools: Record<string, GachaPoolInfo> = {};
  for (const record of seenWeapons.values()) {
    const poolId = String(record.poolId ?? "");
    if (poolId && !weaponPools[poolId]) {
      weaponPools[poolId] = {
        poolName: String(record.poolName ?? ""),
        poolType: EF_WEAPON_POOL_TYPE,
      };
    }
  }

  return {
    pools,
    records: Array.from(seenRecords.values()),
    weaponPools,
    weaponRecords: Array.from(seenWeapons.values()),
  };
}

async function syncArknights(
  roleKey: string,
  token: string,
  onProgress?: (message: string) => void,
): Promise<{
  pools: Record<string, GachaPoolInfo>;
  records: GachaRecord[];
}> {
  const rawCategories = (await relay<unknown>(roleKey, "cate", {}, token)).data;
  const categories = (Array.isArray(rawCategories) ? rawCategories : [])
    .map((item) => asRecord(item) as ArknightsCategory)
    .filter((item): item is ArknightsCategory & { id: string } => typeof item.id === "string" && item.id.length > 0);
  if (categories.length === 0) {
    // 明日方舟接口对无效 token 也返回 code=0 + 空数组，必须显式视为鉴权失败。
    throw new Error(
      "明日方舟卡池分类为空，可能是抽卡令牌失效/未授权，请在客户端确认抽卡授权并重新登录后重试",
    );
  }

  const seen = new Map<string, GachaRecord>();
  for (let index = 0; index < categories.length; index += 1) {
    const category = categories[index];
    let cursor: { gachaTs: string; pos: number } | null = null;
    for (let pageNo = 1; pageNo <= AK_MAX_PAGES_PER_CATEGORY; pageNo += 1) {
      const label = (category.name ?? category.id).replace(/\s+/g, " ");
      onProgress?.(`分类 ${index + 1}/${categories.length} ${label} 第 ${pageNo} 页…`);
      const { data } = await relay<PageData<unknown>>(
        roleKey,
        "history",
        {
          category: category.id,
          gachaTs: cursor?.gachaTs,
          pos: cursor ? String(cursor.pos) : undefined,
        },
        token,
      );
      const page = asRecord(data);
      const list = Array.isArray(page.list) ? page.list : [];
      for (const raw of list) {
        const record = normalizeArknightsRecord(raw);
        if (!record) continue;
        const key = String(record.seqId);
        if (!seen.has(key)) seen.set(key, record);
      }
      if (page.hasMore !== true || list.length === 0) break;
      const last = asRecord(list[list.length - 1]);
      const gachaTs = stringValue(last.gachaTs);
      const pos = numberValue(last.pos);
      if (!gachaTs || pos === undefined) break;
      cursor = { gachaTs, pos };
      if (pageNo === AK_MAX_PAGES_PER_CATEGORY) {
        throw new Error(`分类 ${label} 超过安全翻页上限，已中止同步`);
      }
    }
  }

  const records = Array.from(seen.values());
  const pools: Record<string, GachaPoolInfo> = {};
  for (const record of records) {
    const poolId = String(record.poolId ?? "");
    if (poolId && !pools[poolId]) {
      pools[poolId] = {
        poolName: String(record.poolName ?? ""),
        poolType: arknightsPoolTypeOf(poolId),
      };
    }
  }
  return { pools, records };
}

export interface BrowserSyncResult {
  response: GachaUploadResponse;
  fetchedRecords: number;
  fetchedWeaponRecords: number;
}

/**
 * 在浏览器中同步某个角色的抽卡记录，并把完整结果提交给云端存储。
 * 整个流程由浏览器驱动：逐页获取 → 归一化 → 提交；服务端只签发令牌、无状态转发单页并存储。
 */
export async function syncGachaFromBrowser(
  roleKey: string,
  options: {
    game: Game;
    onProgress?: (message: string) => void;
    onToken?: (session: { token: string }) => void;
  },
): Promise<BrowserSyncResult> {
  const { game, onProgress } = options;
  onProgress?.("正在签发抽卡令牌…");
  const session = await api.getGachaToken(roleKey);
  if (!session.token) {
    throw new Error("服务端未返回抽卡令牌");
  }
  options.onToken?.({ token: session.token });

  if (game === "endfield") {
    const fetched = await syncEndfield(roleKey, session.token, onProgress);
    onProgress?.("正在提交到云端并合并…");
    const response = await api.uploadGacha(roleKey, {
      source: "web",
      lastSyncTime: Date.now(),
      pools: fetched.pools,
      records: fetched.records,
      weaponPools: fetched.weaponPools,
      weaponRecords: fetched.weaponRecords,
    });
    return {
      response,
      fetchedRecords: fetched.records.length,
      fetchedWeaponRecords: fetched.weaponRecords.length,
    };
  }

  const fetched = await syncArknights(roleKey, session.token, onProgress);
  onProgress?.("正在提交到云端并合并…");
  const response = await api.uploadGacha(roleKey, {
    source: "web",
    lastSyncTime: Date.now(),
    pools: fetched.pools,
    records: fetched.records,
    weaponPools: {},
    weaponRecords: [],
  });
  return { response, fetchedRecords: fetched.records.length, fetchedWeaponRecords: 0 };
}

export function describeSyncError(error: unknown): string {
  return formatApiError(error);
}

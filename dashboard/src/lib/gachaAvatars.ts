import type { Game, GachaRecord } from "../types";
import { fetchWikiCatalog } from "./sklandClient";

/**
 * 抽卡分析（保底图）六星头像映射——纯浏览器端解析，与客户端本地
 * `resolve_gacha_avatar_map` 口径保持一致：
 * - 明日方舟：直接按 CDN 规则拼 `https://web.hycdn.cn/arknights/game/assets/char/avatar/{charId}.png`；
 * - 终末地：缓存映射优先，缺失项按显示名称在 wiki_catalog（`/web/v1/wiki/item/catalog`）
 *   的 `brief.cover` 中匹配；目录由浏览器直连森空岛拉取（服务端不参与）。
 */

const AVATAR_CACHE_KEY = "ep-cloud-gacha-avatar-map-v1";
const WIKI_ICON_CACHE_KEY = "ep-cloud-gacha-wiki-icons-v1";

function readStringMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [entryKey, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string" && value) out[entryKey] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeStringMap(key: string, map: Record<string, string>): void {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // localStorage 不可用时忽略，仅本次会话生效。
  }
}

function arknightsAvatarUrl(charId: string): string {
  return `https://web.hycdn.cn/arknights/game/assets/char/avatar/${charId}.png`;
}

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** 解析 wiki 目录为「显示名 -> 图标」映射（与 Rust resolve_missing_from_catalog 一致） */
function buildNameToIcon(catalogData: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const root = catalogData as { catalog?: unknown; data?: { catalog?: unknown } } | null;
  const catalog = root?.catalog ?? root?.data?.catalog;
  if (!Array.isArray(catalog)) return out;

  for (const entry of catalog) {
    const typeSubs = (entry as { typeSub?: unknown }).typeSub;
    if (!Array.isArray(typeSubs)) continue;
    for (const sub of typeSubs) {
      const subRecord = sub as { id?: unknown; items?: unknown };
      const subKind =
        subRecord.id === "1" ? "char" : subRecord.id === "2" ? "weapon" : null;
      if (!Array.isArray(subRecord.items)) continue;
      for (const item of subRecord.items) {
        const itemRecord = item as {
          name?: unknown;
          brief?: { name?: unknown; cover?: unknown; associate?: unknown };
        };
        const brief = itemRecord.brief;
        const associate =
          brief?.associate && typeof brief.associate === "object"
            ? (brief.associate as { type?: unknown; name?: unknown })
            : null;
        const associateType = trimmed(associate?.type);
        const kind =
          associateType === "char" || associateType === "weapon"
            ? associateType
            : subKind;
        const cover = trimmed(brief?.cover);
        const name =
          trimmed(associate?.name) ||
          trimmed(brief?.name) ||
          trimmed(itemRecord.name);
        if (!kind || !cover || !name) continue;
        if (!out.has(name)) out.set(name, cover);
      }
    }
  }
  return out;
}

/** 收集六星记录需要的 id -> 显示名 */
function collectNeeded(records: GachaRecord[]): Map<string, string> {
  const needed = new Map<string, string>();
  for (const rec of records) {
    if (rec.kind !== "draw" || rec.rarity !== 6) continue;
    const charId = trimmed(rec.charId);
    if (charId) {
      const name = trimmed(rec.charName) || trimmed(rec.nameText);
      if (!needed.has(charId)) needed.set(charId, name);
      continue;
    }
    const weaponId = trimmed(rec.weaponId);
    if (weaponId) {
      const name = trimmed(rec.weaponName) || trimmed(rec.nameText);
      if (!needed.has(weaponId)) needed.set(weaponId, name);
      continue;
    }
    // 兼容历史云端数据（旧版服务端清洗曾丢弃角色记录的 charId/charName）：
    // 没有 id 时以 `name:<显示名>` 作键，终末地仍可按显示名匹配 Wiki 目录图标。
    const name = trimmed(rec.charName) || trimmed(rec.nameText);
    if (name) {
      const key = `name:${name}`;
      if (!needed.has(key)) needed.set(key, name);
    }
  }
  return needed;
}

const inflight = new Map<string, Promise<Record<string, string>>>();

/**
 * 解析六星角色/武器的头像 URL。
 * 失败时静默返回已有缓存（图表退回文字首字占位）。
 */
export function resolveGachaAvatarMap(
  roleKey: string,
  game: Game,
  records: GachaRecord[],
): Promise<Record<string, string>> {
  const needed = collectNeeded(records);
  if (needed.size === 0) return Promise.resolve({});

  if (game === "arknights") {
    const out: Record<string, string> = {};
    for (const id of needed.keys()) {
      // 明日方舟头像 CDN 只能用 charId（char_xxx）拼接；缺失 id 的历史记录退回首字占位。
      if (!id.startsWith("name:")) out[id] = arknightsAvatarUrl(id);
    }
    return Promise.resolve(out);
  }

  const key = `${roleKey}:${[...needed.keys()].sort().join(",")}`;
  const existing = inflight.get(key);
  if (existing) return existing;

  const task = (async () => {
    const cache = readStringMap(AVATAR_CACHE_KEY);
    const icons = readStringMap(WIKI_ICON_CACHE_KEY);

    // 先用本地已缓存的目录名称映射补齐，再决定是否需要联网拉取目录
    let changed = false;
    for (const [id, name] of needed) {
      if (!cache[id] && name && icons[name]) {
        cache[id] = icons[name];
        changed = true;
      }
    }

    const missing: [string, string][] = [];
    for (const [id, name] of needed) {
      if (!cache[id] && name) missing.push([id, name]);
    }

    if (missing.length > 0) {
      try {
        const catalog = await fetchWikiCatalog(roleKey);
        const nameToIcon = buildNameToIcon(catalog);
        for (const [name, icon] of nameToIcon) {
          if (icons[name] !== icon) {
            icons[name] = icon;
            changed = true;
          }
        }
        writeStringMap(WIKI_ICON_CACHE_KEY, icons);
        for (const [id, name] of missing) {
          const icon = nameToIcon.get(name);
          if (icon) {
            cache[id] = icon;
            changed = true;
          }
        }
      } catch {
        // 目录拉取失败时保持已有缓存，不阻塞图表渲染。
      }
    }

    if (changed) writeStringMap(AVATAR_CACHE_KEY, cache);

    const out: Record<string, string> = {};
    for (const id of needed.keys()) if (cache[id]) out[id] = cache[id];
    return out;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, task);
  return task;
}

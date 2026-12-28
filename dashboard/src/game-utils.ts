import type {
  ArknightsBuilding,
  ArknightsChar,
  ArknightsHire,
  ArknightsRoomSegment,
  EndfieldChar,
  EndfieldRoom,
} from "./game-types";

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/* ------------------------------ 终末地 ------------------------------ */

export function endfieldRarity(char: EndfieldChar): number {
  const raw = char.charData?.rarity?.value ?? char.charData?.rarity?.key ?? "";
  const match = /(\d+)/.exec(String(raw));
  return match ? Number(match[1]) : 4;
}

export const ENDFIELD_RARITY_COLORS: Record<number, string> = {
  6: "#ff7100",
  5: "#ffcc00",
  4: "#b380ff",
  3: "#4aa8ff",
  2: "#4aa8ff",
  1: "#9ca3af",
};

export function endfieldRarityColor(rarity: number): string {
  return ENDFIELD_RARITY_COLORS[rarity] ?? ENDFIELD_RARITY_COLORS[4];
}

export const ROOM_META: Record<number, { label: string }> = {
  0: { label: "总控中枢" },
  1: { label: "制造舱" },
  2: { label: "培养舱" },
  5: { label: "会客室" },
};

/** 总控中枢置顶，其余保持接口顺序；未识别类型（如 type=3）不展示 */
export function sortSpaceshipRooms(rooms: EndfieldRoom[]): EndfieldRoom[] {
  return rooms
    .filter((room) => ROOM_META[room.type ?? -1])
    .sort((a, b) => (a.type === 0 ? 0 : 1) - (b.type === 0 ? 0 : 1));
}

export const MOOD_MAX = 10000;
export const TRUST_CLOSE_THRESHOLD = 300;
export const TRUST_MAX_THRESHOLD = 1500;

export function moodPercent(physicalStrength?: number): number {
  return clamp(Math.round(((physicalStrength ?? 0) / MOOD_MAX) * 100), 0, 100);
}

export function trustPercent(favorability?: number): number {
  const fav = favorability ?? 0;
  if (fav >= TRUST_MAX_THRESHOLD) return 200;
  if (fav >= TRUST_CLOSE_THRESHOLD) {
    return clamp(
      100 +
        Math.floor(
          ((fav - TRUST_CLOSE_THRESHOLD) / (TRUST_MAX_THRESHOLD - TRUST_CLOSE_THRESHOLD)) * 100,
        ),
      100,
      199,
    );
  }
  return clamp(Math.floor((fav / TRUST_CLOSE_THRESHOLD) * 100), 0, 99);
}

export type TrustLevel = "friendly" | "close" | "trust";

export function trustLevel(favorability?: number): TrustLevel {
  const fav = favorability ?? 0;
  if (fav >= TRUST_MAX_THRESHOLD) return "trust";
  if (fav >= TRUST_CLOSE_THRESHOLD) return "close";
  return "friendly";
}

export const TRUST_LABELS: Record<TrustLevel, string> = {
  friendly: "友好",
  close: "亲近",
  trust: "信赖",
};

export function moodTone(percent: number): { bar: string; text: string } {
  if (percent >= 50) {
    return { bar: "bg-emerald-500", text: "text-emerald-600 dark:text-emerald-400" };
  }
  if (percent >= 25) {
    return { bar: "bg-amber-500", text: "text-amber-600 dark:text-amber-400" };
  }
  return { bar: "bg-rose-500", text: "text-rose-600 dark:text-rose-400" };
}

export const DOMAIN_NAMES: Record<string, string> = {
  domain_1: "谷地",
  domain_2: "武陵",
};

export const DOMAIN_MONEY_NAMES: Record<string, string> = {
  domain_1: "谷地调度券",
  domain_2: "武陵调度券",
};

export function formatMoney(value?: string | number | null): string {
  const num = typeof value === "number" ? value : Number(value ?? 0);
  if (!Number.isFinite(num)) return "0";
  if (Math.abs(num) >= 10000) {
    const wan = num / 10000;
    return `${wan >= 100 ? wan.toFixed(0) : wan.toFixed(1)}w`;
  }
  return String(Math.round(num));
}

export function formatUnixSeconds(value?: string | number | null): string {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return "—";
  const ms = num * 1000 + 8 * 60 * 60 * 1000;
  const iso = new Date(ms).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

export function formatCountdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "已就绪";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours} 小时 ${minutes} 分`;
  if (minutes > 0) return `${minutes} 分 ${seconds} 秒`;
  return `${seconds} 秒`;
}

/* ----------------------------- 明日方舟 ----------------------------- */

export const ARKNIGHTS_AVATAR_BASE = "https://web.hycdn.cn/arknights/game/assets/char_skin/avatar/";

export function arknightsAvatarUrl(charId?: string): string | null {
  if (!charId) return null;
  return `${ARKNIGHTS_AVATAR_BASE}${encodeURIComponent(`${charId}#1`)}.png`;
}

export const ARKNIGHTS_PROFESSION_LABELS: Record<string, string> = {
  PIONEER: "先锋",
  WARRIOR: "近卫",
  SNIPER: "狙击",
  TANK: "重装",
  MEDIC: "医疗",
  SUPPORT: "辅助",
  CASTER: "术师",
  SPECIAL: "特种",
  TOKEN: "召唤物",
  TRAP: "陷阱",
};

export function arknightsProfessionLabel(profession?: string): string {
  if (!profession) return "未知";
  return ARKNIGHTS_PROFESSION_LABELS[profession] ?? profession;
}

export const ARKNIGHTS_RARITY_COLORS: Record<number, string> = {
  6: "#ff8c00",
  5: "#ffcc00",
  4: "#b380ff",
  3: "#4aa8ff",
  2: "#7ed957",
  1: "#9ca3af",
};

export function arknightsStars(rarity?: number): number {
  return clamp((rarity ?? 0) + 1, 1, 6);
}

export function arknightsRarityColor(stars: number): string {
  return ARKNIGHTS_RARITY_COLORS[stars] ?? ARKNIGHTS_RARITY_COLORS[4];
}

export function arknightsCharName(
  char: ArknightsChar,
  infoMap: Record<string, { name?: string }> | undefined,
): string {
  if (!char.charId) return "未知干员";
  return infoMap?.[char.charId]?.name ?? char.charId;
}

export const ARKNIGHTS_MOOD_DIVISOR = 360000;
export const ARKNIGHTS_MOOD_MAX = 24;
const ARKNIGHTS_AP_FULL = ARKNIGHTS_MOOD_DIVISOR * ARKNIGHTS_MOOD_MAX;

export function arknightsMoodOf(ap?: number): number {
  return Math.round(((ap ?? 0) / ARKNIGHTS_MOOD_DIVISOR) * 10) / 10;
}

export function arknightsMoodPercent(ap?: number): number {
  return clamp(Math.round(((ap ?? 0) / ARKNIGHTS_AP_FULL) * 100), 0, 100);
}

export function laborPercent(
  labor: ArknightsBuilding["labor"] | null | undefined,
): number {
  if (!labor || !labor.maxValue || labor.maxValue <= 0) return 0;
  return clamp(Math.round(((labor.value ?? 0) / labor.maxValue) * 100), 0, 100);
}

export function laborRemainingMs(
  labor: ArknightsBuilding["labor"] | null | undefined,
  nowMs: number,
): number {
  if (!labor) return 0;
  if ((labor.value ?? 0) >= (labor.maxValue ?? 0)) return 0;
  const elapsedMs = Math.max(0, nowMs - (labor.lastUpdateTime ?? 0) * 1000);
  return Math.max(0, (labor.remainSecs ?? 0) * 1000 - elapsedMs);
}

export interface ManufactureState {
  kind: "producing" | "done" | "idle";
  percent: number;
  completeAtTs: number;
}

export function manufactureState(
  segment: ArknightsRoomSegment | null | undefined,
  nowMs: number,
): ManufactureState {
  if (!segment) return { kind: "idle", percent: 0, completeAtTs: -1 };
  const cwt = segment.completeWorkTime ?? -1;
  const cwtMs = cwt * 1000;
  if (cwt > 0 && cwtMs > nowMs) {
    const startMs = (segment.lastUpdateTime ?? 0) * 1000;
    const spanMs = cwtMs - startMs;
    const doneMs = nowMs - startMs;
    const percent = spanMs > 0 ? clamp((doneMs / spanMs) * 100, 0, 100) : 0;
    return { kind: "producing", percent, completeAtTs: cwt };
  }
  if ((segment.complete ?? 0) > 0) {
    return { kind: "done", percent: 100, completeAtTs: cwt };
  }
  return { kind: "idle", percent: 0, completeAtTs: -1 };
}

export const HIRE_REFRESH_LIMIT = 3;

export function hireRefreshState(
  hire: ArknightsHire | null | undefined,
  nowMs: number,
): { used: number; total: number; remainMs: number; ready: boolean } {
  const used = clamp(hire?.refreshCount ?? 0, 0, HIRE_REFRESH_LIMIT);
  const full = used >= HIRE_REFRESH_LIMIT;
  const cwt = hire?.completeWorkTime ?? 0;
  const remainMs = full || cwt <= 0 ? 0 : Math.max(0, cwt * 1000 - nowMs);
  return { used, total: HIRE_REFRESH_LIMIT, remainMs, ready: full };
}

export function tradingSummary(segment: ArknightsRoomSegment): {
  count: number;
  limit: number;
  isGold: boolean;
} {
  const count = segment.stock ?? 0;
  const limit = segment.stockLimit ?? 0;
  const isGold = segment.strategy === "O_GOLD";
  return { count, limit, isGold };
}

export function dormRestSummary(building: ArknightsBuilding | null | undefined): {
  percent: number;
  restingCount: number;
  charCount: number;
} {
  const dorms = building?.dormitories ?? [];
  let apSum = 0;
  let count = 0;
  let resting = 0;
  for (const dorm of dorms) {
    for (const char of dorm.chars ?? []) {
      apSum += arknightsMoodPercent(char.ap);
      count += 1;
      if (arknightsMoodOf(char.ap) < 23.95) resting += 1;
    }
  }
  return {
    percent: count > 0 ? apSum / count : 0,
    restingCount: resting,
    charCount: count,
  };
}

export function activityLabel(actId?: string): string {
  if (!actId) return "未知活动";
  return actId;
}

export const RECRUIT_STATE_LABELS: Record<number, string> = {
  0: "空闲",
  1: "招募中",
  2: "已完成",
};

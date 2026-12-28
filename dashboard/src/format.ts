import type { Game, RunKind, RunStatus } from "./types";

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

export function formatDateTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "—";
  const shifted = new Date(ms + SHANGHAI_OFFSET_MS);
  const iso = shifted.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;
}

export function formatShortDateTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "—";
  const iso = new Date(ms + SHANGHAI_OFFSET_MS).toISOString();
  return `${iso.slice(5, 10)} ${iso.slice(11, 16)}`;
}

export function formatTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "—";
  const iso = new Date(ms + SHANGHAI_OFFSET_MS).toISOString();
  return iso.slice(11, 16);
}

export function formatDate(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}

export function formatRelative(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "—";
  const diff = Date.now() - ms;
  const abs = Math.abs(diff);
  const suffix = diff >= 0 ? "前" : "后";
  if (abs < 45 * 1000) return "刚刚";
  if (abs < 60 * 60 * 1000) return `${Math.round(abs / 60000)} 分钟${suffix}`;
  if (abs < 24 * 60 * 60 * 1000) return `${Math.round(abs / 3600000)} 小时${suffix}`;
  if (abs < 30 * 24 * 60 * 60 * 1000) return `${Math.round(abs / 86400000)} 天${suffix}`;
  return formatDate(ms);
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes} 分 ${rest} 秒`;
}

export function formatPercent(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

/** 当前 UTC+8 日期，格式 YYYY-MM-DD */
export function shanghaiDateKey(ms: number = Date.now()): string {
  return new Date(ms + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}

/** 对 YYYY-MM-DD 做天数偏移（按 UTC 计算，避免本地时区干扰） */
export function addDaysKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const base = Date.UTC(y, (m || 1) - 1, d || 1);
  return new Date(base + delta * 86400000).toISOString().slice(0, 10);
}

export function weekdayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const day = new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
  return ["日", "一", "二", "三", "四", "五", "六"][day] ?? "";
}

export const gameLabels: Record<Game, string> = {
  endfield: "终末地",
  arknights: "明日方舟",
};

export const kindLabels: Record<RunKind, string> = {
  manual: "手动",
  schedule: "定时",
  retry: "重试",
};

export const runStatusLabels: Record<RunStatus, string> = {
  running: "运行中",
  completed: "已完成",
  failed: "运行失败",
  skipped: "已跳过",
};

export const roleStatusLabels: Record<string, string> = {
  success: "成功",
  already_signed: "已签到",
  failed: "失败",
  never: "未签到",
};

export function isGame(value: string): value is Game {
  return value === "endfield" || value === "arknights";
}

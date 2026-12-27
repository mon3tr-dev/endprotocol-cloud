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

export function formatTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return "—";
  const iso = new Date(ms + SHANGHAI_OFFSET_MS).toISOString();
  return iso.slice(11, 16);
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

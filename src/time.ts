export const SHANGHAI_TIMEZONE = "Asia/Shanghai";
export const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
export const PRIMARY_CLOCK = "08:00";
export const RETRY_CLOCK = "16:00";
export const PRIMARY_CRON = "0 0 * * *";
export const RETRY_CRON = "0 8 * * *";

export function nowIso(): string {
  return new Date().toISOString();
}

export function shanghaiDateKey(input: Date | number | string = Date.now()): string {
  const millis = typeof input === "number" ? input : new Date(input).getTime();
  return new Date(millis + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}

export function shanghaiClockLabel(input: Date | number | string = Date.now()): string {
  const millis = typeof input === "number" ? input : new Date(input).getTime();
  return new Date(millis + SHANGHAI_OFFSET_MS).toISOString().slice(11, 16);
}

export function nextShanghaiClock(
  hour: number,
  minute: number,
  fromMs: number = Date.now(),
): string {
  const shifted = new Date(fromMs + SHANGHAI_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  let target = Date.UTC(year, month, day, hour, minute, 0, 0) - SHANGHAI_OFFSET_MS;
  if (target <= fromMs) target += 24 * 60 * 60 * 1000;
  return new Date(target).toISOString();
}

export function sanitizeMessage(value: unknown, maxLength = 400): string {
  const text = typeof value === "string" ? value : String(value ?? "");
  const cleaned = text
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function addDaysIso(baseIso: string, days: number): string {
  return new Date(new Date(baseIso).getTime() + days * 86_400_000).toISOString();
}

import { describe, expect, it } from "vitest";
import {
  nextShanghaiClock,
  sanitizeMessage,
  shanghaiClockLabel,
  shanghaiDateKey,
} from "../src/time";

describe("time helpers", () => {
  it("computes Shanghai date keys across UTC midnight", () => {
    expect(shanghaiDateKey("2026-12-27T15:59:59.000Z")).toBe("2026-12-27");
    expect(shanghaiDateKey("2026-12-27T16:00:00.000Z")).toBe("2026-12-28");
    expect(shanghaiDateKey("2026-12-27T23:59:59.000Z")).toBe("2026-12-28");
  });

  it("formats clock labels in UTC+8", () => {
    expect(shanghaiClockLabel("2026-12-27T00:00:00.000Z")).toBe("08:00");
    expect(shanghaiClockLabel("2026-12-27T08:00:00.000Z")).toBe("16:00");
  });

  it("finds the next 08:00 / 16:00 Shanghai occurrence", () => {
    const beforeEight = Date.parse("2026-12-27T23:30:00.000Z"); // 07:30 UTC+8 next day
    expect(nextShanghaiClock(8, 0, beforeEight)).toBe("2026-12-28T00:00:00.000Z");
    expect(nextShanghaiClock(16, 0, beforeEight)).toBe("2026-12-28T08:00:00.000Z");

    const atEight = Date.parse("2026-12-28T00:00:00.000Z");
    expect(nextShanghaiClock(8, 0, atEight)).toBe("2026-12-29T00:00:00.000Z");
    expect(nextShanghaiClock(16, 0, atEight)).toBe("2026-12-28T08:00:00.000Z");
  });

  it("sanitizes control characters and truncates", () => {
    expect(sanitizeMessage("a\nb\tc\u0000d")).toBe("a b c d");
    expect(sanitizeMessage("1234567890", 5)).toBe("1234…");
  });
});

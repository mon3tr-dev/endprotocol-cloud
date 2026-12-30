import { describe, expect, it } from "vitest";
import { accumulate, type RoleStats } from "../src/roles";
import type { RoleIndexRow } from "../src/types";

function emptyStats(): RoleStats {
  return {
    total: 0,
    cloudSignEnabled: 0,
    success: 0,
    alreadySigned: 0,
    failed: 0,
    neverChecked: 0,
    pendingToday: 0,
  };
}

function roleRow(overrides: Partial<RoleIndexRow>): RoleIndexRow {
  return {
    user_id: "u1",
    role_key: "endfield:r1",
    role_id: "r1",
    account_user_id: "a1",
    game: "endfield",
    server_id: "1",
    nickname: null,
    level: null,
    cloud_sign: 1,
    last_status: null,
    last_run_id: null,
    last_run_date: null,
    last_checked_at: null,
    last_code: null,
    last_error: null,
    created_at: "2026-12-30T00:00:00.000Z",
    updated_at: "2026-12-30T00:00:00.000Z",
    ...overrides,
  };
}

describe("overview role stats (shanghai day gating)", () => {
  it("counts today's run status into today's stats", () => {
    const stats = emptyStats();
    accumulate(stats, roleRow({ last_status: "success", last_run_date: "2026-12-30" }), "2026-12-30");
    accumulate(
      stats,
      roleRow({ role_key: "endfield:r2", last_status: "already_signed", last_run_date: "2026-12-30" }),
      "2026-12-30",
    );
    accumulate(
      stats,
      roleRow({ role_key: "endfield:r3", last_status: "failed", last_run_date: "2026-12-30" }),
      "2026-12-30",
    );
    expect(stats).toMatchObject({
      total: 3,
      cloudSignEnabled: 3,
      success: 1,
      alreadySigned: 1,
      failed: 1,
      pendingToday: 0,
      neverChecked: 0,
    });
  });

  it("does not count previous days' status after the UTC+8 day rollover", () => {
    const stats = emptyStats();
    accumulate(
      stats,
      roleRow({ last_status: "success", last_run_date: "2026-12-29", last_run_id: "run-1" }),
      "2026-12-30",
    );
    expect(stats).toMatchObject({
      total: 1,
      cloudSignEnabled: 1,
      success: 0,
      alreadySigned: 0,
      failed: 0,
      pendingToday: 1,
      neverChecked: 1,
    });
  });

  it("treats roles without any run as pending and never-checked", () => {
    const stats = emptyStats();
    accumulate(stats, roleRow({}), "2026-12-30");
    expect(stats).toMatchObject({
      cloudSignEnabled: 1,
      success: 0,
      pendingToday: 1,
      neverChecked: 1,
    });
  });

  it("excludes roles with cloud sign disabled from today's counters", () => {
    const stats = emptyStats();
    accumulate(
      stats,
      roleRow({ cloud_sign: 0, last_status: "success", last_run_date: "2026-12-30" }),
      "2026-12-30",
    );
    expect(stats).toMatchObject({
      total: 1,
      cloudSignEnabled: 0,
      success: 1,
      pendingToday: 0,
    });
  });
});

import { describe, expect, it } from "vitest";
import { ApiError, type ErrorDetail } from "../src/http";
import {
  mergeDataset,
  parseGachaPayload,
} from "../src/gacha";
import type { GachaDataset } from "../src/types";

function expectApiError(fn: () => unknown): ApiError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error("expected ApiError");
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    source: "client",
    conflictPolicy: "existing" as const,
    replaceExisting: false,
    lastSyncTime: 2_000 as number | null,
    pools: {},
    records: [],
    weaponPools: {},
    weaponRecords: [],
    ...overrides,
  };
}

function charRecord(seqId: string, overrides: Record<string, unknown> = {}) {
  return {
    kind: "draw",
    poolId: "pool-1",
    poolName: "角色寻访",
    nameText: "测试角色",
    gachaTs: "1000",
    seqId,
    ...overrides,
  };
}

function datasetFrom(
  overrides: Partial<GachaDataset> = {},
): GachaDataset {
  return {
    schemaVersion: 1,
    roleKey: "endfield:1001",
    roleId: "1001",
    game: "endfield",
    revision: 1,
    updatedAt: "2026-01-01T00:00:00.000Z",
    updatedBy: "client",
    lastSyncTime: 1_000,
    pools: { "pool-1": { poolName: "角色寻访", poolType: "E_CharacterGachaPoolType_Standard" } },
    records: [charRecord("100"), charRecord("90")],
    weaponPools: {},
    weaponRecords: [],
    ...overrides,
  };
}

describe("mergeDataset", () => {
  it("creates the first dataset with revision 1 and sorted records", () => {
    const { dataset, merge } = mergeDataset(
      "endfield:1001",
      "1001",
      "endfield",
      null,
      payload({
        records: [charRecord("50", { gachaTs: "500" }), charRecord("200", { gachaTs: "2000" })],
      }),
      "2026-01-01T00:00:00.000Z",
    );
    expect(dataset.revision).toBe(1);
    expect(dataset.records.map((record) => record.seqId)).toEqual(["200", "50"]);
    expect(merge.changed).toBe(true);
    expect(merge.addedRecords).toBe(2);
    expect(merge.conflictCount).toBe(0);
  });

  it("appends new records while keeping existing ones", () => {
    const existing = datasetFrom();
    const { dataset, merge } = mergeDataset(
      "endfield:1001",
      "1001",
      "endfield",
      existing,
      payload({
        records: [
          charRecord("100"),
          charRecord("90"),
          charRecord("300", { gachaTs: "3000" }),
        ],
      }),
      "2026-01-02T00:00:00.000Z",
    );
    expect(dataset.revision).toBe(2);
    expect(merge.addedRecords).toBe(1);
    expect(merge.unchangedRecords).toBe(2);
    expect(merge.retainedExistingRecords).toBe(0);
    expect(dataset.records.map((record) => record.seqId)).toEqual(["300", "100", "90"]);
  });

  it("retains existing records omitted by a non-replacing upload", () => {
    const existing = datasetFrom();
    const { dataset, merge } = mergeDataset(
      "endfield:1001",
      "1001",
      "endfield",
      existing,
      payload({ records: [charRecord("100")], lastSyncTime: 1_000 }),
      "2026-01-02T00:00:00.000Z",
    );
    expect(merge.retainedExistingRecords).toBe(1);
    expect(merge.changed).toBe(false);
    expect(dataset.revision).toBe(1);
    expect(dataset.records.map((record) => record.seqId)).toEqual(["100", "90"]);
  });

  it("reports a conflict and keeps the existing value by default", () => {
    const existing = datasetFrom();
    const { dataset, merge } = mergeDataset(
      "endfield:1001",
      "1001",
      "endfield",
      existing,
      payload({
        records: [charRecord("100", { nameText: "被修改的名字" })],
        lastSyncTime: 1_000,
      }),
      "2026-01-02T00:00:00.000Z",
    );
    expect(merge.conflictCount).toBe(1);
    expect(merge.conflicts[0]).toMatchObject({
      kind: "char",
      seqId: "100",
      resolution: "existing",
    });
    expect(merge.conflicts[0].fields).toContain("nameText");
    expect(merge.updatedRecords).toBe(0);
    expect(merge.changed).toBe(false);
    const kept = dataset.records.find((record) => record.seqId === "100");
    expect(kept?.nameText).toBe("测试角色");
  });

  it("applies the incoming value when conflictPolicy is incoming", () => {
    const existing = datasetFrom();
    const { dataset, merge } = mergeDataset(
      "endfield:1001",
      "1001",
      "endfield",
      existing,
      payload({
        conflictPolicy: "incoming",
        records: [charRecord("100", { nameText: "被修改的名字" })],
        lastSyncTime: 1_000,
      }),
      "2026-01-02T00:00:00.000Z",
    );
    expect(merge.conflictCount).toBe(1);
    expect(merge.conflicts[0]).toMatchObject({
      seqId: "100",
      resolution: "incoming",
      overwritten: true,
    });
    expect(merge.updatedRecords).toBe(1);
    expect(merge.changed).toBe(true);
    const updated = dataset.records.find((record) => record.seqId === "100");
    expect(updated?.nameText).toBe("被修改的名字");
  });

  it("fills missing fields on an existing record as a merged conflict", () => {
    const existing = datasetFrom({
      records: [charRecord("100"), charRecord("90")],
    });
    const { dataset, merge } = mergeDataset(
      "endfield:1001",
      "1001",
      "endfield",
      existing,
      payload({
        records: [charRecord("100", { charName: "补全的角色名" })],
        lastSyncTime: 1_000,
      }),
      "2026-01-02T00:00:00.000Z",
    );
    expect(merge.conflictCount).toBe(1);
    expect(merge.conflicts[0]).toMatchObject({
      seqId: "100",
      resolution: "merged",
    });
    expect(merge.conflicts[0].fields).toEqual(["charName"]);
    expect(merge.updatedRecords).toBe(1);
    const patched = dataset.records.find((record) => record.seqId === "100");
    expect(patched?.charName).toBe("补全的角色名");
    expect(patched?.nameText).toBe("测试角色");
  });

  it("replaces existing records and pools when replaceExisting is true", () => {
    const existing = datasetFrom({
      records: [charRecord("100"), charRecord("90"), charRecord("80", { gachaTs: "800" })],
      weaponRecords: [
        {
          kind: "draw",
          poolId: "weapon-1",
          poolName: "武器寻访",
          nameText: "测试武器",
          gachaTs: "100",
          seqId: "1",
        },
      ],
    });
    const { dataset, merge } = mergeDataset(
      "endfield:1001",
      "1001",
      "endfield",
      existing,
      payload({
        replaceExisting: true,
        lastSyncTime: 3_000,
        records: [charRecord("100"), charRecord("300", { gachaTs: "3000" })],
        weaponRecords: [],
      }),
      "2026-01-02T00:00:00.000Z",
    );
    expect(merge.replaced).toBe(true);
    expect(dataset.revision).toBe(2);
    expect(merge.addedRecords).toBe(1);
    expect(merge.removedExistingRecords).toBe(2);
    expect(merge.removedExistingWeaponRecords).toBe(1);
    expect(dataset.records.map((record) => record.seqId)).toEqual(["300", "100"]);
    expect(dataset.weaponRecords).toEqual([]);
  });

  it("ignores weapon records for arknights datasets", () => {
    const arknightsRecord = charRecord("pool-1|1000|0", {
      pos: 0,
      rarity: 6,
      charId: "char-1",
      charName: "测试干员",
    });
    const { dataset, merge } = mergeDataset(
      "arknights:2002",
      "2002",
      "arknights",
      null,
      payload({
        records: [arknightsRecord],
        weaponPools: { "weapon-1": { poolName: "武器", poolType: "x" } },
        weaponRecords: [
          {
            kind: "draw",
            poolId: "weapon-1",
            poolName: "武器",
            nameText: "武器",
            gachaTs: "1",
            seqId: "1",
          },
        ],
      }),
      "2026-01-01T00:00:00.000Z",
    );
    expect(merge.addedRecords).toBe(1);
    expect(merge.addedWeaponRecords).toBe(0);
    expect(dataset.weaponRecords).toEqual([]);
    expect(dataset.weaponPools).toEqual({});
  });
});

describe("parseGachaPayload", () => {
  function requestWith(
    body: unknown,
    headers: Record<string, string> = {},
  ): Request {
    return new Request("https://cloud.example.com/api/v1/gacha/roles/endfield:1001", {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  }

  it("derives source from the client header and parses records", () => {
    const request = requestWith(
      { records: [charRecord("100", { rarity: 6 })] },
      { "X-EndProtocol-Client": "endprotocol" },
    );
    const parsed = parseGachaPayload(
      { records: [charRecord("100", { rarity: 6 })] },
      request,
    );
    expect(parsed.source).toBe("client");
    expect(parsed.records).toHaveLength(1);
    expect(parsed.records[0]).toMatchObject({ seqId: "100", rarity: 6 });
  });

  it("keeps character and weapon fields on kind=draw records", () => {
    const parsed = parseGachaPayload(
      {
        records: [
          charRecord("100", {
            rarity: 6,
            charId: "chr_0025_ardelia",
            charName: "莱万汀",
            isFree: false,
            isNew: true,
          }),
        ],
        weaponRecords: [
          charRecord("200", {
            rarity: 6,
            weaponId: "wpn_funnel_0009",
            weaponName: "熔火",
            weaponType: "sword",
            isNew: true,
          }),
        ],
      },
      requestWith({}),
    );
    expect(parsed.records[0]).toMatchObject({
      seqId: "100",
      kind: "draw",
      rarity: 6,
      charId: "chr_0025_ardelia",
      charName: "莱万汀",
      isNew: true,
    });
    expect(parsed.records[0].isFree).toBe(false);
    expect(parsed.weaponRecords[0]).toMatchObject({
      seqId: "200",
      rarity: 6,
      weaponId: "wpn_funnel_0009",
      weaponName: "熔火",
      weaponType: "sword",
      isNew: true,
    });
  });

  it("defaults source to web without the client header", () => {
    const body = { records: [] };
    const parsed = parseGachaPayload(body, requestWith(body));
    expect(parsed.source).toBe("web");
  });

  it("rejects duplicate seqIds and invalid gachaTs", () => {
    const body = {
      records: [
        charRecord("100"),
        charRecord("100"),
        charRecord("200", { gachaTs: "not-a-timestamp" }),
      ],
    };
    const error = expectApiError(() =>
      parseGachaPayload(body, requestWith(body)),
    );
    const details = (error.details ?? []) as ErrorDetail[];
    expect(details.some((detail) => detail.field === "records[1].seqId")).toBe(true);
    expect(details.some((detail) => detail.field === "records[2].gachaTs")).toBe(true);
  });

  it("rejects invalid replaceExisting and conflictPolicy values", () => {
    const body = { replaceExisting: "yes", conflictPolicy: "keep-local" };
    const error = expectApiError(() =>
      parseGachaPayload(body, requestWith(body)),
    );
    const details = (error.details ?? []) as ErrorDetail[];
    expect(details.some((detail) => detail.field === "replaceExisting")).toBe(true);
    expect(details.some((detail) => detail.field === "conflictPolicy")).toBe(true);
  });
});

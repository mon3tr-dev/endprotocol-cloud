import type { GachaCategory, GachaPoolKind, GachaRecord } from "../types";

/** 全部可选分类（与本地抽卡记录页保持一致） */
export const GACHA_CATEGORIES: { key: GachaCategory; labelZh: string; labelEn: string }[] = [
  { key: "all", labelZh: "全部角色", labelEn: "All" },
  { key: "special", labelZh: "限定", labelEn: "Limited" },
  { key: "joint", labelZh: "联合", labelEn: "Joint" },
  { key: "normal", labelZh: "常驻", labelEn: "Standard" },
  { key: "weapon", labelZh: "武器", labelEn: "Weapon" },
];

/** 《明日方舟》只有限定/联动/中坚三类角色寻访，没有联合与武器 */
export const ARKNIGHTS_CATEGORY_KEYS: GachaCategory[] = ["all", "special", "normal"];

/** 记录所属卡池类型：优先用 pools 元信息，缺失时按 poolId 前缀推断 */
export function poolKindOf(
  rec: GachaRecord,
  pools: Record<string, { poolType?: string }>,
): GachaPoolKind {
  const poolType = pools[rec.poolId]?.poolType;
  if (poolType) {
    if (poolType.includes("Joint")) return "joint";
    if (poolType.includes("Standard")) return "normal";
    return "special";
  }
  // 终末地：joint_* / standard*
  if (rec.poolId.startsWith("joint_")) return "joint";
  if (rec.poolId.startsWith("standard")) return "normal";
  // 明日方舟：CLASSIC_*（中坚=常驻），其余限定/联动归入限定
  if (rec.poolId.startsWith("CLASSIC")) return "normal";
  return "special";
}

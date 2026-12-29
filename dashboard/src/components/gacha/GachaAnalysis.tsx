import { useEffect, useMemo } from "react";
import GachaFunStats from "./GachaFunStats";
import GachaPityChart from "./GachaPityChart";
import GachaStatCharts from "./GachaStatCharts";
import {
  ARKNIGHTS_CATEGORY_KEYS,
  GACHA_CATEGORIES,
  poolKindOf,
} from "../../lib/gachaCategories";
import { calculateGachaSixStarIntervals } from "../../lib/gachaIntervals";
import { calculateGachaPullFunStats, calculateGachaLuckIndex } from "../../lib/gachaPulls";
import type { GachaCategory, GachaDataset, GachaRecord, Game } from "../../types";

function pctText(ratio: number): string {
  return `${Math.round(ratio * 1000) / 10}%`;
}

function StatCard({
  label,
  value,
  accent,
  rate,
  avg,
}: {
  label: string;
  value: string;
  accent?: string;
  rate?: string | null;
  avg?: string | null;
}) {
  return (
    <div className="glass-card rounded-2xl border p-5 transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.02] hover:shadow-lg">
      <p className="text-xs font-medium text-muted">{label}</p>
      <div className="mt-2 flex items-end justify-between gap-2">
        <p className={`text-2xl font-bold tabular-nums lg:text-3xl ${accent ?? "text-foreground"}`}>
          {value}
        </p>
        {(rate ?? avg) && (
          <div className="shrink-0 text-right text-[11px] leading-relaxed tabular-nums text-muted">
            {rate != null && <p>RATE {rate}</p>}
            {avg != null && <p>AVG {avg}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 抽卡分析区：分类切换 + 统计卡片 + 趣味统计（运气指数）+ 三张分析图 + 寻访保底统计。
 * 逻辑与本地 `src/pages/gacha-records.tsx` / `gacha-*.tsx` 逐项一致（1:1 复刻）。
 */
export default function GachaAnalysis({
  roleKey,
  game,
  dataset,
  category,
  onCategoryChange,
}: {
  roleKey: string;
  game: Game;
  dataset: GachaDataset;
  category: GachaCategory;
  onCategoryChange: (category: GachaCategory) => void;
}) {
  const isArknights = game === "arknights";

  const categories = useMemo(
    () =>
      isArknights
        ? GACHA_CATEGORIES.filter((c) => ARKNIGHTS_CATEGORY_KEYS.includes(c.key))
        : GACHA_CATEGORIES,
    [isArknights],
  );

  // 切到明日方舟时若当前停在联合/武器分类，回到「全部」
  useEffect(() => {
    if (isArknights && !ARKNIGHTS_CATEGORY_KEYS.includes(category)) {
      onCategoryChange("all");
    }
  }, [isArknights, category, onCategoryChange]);

  const isWeapon = category === "weapon";
  const activeRecords = isWeapon ? dataset.weaponRecords : dataset.records;
  const activePools = isWeapon ? dataset.weaponPools : dataset.pools;

  /** 当前分类下该记录是否属于角色寻访 */
  const isCharDraw = (r: GachaRecord, pools: Record<string, { poolType?: string }>) =>
    category === "all" || poolKindOf(r, pools) === category;

  const filtered = useMemo(
    () =>
      activeRecords.filter(
        (r) => r.kind === "draw" && (isWeapon || isCharDraw(r, activePools)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeRecords, activePools, category, isWeapon],
  );

  const stats = useMemo(() => {
    const total = filtered.length;
    const six = filtered.filter((r) => r.rarity === 6).length;
    const five = filtered.filter((r) => r.rarity === 5).length;
    const four = filtered.filter((r) => r.rarity === 4).length;
    const sixIntervals = calculateGachaSixStarIntervals(filtered, activePools);
    return {
      total,
      six,
      five,
      four,
      avgSix:
        sixIntervals.length > 0
          ? sixIntervals.reduce((sum, interval) => sum + interval.count, 0) /
            sixIntervals.length
          : null,
      avgFive: five + six > 0 ? total / (five + six) : null,
      ratioSix: total > 0 ? six / total : 0,
      ratioFive: total > 0 ? five / total : 0,
      ratioFour: total > 0 ? four / total : 0,
    };
  }, [filtered, activePools]);

  /**
   * 趣味统计（单抽出红 / 十连公招 / 十连 N 红），口径与 stats 完全一致（同分类、仅 draw 记录）。
   */
  const funStats = useMemo(() => calculateGachaPullFunStats(filtered), [filtered]);

  /**
   * 运气指数：与 stats 同口径的一批记录，按当前分类的六星/五星期望求 z 分数。
   * 武器池 25 抽一个六星、10 抽一个五星；角色池 35.5 / 8.3。
   */
  const luck = useMemo(
    () =>
      calculateGachaLuckIndex(filtered, {
        sixExpectation: isWeapon ? 25 : 35.5,
        fiveExpectation: isWeapon ? 10 : 8.3,
      }),
    [filtered, isWeapon],
  );

  const hasAnyRecords =
    dataset.records.length > 0 || dataset.weaponRecords.length > 0;

  return (
    <div className="space-y-6">
      {hasAnyRecords && (
        <div className="relative flex flex-wrap items-stretch gap-1 rounded-full border border-separator/70 p-1.5 lg-control">
          {categories.map((c) => {
            const active = category === c.key;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => onCategoryChange(c.key)}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition-all duration-200 ${
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted hover:bg-default-500/10 hover:text-foreground"
                }`}
              >
                {c.labelZh}
              </button>
            );
          })}
        </div>
      )}

      {activeRecords.length === 0 ? (
        <section className="glass-card rounded-2xl border p-8">
          <p className="text-center text-sm text-muted">该分类暂无抽卡记录</p>
        </section>
      ) : (
        <>
          {/* 第一行统计卡片：数值 + RATE/AVG */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="总抽卡数" value={stats.total.toLocaleString()} />
            <StatCard
              label="六星数"
              value={stats.six.toLocaleString()}
              accent="text-rose-600 dark:text-rose-400"
              rate={pctText(stats.ratioSix)}
              avg={stats.avgSix !== null ? stats.avgSix.toFixed(1) : null}
            />
            <StatCard
              label="五星数"
              value={stats.five.toLocaleString()}
              accent="text-[#a16207] dark:text-[#ffd700]"
              rate={pctText(stats.ratioFive)}
              avg={stats.avgFive !== null ? stats.avgFive.toFixed(1) : null}
            />
            <StatCard
              label="四星数"
              value={stats.four.toLocaleString()}
              accent="text-[#6d28d9] dark:text-[#a855f7]"
              rate={pctText(stats.ratioFour)}
            />
          </div>

          {/* 趣味统计：运气指数 + 单抽出红 / 十连 N 红 / 十连公招 */}
          <GachaFunStats stats={funStats} luck={luck} isZh />

          {/* 分析图表：星级分布 / 六星间隔分布 / 六星累计 */}
          <GachaStatCharts
            records={activeRecords}
            pools={activePools}
            category={category}
            isWeapon={isWeapon}
            isZh
          />

          {/* 寻访保底统计（顺时针旋转 90° 柱状图；武器寻访与角色一致） */}
          <GachaPityChart
            roleKey={roleKey}
            game={game}
            records={activeRecords}
            pools={activePools}
            category={category}
            isZh
          />
        </>
      )}
    </div>
  );
}

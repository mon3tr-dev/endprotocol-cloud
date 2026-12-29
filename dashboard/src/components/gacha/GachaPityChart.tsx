import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts/core";
import { CustomChart } from "echarts/charts";
import {
  GraphicComponent,
  GridComponent,
  TooltipComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";
import { chartTokens } from "../EChart";
import { useThemeMode } from "../../ThemeModeContext";
import { resolveGachaAvatarMap } from "../../lib/gachaAvatars";
import { poolKindOf } from "../../lib/gachaCategories";
import { calculateGachaSixStarIntervals } from "../../lib/gachaIntervals";
import type { Game, GachaCategory, GachaPoolInfo, GachaRecord } from "../../types";

echarts.use([
  CustomChart,
  GridComponent,
  TooltipComponent,
  GraphicComponent,
  CanvasRenderer,
]);

/** 行头像标识：优先真实 id；历史数据缺失 id 时退回 `name:<显示名>`（与 resolveGachaAvatarMap 约定一致）。 */
function rowAvatarId(rec: GachaRecord): string | undefined {
  const explicit = (rec.charId ?? rec.weaponId ?? "").trim();
  if (explicit) return explicit;
  const name = (rec.charName ?? rec.nameText ?? "").trim();
  return name ? `name:${name}` : undefined;
}

interface ChartRow {
  kind: "six" | "leftover";
  /** 角色/武器 id（用于图标映射） */
  id?: string | null;
  name: string;
  count: number;
  gachaTs?: string;
  inGift: boolean;
}

interface ChartSection {
  poolId: string;
  poolName: string;
  rows: ChartRow[];
}

/** 计算水平条形图数据：
 * 卡池按 poolId 合并（先抽 A、再抽 B、最后又回 A 时合并为一个卡池区间），区间内按时间顺序排列六星与余量；
 * 卡池排序以该卡池最先出现的第一个六星时间倒序，无六星的卡池按最近一条记录时间倒序 */
function computeSections(
  records: GachaRecord[],
  pools: Record<string, GachaPoolInfo>,
  category: GachaCategory,
): ChartSection[] {
  // 过滤并合并到 poolId（组内保持从新到旧）
  const byPool = new Map<string, { poolId: string; poolName: string; rows: GachaRecord[] }>();
  for (const rec of records) {
    if (rec.kind !== "draw") continue;
    if (category !== "weapon" && category !== "all" && poolKindOf(rec, pools) !== category) continue;
    let sec = byPool.get(rec.poolId);
    if (!sec) {
      sec = {
        poolId: rec.poolId,
        poolName: rec.poolName || pools[rec.poolId]?.poolName || rec.poolId,
        rows: [],
      };
      byPool.set(rec.poolId, sec);
    }
    sec.rows.push(rec);
  }

  const intervalBySeqId = new Map(
    calculateGachaSixStarIntervals(
      [...byPool.values()].flatMap((section) => section.rows),
      pools,
    ).map((interval) => [interval.record.seqId, interval]),
  );

  const sections: ChartSection[] = [];
  for (const section of byPool.values()) {
    const out: ChartRow[] = [];
    let n = 0; // 自上个六星以来的普通抽数，用于计算未出六星余量
    const rows = section.rows; // 从新到旧
    for (let i = rows.length - 1; i >= 0; i--) {
      const rec = rows[i];
      if (rec.isFree) {
        if ((rec.rarity ?? 0) === 6) {
          out.unshift({
            kind: "six",
            id: rowAvatarId(rec),
            name: rec.weaponName ?? rec.charName ?? rec.nameText,
            count: intervalBySeqId.get(rec.seqId)!.count,
            gachaTs: rec.gachaTs,
            inGift: true,
          });
          n = 0;
        }
      } else {
        if ((rec.rarity ?? 0) === 6) {
          out.unshift({
            kind: "six",
            id: rowAvatarId(rec),
            name: rec.weaponName ?? rec.charName ?? rec.nameText,
            count: intervalBySeqId.get(rec.seqId)!.count,
            gachaTs: rec.gachaTs,
            inGift: false,
          });
          n = 0;
        } else {
          n += 1;
        }
      }
    }
    if (n > 0) {
      out.unshift({
        kind: "leftover",
        name: "",
        count: n,
        inGift: false,
        gachaTs: rows[0]?.gachaTs,
      });
    }
    if (out.length > 0) {
      sections.push({ poolId: section.poolId, poolName: section.poolName, rows: out });
    }
  }

  // 卡池排序：以最先出现的第一个六星时间倒序；无六星卡池按最近记录时间倒序
  sections.sort((a, b) => firstSixTs(b) - firstSixTs(a));
  return sections;
}

/** 卡池排序键：最先出现的第一个六星时间（ms，区间内最旧的六星）；无六星时取最近一条记录时间 */
function firstSixTs(section: ChartSection): number {
  let key = 0;
  for (const r of section.rows) {
    if (r.kind === "six") {
      key = r.gachaTs ? Number(r.gachaTs) : 0;
    }
  }
  if (key > 0) return key;
  const leftover = section.rows.find((r) => r.kind === "leftover");
  return leftover?.gachaTs ? Number(leftover.gachaTs) : 0;
}

/**
 * 图表度量（按容器宽度等比缩放）。与本地 `gacha-pity-chart.tsx` 一致：
 * 窄屏下整张图完整落在卡片内，不裁掉柱子与计数标签。
 */
const BASE_WIDTH = 480; // 设计基准宽度
const MIN_SCALE = 0.7; // 缩放下限（保证可读性）
const ROW_H = 44; // 每行高度（含卡池分组头）
const AVATAR_SIZE = 36; // 头像尺寸
const GRID_LEFT = 84; // 左侧留白：头像列 + 竖线 + 间距
const GRID_RIGHT = 64; // 右侧留白：计数标签
const BAR_GAP = 10; // 柱体上下留白
const BAR_START_GAP = 10; // 柱体与竖线的间距（竖线不动，柱体右移）
const CHART_BOTTOM_PAD = 14; // 画布底部留白（避免最后一行贴底被遮住）
const AVATAR_INNER_GAP = 12; // 头像右边距（竖线到头像的距离）
const NAME_INNER_GAP = 24; // 卡池名相对竖线的左缩进
const LABEL_FONT_FAMILY =
  "system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif";

interface ChartMetrics {
  rowH: number;
  avatar: number;
  avatarInnerGap: number;
  gridLeft: number;
  gridRight: number;
  nameInnerGap: number;
  barGap: number;
  barStartGap: number;
  bottomPad: number;
  headerFont: string;
  countFont: string;
  initialFont: string;
  giftFont: string;
}

/** 由容器宽度推出本帧要用的全部尺寸 */
function chartMetrics(containerWidth: number): ChartMetrics {
  const usable = containerWidth > 0 ? containerWidth : BASE_WIDTH;
  const scale = Math.max(MIN_SCALE, Math.min(1, usable / BASE_WIDTH));
  const px = (v: number) => Math.round(v * scale);
  return {
    rowH: px(ROW_H),
    avatar: px(AVATAR_SIZE),
    avatarInnerGap: px(AVATAR_INNER_GAP),
    gridLeft: px(GRID_LEFT),
    gridRight: px(GRID_RIGHT),
    nameInnerGap: px(NAME_INNER_GAP),
    barGap: px(BAR_GAP),
    barStartGap: px(BAR_START_GAP),
    bottomPad: px(CHART_BOTTOM_PAD),
    headerFont: `600 ${px(12)}px ${LABEL_FONT_FAMILY}`,
    countFont: `600 ${px(12)}px ${LABEL_FONT_FAMILY}`,
    initialFont: `600 ${px(14)}px ${LABEL_FONT_FAMILY}`,
    giftFont: `600 ${px(10)}px ${LABEL_FONT_FAMILY}`,
  };
}

const _measureCtx =
  typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
function measureTextWidth(text: string, font: string): number {
  if (!_measureCtx) return text.length * 8;
  _measureCtx.font = font;
  return _measureCtx.measureText(text).width;
}

export default function GachaPityChart({
  roleKey,
  game,
  records,
  pools,
  category,
  isZh = true,
}: {
  roleKey: string;
  game: Game;
  records: GachaRecord[];
  pools: Record<string, GachaPoolInfo>;
  category: GachaCategory;
  isZh?: boolean;
}) {
  const { isDark } = useThemeMode();
  const tokens = useMemo(() => chartTokens(isDark), [isDark]);

  // 当前分类下的卡池列表（按记录出现顺序，从新到旧）
  const poolOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: { poolId: string; poolName: string }[] = [];
    for (const r of records) {
      if (r.kind !== "draw") continue;
      if (category !== "weapon" && category !== "all" && poolKindOf(r, pools) !== category) continue;
      if (seen.has(r.poolId)) continue;
      seen.add(r.poolId);
      out.push({
        poolId: r.poolId,
        poolName: r.poolName || pools[r.poolId]?.poolName || r.poolId,
      });
    }
    return out;
  }, [records, pools, category]);

  const [poolFilter, setPoolFilter] = useState<string | null>(null);

  // 切换分类时重置卡池筛选
  useEffect(() => {
    setPoolFilter(null);
  }, [category]);

  const filteredRecords = useMemo(
    () => (poolFilter ? records.filter((r) => r.poolId === poolFilter) : records),
    [records, poolFilter],
  );
  const sections = useMemo(
    () => computeSections(filteredRecords, pools, category),
    [filteredRecords, pools, category],
  );

  // 需要的六星角色/武器 id
  const neededIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of sections) {
      for (const r of s.rows) {
        if (r.kind === "six" && r.id) set.add(r.id);
      }
    }
    return [...set];
  }, [sections]);

  // 图标映射：浏览器端解析（明日方舟直拼 CDN，终末地查 wiki 目录并缓存）
  const [avatarMap, setAvatarMap] = useState<Record<string, string>>({});
  const recordsRef = useRef(records);
  recordsRef.current = records;
  const neededKey = neededIds.join(",");

  useEffect(() => {
    if (!roleKey || !neededKey) return;
    let cancelled = false;
    resolveGachaAvatarMap(roleKey, game, recordsRef.current)
      .then((map) => {
        if (cancelled || Object.keys(map).length === 0) return;
        setAvatarMap((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const [id, url] of Object.entries(map)) {
            if (url && next[id] !== url) {
              next[id] = url;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      })
      .catch(() => {
        // 解析失败回退首字占位，不影响图表。
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleKey, game, neededKey]);

  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<ReturnType<typeof echarts.init> | null>(null);

  // 行元数据（含卡池分组头行）
  const meta = useMemo(() => {
    const out: { kind: "header" | "six" | "leftover"; section: ChartSection; row?: ChartRow }[] = [];
    for (const section of sections) {
      out.push({ kind: "header", section });
      for (const row of section.rows) out.push({ kind: row.kind, section, row });
    }
    return out;
  }, [sections]);

  const hasRows = meta.length > 0;

  /** 容器实测宽度：图表所有横向尺寸都由它推出 */
  const [containerW, setContainerW] = useState(0);

  // 初始化图表实例 + 自适应（数据行存在时才挂载容器，行数变化时重建）
  useEffect(() => {
    const el = chartRef.current;
    if (!hasRows || !el) return;
    const chart = echarts.init(el);
    chartInstance.current = chart;
    // 在 ResizeObserver 回调里同步 chart.resize() 等于在浏览器的交付周期中写 DOM，
    // 会触发 "ResizeObserver loop completed with undelivered notifications"；
    // 因此把 resize 合并到下一帧，并跳过尺寸没变的通知。
    let frame = 0;
    let lastW = 0;
    let lastH = 0;
    const applyResize = () => {
      frame = 0;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      chart.resize();
      // 宽度变化要重排（横向留白按比例缩放），高度变化只需 resize
      setContainerW(w);
    };
    // 首次同步测一次，别等 RO 的第一次回调
    const initialW = el.clientWidth;
    if (initialW > 0) {
      lastW = initialW;
      lastH = el.clientHeight;
      setContainerW(initialW);
    }
    const ro = new ResizeObserver(() => {
      if (frame) return;
      frame = window.requestAnimationFrame(applyResize);
    });
    ro.observe(el);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      ro.disconnect();
      chart.dispose();
      chartInstance.current = null;
    };
  }, [hasRows]);

  /** 当前宽度对应的全部尺寸 */
  const metrics = useMemo(() => chartMetrics(containerW), [containerW]);

  const sixCount = useMemo(
    () => sections.reduce((acc, s) => acc + s.rows.filter((r) => r.kind === "six").length, 0),
    [sections],
  );

  // 渲染 ECharts 配置
  useEffect(() => {
    const chart = chartInstance.current;
    if (!chart || meta.length === 0) return;

    const primary = tokens.info;
    const muted = tokens.text;
    const separator = tokens.split;
    const defaultColor = isDark ? "#64748b" : "#94a3b8";
    const danger = tokens.danger;
    const headerColor = isDark ? "#cbd5e1" : tokens.text;

    const categories = meta.map((_, i) => `r${i}`);
    const maxCount = Math.max(10, ...meta.filter((m) => m.kind !== "header").map((m) => m.row!.count));

    const option: EChartsOption = {
      animationDuration: 500,
      animationEasing: "cubicOut",
      grid: {
        left: metrics.gridLeft,
        right: metrics.gridRight,
        top: 0,
        bottom: metrics.bottomPad,
        containLabel: false,
      },
      xAxis: {
        type: "value",
        min: 0,
        max: maxCount,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
        splitLine: { show: false },
      },
      yAxis: {
        type: "category",
        data: categories,
        inverse: true,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
      },
      tooltip: {
        trigger: "item",
        backgroundColor: tokens.tooltipBg,
        borderColor: tokens.tooltipBorder,
        borderWidth: 1,
        extraCssText: "border-radius:12px;",
        padding: [8, 12],
        textStyle: { color: tokens.tooltipText, fontSize: 12 },
        formatter: (params: any) => {
          const m = meta[params.dataIndex];
          if (!m) return "";
          if (m.kind === "header") {
            return `<div style="font-weight:600">${escapeHtml(m.section.poolName)}</div>`;
          }
          const row = m.row!;
          const lines: string[] = [];
          if (row.kind === "six") {
            lines.push(`<div style="font-weight:600;font-size:13px">${escapeHtml(row.name ?? "?")}</div>`);
            lines.push(escapeHtml(m.section.poolName));
            lines.push(isZh ? `距上个六星/该池首抽 ${row.count} 抽` : `${row.count} pulls since last 6★ / pool start`);
            if (row.inGift) lines.push(isZh ? "赠送抽出的六星" : "6★ from free pulls");
            if (row.gachaTs) lines.push(formatTime(row.gachaTs, isZh));
          } else {
            lines.push(`<div style="font-weight:600">${isZh ? "未出六星" : "No 6★"}: ${row.count}</div>`);
            lines.push(escapeHtml(m.section.poolName));
            lines.push(isZh ? "该卡池未出六星的抽数" : "Pulls without a 6★ in this pool");
          }
          return lines.map((l) => `<div>${l}</div>`).join("");
        },
      },
      graphic: {
        elements: [
          {
            type: "line",
            shape: {
              x1: metrics.gridLeft,
              y1: 0,
              x2: metrics.gridLeft,
              y2: meta.length * metrics.rowH,
            },
            style: { stroke: muted, lineWidth: 1.5, opacity: 0.6 },
          },
        ],
      },
      series: [
        {
          type: "custom",
          name: "pity",
          clip: false,
          data: meta.map((m) => ({
            value: m.kind === "header" ? 0 : m.row!.count,
            tooltip: { show: m.kind !== "header" },
          })),
          encode: { x: 0, y: 1 },
          renderItem: (params: any, api: any) => {
            const m = meta[params.dataIndex];
            if (!m) return null;
            const bandTop = api.coord([0, params.dataIndex])[1] as number;
            const centerY = bandTop + metrics.rowH / 2;

            if (m.kind === "header") {
              const name = m.section.poolName;
              const lineY = bandTop + metrics.rowH / 2;
              const nameX = metrics.gridLeft + metrics.nameInnerGap;
              const maxTextW = api.getWidth() - metrics.gridLeft - metrics.gridRight - metrics.nameInnerGap;
              const nameW = Math.min(measureTextWidth(name, metrics.headerFont), maxTextW);
              return {
                type: "group",
                children: [
                  {
                    type: "rect",
                    shape: { x: 0, y: bandTop, width: api.getWidth(), height: metrics.rowH },
                    style: { fill: "rgba(127, 127, 140, 0.07)" },
                  },
                  {
                    type: "rect",
                    shape: { x: 0, y: lineY - 0.5, width: Math.max(nameX - 10, 0), height: 1 },
                    style: { fill: muted, opacity: 0.5 },
                  },
                  {
                    type: "rect",
                    shape: {
                      x: nameX + nameW + 10,
                      y: lineY - 0.5,
                      width: Math.max(api.getWidth() - (nameX + nameW + 10), 0),
                      height: 1,
                    },
                    style: { fill: muted, opacity: 0.5 },
                  },
                  {
                    type: "text",
                    style: {
                      text: name,
                      x: nameX,
                      y: lineY,
                      fill: headerColor,
                      font: metrics.headerFont,
                      maxWidth: maxTextW,
                      overflow: "truncate",
                      textVerticalAlign: "middle",
                      textAlign: "left",
                    },
                  },
                ],
              };
            }

            const row = m.row!;
            const x0 = api.coord([0, params.dataIndex])[0] as number;
            const x1 = api.coord([row.count, params.dataIndex])[0] as number;
            const barH = metrics.rowH - metrics.barGap * 2;
            const barY = bandTop + metrics.barGap;
            const isSix = row.kind === "six";
            const children: any[] = [];

            // 头像（仅六星行）
            if (isSix && row.id) {
              const ax = metrics.gridLeft - metrics.avatarInnerGap - metrics.avatar;
              const ay = centerY - metrics.avatar / 2;
              const avatarUrl = avatarMap[row.id];
              // 占位圆与首字始终绘制，图片加载失败时仍然可读
              children.push({
                type: "circle",
                shape: { cx: ax + metrics.avatar / 2, cy: centerY, r: metrics.avatar / 2 },
                style: { fill: "rgba(127, 127, 140, 0.15)", stroke: separator, lineWidth: 1 },
              });
              const initial = (row.name ?? "?").slice(0, 1);
              children.push({
                type: "text",
                style: {
                  text: initial,
                  x: ax + metrics.avatar / 2,
                  y: centerY,
                  fill: muted,
                  font: metrics.initialFont,
                  textVerticalAlign: "middle",
                  textAlign: "center",
                },
              });
              if (avatarUrl) {
                children.push({
                  type: "group",
                  clipPath: {
                    type: "circle",
                    shape: {
                      cx: ax + metrics.avatar / 2,
                      cy: centerY,
                      r: metrics.avatar / 2,
                    },
                  },
                  children: [
                    {
                      type: "image",
                      style: {
                        image: avatarUrl,
                        x: ax,
                        y: ay,
                        width: metrics.avatar,
                        height: metrics.avatar,
                      },
                    },
                  ],
                });
              }
            }

            // 柱体
            children.push({
              type: "rect",
              shape: {
                x: x0 + metrics.barStartGap,
                y: barY,
                width: Math.max(x1 - x0 - metrics.barStartGap, 2),
                height: barH,
                r: [0, 10, 10, 0],
              },
              style: {
                fill: isSix
                  ? new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                      { offset: 0, color: hexWithAlpha(primary, 0.75) },
                      { offset: 1, color: hexWithAlpha(primary, 0.25) },
                    ])
                  : new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                      { offset: 0, color: hexWithAlpha(defaultColor, 0.55) },
                      { offset: 1, color: hexWithAlpha(defaultColor, 0.18) },
                    ]),
                stroke: isSix ? hexWithAlpha(primary, 0.9) : hexWithAlpha(defaultColor, 0.5),
                lineWidth: 1,
              },
            });

            // 计数标签
            children.push({
              type: "text",
              style: {
                text: `${row.count}`,
                x: x1 + 8,
                y: centerY,
                fill: isSix ? primary : muted,
                font: metrics.countFont,
                textVerticalAlign: "middle",
                textAlign: "left",
              },
            });

            // 赠送十连六星标记
            if (isSix && row.inGift) {
              children.push({
                type: "text",
                style: {
                  text: "赠",
                  x: x0 + metrics.barStartGap - 6,
                  y: centerY,
                  fill: danger,
                  font: metrics.giftFont,
                  textVerticalAlign: "middle",
                  textAlign: "right",
                },
              });
            }

            return { type: "group", children };
          },
        },
      ],
    };

    chart.setOption(option, true);
  }, [meta, avatarMap, isDark, tokens, isZh, metrics]);

  if (sections.length === 0) {
    return (
      <section className="glass-card rounded-2xl border p-6">
        <ChartHeader
          isZh={isZh}
          sixCount={0}
          poolOptions={poolOptions}
          poolFilter={poolFilter}
          onPoolChange={setPoolFilter}
        />
        <p className="py-8 text-center text-sm text-muted">
          {poolFilter
            ? isZh
              ? "该卡池暂无六星记录"
              : "No 6★ records in this pool"
            : isZh
              ? "该分类暂无六星记录"
              : "No 6★ records in this category"}
        </p>
      </section>
    );
  }

  return (
    <section className="glass-card rounded-2xl border p-4 sm:p-6">
      <ChartHeader
        isZh={isZh}
        sixCount={sixCount}
        poolOptions={poolOptions}
        poolFilter={poolFilter}
        onPoolChange={setPoolFilter}
      />
      <div className="overflow-x-auto pb-3">
        <div
          ref={chartRef}
          className="w-full"
          style={{ height: `${meta.length * metrics.rowH + metrics.bottomPad}px` }}
        />
      </div>
    </section>
  );
}

function ChartHeader({
  isZh,
  sixCount,
  poolOptions,
  poolFilter,
  onPoolChange,
}: {
  isZh: boolean;
  sixCount: number;
  poolOptions: { poolId: string; poolName: string }[];
  poolFilter: string | null;
  onPoolChange: (poolId: string | null) => void;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold text-muted">
        {isZh ? "寻访统计" : "Gacha Stats"}
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label={isZh ? "选择卡池" : "Select pool"}
          value={poolFilter ?? ""}
          onChange={(event) => onPoolChange(event.target.value || null)}
          className="h-9 max-w-64 rounded-lg border border-separator/70 bg-default-500/[0.04] px-2.5 text-xs text-foreground outline-none focus:border-primary/50"
        >
          <option value="">{isZh ? "全部卡池" : "All Pools"}</option>
          {poolOptions.map((p) => (
            <option key={p.poolId} value={p.poolId}>
              {p.poolName}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-3 text-[11px] tabular-nums text-muted">
          <span className="flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm bg-primary/70" />
            {isZh ? "六星" : "6★"}
          </span>
          <span className="flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm bg-default-400/60" />
            {isZh ? "未出六星" : "No 6★"}
          </span>
          <span>{isZh ? `共 ${sixCount} 个六星` : `${sixCount} total 6★`}</span>
        </div>
      </div>
    </div>
  );
}

function hexWithAlpha(hex: string, alpha: number): string {
  const h = hex.trim().replace(/^#/, "");
  if (h.length === 3) {
    const r = h[0] + h[0];
    const g = h[1] + h[1];
    const b = h[2] + h[2];
    return `rgba(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)}, ${alpha})`;
  }
  if (h.length === 6) {
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTime(ts: string, isZh: boolean): string {
  return new Date(Number(ts)).toLocaleString(isZh ? "zh-CN" : "en-US");
}

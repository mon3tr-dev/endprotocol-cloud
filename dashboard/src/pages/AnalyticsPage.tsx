import { addToast, Button, ButtonGroup } from "@heroui/react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarRange,
  CheckCheck,
  CircleX,
  Clock3,
  Download,
  Flame,
  Gauge,
  History,
  Lightbulb,
  RefreshCw,
  ShieldAlert,
  Target,
  Timer,
  TrendingUp,
  UsersRound,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, fetchAllCheckins, fetchAllRoles } from "../api";
import EChart, { baseTooltip, chartTokens } from "../components/EChart";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  MiniBar,
  PageHeader,
  SectionCard,
  StatCard,
} from "../components/ui";
import {
  addDaysKey,
  formatDuration,
  formatPercent,
  formatShortDateTime,
  gameLabels,
  shanghaiDateKey,
  weekdayLabel,
} from "../format";
import { useThemeMode } from "../ThemeModeContext";
import type { EChartsOption } from "echarts";
import type {
  DataResponse,
  OverviewResponse,
  RoleStats,
  RoleView,
  RunSummary,
} from "../types";

const EMPTY_STATS: RoleStats = {
  total: 0,
  cloudSignEnabled: 0,
  success: 0,
  alreadySigned: 0,
  failed: 0,
  neverChecked: 0,
  pendingToday: 0,
};

interface DailyPoint {
  date: string;
  success: number;
  already: number;
  failed: number;
  total: number;
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function HeatmapCell({ point, isToday }: { point: DailyPoint | null; isToday: boolean }) {
  if (!point) {
    return <div className="h-11 rounded-lg border border-dashed hairline sm:h-12" />;
  }
  const hasRun = point.total > 0;
  const rate = hasRun ? (point.success + point.already) / point.total : 0;
  const level = !hasRun ? 0 : rate >= 0.999 ? 4 : rate >= 0.8 ? 3 : rate >= 0.5 ? 2 : 1;
  const styles = [
    "border border-transparent bg-default-500/[0.07] text-default-400",
    "border border-rose-500/25 bg-rose-500/20 text-rose-700 dark:text-rose-200",
    "border border-amber-500/25 bg-amber-500/25 text-amber-800 dark:text-amber-100",
    "border border-emerald-500/25 bg-emerald-500/30 text-emerald-800 dark:text-emerald-100",
    "border border-emerald-500/60 bg-emerald-500/70 text-white",
  ];
  const tip = hasRun
    ? `${point.date}：执行 ${point.total} 次，成功 ${point.success + point.already}，失败 ${point.failed}，成功率 ${formatPercent(rate)}`
    : `${point.date}：无签到任务`;
  return (
    <div
      title={tip}
      className={`flex h-11 flex-col justify-between rounded-lg p-1.5 transition hover:scale-[1.04] sm:h-12 ${styles[level]} ${
        isToday ? "ring-2 ring-primary/60 ring-offset-1 ring-offset-transparent" : ""
      }`}
    >
      <span className="num text-[10px] font-semibold leading-none opacity-80">{point.date.slice(8)}</span>
      <span className="num text-right text-[10px] font-semibold leading-none">
        {hasRun ? point.total : "·"}
      </span>
    </div>
  );
}

export function AnalyticsPage() {
  const navigate = useNavigate();
  const { isDark } = useThemeMode();

  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [dataInfo, setDataInfo] = useState<DataResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [range, setRange] = useState<14 | 30 | 60>(30);

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const [runList, roleList, ov, data] = await Promise.all([
        fetchAllCheckins(500),
        fetchAllRoles(1000),
        api.getOverview(),
        api.getData().catch(() => null),
      ]);
      setRuns(runList);
      setRoles(roleList);
      setOverview(ov);
      setDataInfo(data);
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const stats = overview?.roles ?? EMPTY_STATS;
  const todayKey = overview?.today.date ?? shanghaiDateKey();

  const sortedAsc = useMemo(
    () => [...runs].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)),
    [runs],
  );
  const sortedDesc = useMemo(() => [...sortedAsc].reverse(), [sortedAsc]);

  const dailyMap = useMemo(() => {
    const map = new Map<string, DailyPoint>();
    for (const run of runs) {
      const current = map.get(run.runDate) ?? {
        date: run.runDate,
        success: 0,
        already: 0,
        failed: 0,
        total: 0,
      };
      current.success += run.succeeded;
      current.already += run.alreadySigned;
      current.failed += run.failed;
      current.total += run.succeeded + run.alreadySigned + run.failed;
      map.set(run.runDate, current);
    }
    return map;
  }, [runs]);

  const dailyRange = useMemo(() => {
    const days: DailyPoint[] = [];
    for (let i = range - 1; i >= 0; i -= 1) {
      const date = addDaysKey(todayKey, -i);
      days.push(dailyMap.get(date) ?? { date, success: 0, already: 0, failed: 0, total: 0 });
    }
    return days;
  }, [dailyMap, range, todayKey]);

  const summary = useMemo(() => {
    const totals = runs.reduce(
      (acc, run) => {
        acc.succeeded += run.succeeded;
        acc.already += run.alreadySigned;
        acc.failed += run.failed;
        acc.total += run.succeeded + run.alreadySigned + run.failed;
        if (run.status === "failed") acc.failedRuns += 1;
        if (run.status === "completed") acc.completedRuns += 1;
        if (run.status === "skipped") acc.skippedRuns += 1;
        if (run.status === "running") acc.runningRuns += 1;
        return acc;
      },
      {
        succeeded: 0,
        already: 0,
        failed: 0,
        total: 0,
        failedRuns: 0,
        completedRuns: 0,
        skippedRuns: 0,
        runningRuns: 0,
      },
    );
    const durations = runs.map((run) => run.durationMs).filter((value): value is number => value !== null);
    const avgDuration = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : null;
    const maxDuration = durations.length > 0 ? Math.max(...durations) : null;
    const successRate = totals.total > 0 ? (totals.succeeded + totals.already) / totals.total : 0;
    return { ...totals, avgDuration, maxDuration, successRate };
  }, [runs]);

  const durationSeries = useMemo(() => {
    return sortedAsc
      .filter((run) => run.durationMs !== null)
      .slice(-12)
      .map((run) => ({
        run,
        label: formatShortDateTime(run.startedAt),
        value: run.durationMs as number,
      }));
  }, [sortedAsc]);

  const accountRows = useMemo(() => {
    const map = new Map<string, { id: string; name: string; endfield: number; arknights: number; total: number }>();
    const names = new Map((dataInfo?.accounts ?? []).map((account) => [account.userId, account.nickname]));
    for (const role of roles) {
      const current =
        map.get(role.accountUserId) ??
        { id: role.accountUserId, name: names.get(role.accountUserId) || role.accountUserId, endfield: 0, arknights: 0, total: 0 };
      current[role.game] += 1;
      current.total += 1;
      map.set(role.accountUserId, current);
    }
    return [...map.values()].sort((a, b) => b.total - a.total).slice(0, 8);
  }, [roles, dataInfo]);

  const failureReasons = useMemo(() => {
    const map = new Map<string, number>();
    for (const role of roles) {
      const message = role.lastError?.trim();
      if (!message) continue;
      map.set(message, (map.get(message) ?? 0) + 1);
    }
    const list = [...map.entries()]
      .map(([message, count]) => ({ message, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    const max = list[0]?.count ?? 1;
    return { list, max };
  }, [roles]);

  const heatWeeks = useMemo(() => {
    const start = addDaysKey(todayKey, -34);
    const weeks: Array<{ key: string; cells: Array<{ date: string; point: DailyPoint | null }> }> = [];
    for (let w = 0; w < 5; w += 1) {
      const cells = [];
      for (let d = 0; d < 7; d += 1) {
        const date = addDaysKey(start, w * 7 + d);
        cells.push({ date, point: dailyMap.get(date) ?? { date, success: 0, already: 0, failed: 0, total: 0 } });
      }
      weeks.push({ key: addDaysKey(start, w * 7), cells });
    }
    const headers = weeks[0]?.cells.map((cell) => weekdayLabel(cell.date)) ?? [];
    return { weeks, headers, start };
  }, [dailyMap, todayKey]);

  const trendOption = useMemo<EChartsOption>(() => {
    const t = chartTokens(isDark);
    return {
      color: [t.success, t.info, t.danger, t.warning],
      tooltip: {
        ...baseTooltip(isDark),
        trigger: "axis",
        axisPointer: {
          type: "shadow",
          shadowStyle: { color: isDark ? "rgba(255,255,255,0.04)" : "rgba(20,24,60,0.04)" },
        },
      },
      legend: {
        top: 0,
        right: 0,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        itemGap: 14,
        textStyle: { color: t.text, fontSize: 11 },
      },
      grid: { left: 6, right: 8, top: 38, bottom: 2, containLabel: true },
      xAxis: {
        type: "category",
        data: dailyRange.map((day) => day.date.slice(5)),
        axisLine: { lineStyle: { color: t.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: t.text, fontSize: 11, interval: range > 30 ? 4 : range > 14 ? 1 : 0 },
      },
      yAxis: [
        {
          type: "value",
          minInterval: 1,
          splitLine: { lineStyle: { color: t.split, type: "dashed" } },
          axisLabel: { color: t.text, fontSize: 11 },
        },
        {
          type: "value",
          min: 0,
          max: 100,
          splitLine: { show: false },
          axisLabel: { color: t.text, fontSize: 11, formatter: "{value}%" },
        },
      ],
      series: [
        {
          name: "成功",
          type: "bar",
          stack: "result",
          barMaxWidth: range > 30 ? 10 : 16,
          itemStyle: { borderRadius: [0, 0, 3, 3] },
          emphasis: { focus: "series" },
          data: dailyRange.map((day) => day.success),
        },
        {
          name: "已签到",
          type: "bar",
          stack: "result",
          barMaxWidth: range > 30 ? 10 : 16,
          itemStyle: { borderRadius: [3, 3, 0, 0] },
          emphasis: { focus: "series" },
          data: dailyRange.map((day) => day.already),
        },
        {
          name: "失败",
          type: "bar",
          stack: "result",
          barMaxWidth: range > 30 ? 10 : 16,
          itemStyle: { borderRadius: [3, 3, 0, 0] },
          emphasis: { focus: "series" },
          data: dailyRange.map((day) => day.failed),
        },
        {
          name: "成功率",
          type: "line",
          yAxisIndex: 1,
          smooth: true,
          connectNulls: true,
          symbol: "circle",
          symbolSize: 5,
          lineStyle: { width: 2.5 },
          itemStyle: { borderWidth: 2, borderColor: isDark ? "#12151f" : "#ffffff" },
          data: dailyRange.map((day) =>
            day.total > 0 ? Number((((day.success + day.already) / day.total) * 100).toFixed(1)) : null,
          ),
          tooltip: { valueFormatter: (value) => `${value}%` },
        },
      ],
    };
  }, [dailyRange, isDark, range]);

  const taskDonutOption = useMemo<EChartsOption>(() => {
    const t = chartTokens(isDark);
    const data = [
      { name: "已完成", value: summary.completedRuns, itemStyle: { color: t.success } },
      { name: "运行失败", value: summary.failedRuns, itemStyle: { color: t.danger } },
      { name: "已跳过", value: summary.skippedRuns, itemStyle: { color: t.warning } },
      { name: "运行中", value: summary.runningRuns, itemStyle: { color: t.info } },
    ].filter((item) => item.value > 0);
    return {
      tooltip: { ...baseTooltip(isDark), trigger: "item", formatter: "{b}：{c} 次（{d}%）" },
      legend: {
        bottom: 0,
        icon: "circle",
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 14,
        textStyle: { color: t.text, fontSize: 11 },
      },
      title: {
        text: String(runs.length),
        subtext: "任务总数",
        left: "center",
        top: "31%",
        textStyle: { color: t.strongText, fontSize: 28, fontWeight: 700 },
        subtextStyle: { color: t.text, fontSize: 11 },
        itemGap: 2,
      },
      series: [
        {
          type: "pie",
          radius: ["62%", "82%"],
          center: ["50%", "43%"],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: t.pieBorder, borderWidth: 3, borderRadius: 6 },
          label: { show: false },
          emphasis: { scale: true, scaleSize: 4, label: { show: false } },
          data,
        },
      ],
    };
  }, [summary, runs.length, isDark]);

  const durationOption = useMemo<EChartsOption>(() => {
    const t = chartTokens(isDark);
    return {
      tooltip: {
        ...baseTooltip(isDark),
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: isDark ? "rgba(255,255,255,0.04)" : "rgba(20,24,60,0.04)" } },
        formatter: (params: unknown) => {
          const list = params as Array<{ dataIndex: number }>;
          const item = durationSeries[list[0]?.dataIndex ?? 0];
          if (!item) return "";
          return `<div style="font-weight:600;margin-bottom:4px">${item.label}</div>
            <div>耗时：${formatDuration(item.value)}</div>
            <div>结果：成功 ${item.run.succeeded} · 已签 ${item.run.alreadySigned} · 失败 ${item.run.failed}</div>`;
        },
      },
      grid: { left: 6, right: 14, top: 34, bottom: 2, containLabel: true },
      xAxis: {
        type: "category",
        data: durationSeries.map((item) => item.label.slice(0, 5)),
        axisLine: { lineStyle: { color: t.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: t.text, fontSize: 10, interval: 0, rotate: 30 },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: t.text, fontSize: 11, formatter: (value: number) => `${value} ms` },
        splitLine: { lineStyle: { color: t.split, type: "dashed" } },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 22,
          itemStyle: { borderRadius: [5, 5, 0, 0] },
          data: durationSeries.map((item) => ({
            value: item.value,
            itemStyle: {
              color:
                item.run.status === "failed"
                  ? t.danger
                  : item.run.status === "completed"
                    ? t.info
                    : item.run.status === "skipped"
                      ? t.warning
                      : t.colors[5],
            },
          })),
          markLine:
            summary.avgDuration !== null
              ? {
                  silent: true,
                  symbol: "none",
                  lineStyle: { type: "dashed", color: t.warning, width: 1.5 },
                  label: {
                    formatter: `平均 ${formatDuration(summary.avgDuration)}`,
                    color: t.text,
                    fontSize: 10,
                    position: "insideEndTop",
                  },
                  data: [{ yAxis: summary.avgDuration }],
                }
              : undefined,
        },
      ],
    };
  }, [durationSeries, summary.avgDuration, isDark]);

  const gameOption = useMemo<EChartsOption>(() => {
    const t = chartTokens(isDark);
    const byGame = overview?.roles.byGame ?? {
      endfield: EMPTY_STATS,
      arknights: EMPTY_STATS,
    };
    const games: Array<"endfield" | "arknights"> = ["endfield", "arknights"];
    return {
      color: [t.success, t.info, t.danger, t.muted],
      tooltip: {
        ...baseTooltip(isDark),
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: isDark ? "rgba(255,255,255,0.04)" : "rgba(20,24,60,0.04)" } },
      },
      legend: {
        top: 0,
        right: 0,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        itemGap: 14,
        textStyle: { color: t.text, fontSize: 11 },
      },
      grid: { left: 6, right: 14, top: 38, bottom: 2, containLabel: true },
      xAxis: {
        type: "category",
        data: games.map((game) => gameLabels[game]),
        axisLine: { lineStyle: { color: t.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: t.text, fontSize: 12 },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        splitLine: { lineStyle: { color: t.split, type: "dashed" } },
        axisLabel: { color: t.text, fontSize: 11 },
      },
      series: [
        { name: "成功", type: "bar", stack: "role", barMaxWidth: 48, itemStyle: { borderRadius: [0, 0, 4, 4] }, data: games.map((game) => byGame[game].success) },
        { name: "已签到", type: "bar", stack: "role", barMaxWidth: 48, data: games.map((game) => byGame[game].alreadySigned) },
        { name: "失败", type: "bar", stack: "role", barMaxWidth: 48, data: games.map((game) => byGame[game].failed) },
        { name: "未签到", type: "bar", stack: "role", barMaxWidth: 48, itemStyle: { borderRadius: [4, 4, 0, 0] }, data: games.map((game) => byGame[game].neverChecked) },
      ],
    };
  }, [overview, isDark]);

  const accountOption = useMemo<EChartsOption>(() => {
    const t = chartTokens(isDark);
    const sky = isDark ? "#38bdf8" : "#0284c7";
    const accounts = [...accountRows].reverse();
    return {
      color: [t.info, sky],
      tooltip: {
        ...baseTooltip(isDark),
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: isDark ? "rgba(255,255,255,0.04)" : "rgba(20,24,60,0.04)" } },
      },
      legend: {
        top: 0,
        right: 0,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        itemGap: 14,
        textStyle: { color: t.text, fontSize: 11 },
      },
      grid: { left: 6, right: 18, top: 36, bottom: 2, containLabel: true },
      xAxis: {
        type: "value",
        minInterval: 1,
        splitLine: { lineStyle: { color: t.split, type: "dashed" } },
        axisLabel: { color: t.text, fontSize: 11 },
      },
      yAxis: {
        type: "category",
        data: accounts.map((account) => account.name),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: t.text, fontSize: 11, width: 110, overflow: "truncate" },
      },
      series: [
        {
          name: gameLabels.endfield,
          type: "bar",
          stack: "account",
          barMaxWidth: 18,
          itemStyle: { borderRadius: [4, 0, 0, 4] },
          data: accounts.map((account) => account.endfield),
        },
        {
          name: gameLabels.arknights,
          type: "bar",
          stack: "account",
          barMaxWidth: 18,
          itemStyle: { borderRadius: [0, 4, 4, 0] },
          data: accounts.map((account) => account.arknights),
        },
      ],
    };
  }, [accountRows, isDark]);

  const insights = useMemo(() => {
    const list: Array<{ tone: "success" | "warning" | "danger" | "info"; title: string; text: string }> = [];
    if (runs.length > 0) {
      list.push({
        tone: summary.successRate >= 0.9 ? "success" : summary.successRate >= 0.7 ? "warning" : "danger",
        title: "整体签到质量",
        text: `共 ${runs.length} 次任务、${summary.total} 次角色签到，成功类 ${summary.succeeded + summary.already} 次，失败 ${summary.failed} 次，成功率 ${formatPercent(summary.successRate, 1)}。`,
      });
      list.push({
        tone: "info",
        title: "任务耗时",
        text:
          summary.avgDuration !== null
            ? `已完成任务平均耗时 ${formatDuration(summary.avgDuration)}，单次最长 ${formatDuration(summary.maxDuration)}。`
            : "暂无可统计耗时的任务。",
      });
    }
    if (stats.failed > 0) {
      list.push({
        tone: "danger",
        title: "需要关注的角色",
        text: `当前有 ${stats.failed} 个角色最近一次签到失败，将在下一次 16:00 重试；可前往角色页查看错误信息。`,
      });
    } else if (stats.total > 0) {
      list.push({
        tone: "success",
        title: "角色状态健康",
        text: "当前没有最近一次签到失败的角色。",
      });
    }
    if (stats.pendingToday > 0) {
      list.push({
        tone: "warning",
        title: "今日待签到",
        text: `还有 ${stats.pendingToday} 个已启用角色今日尚未执行，下次主签到将在 ${formatShortDateTime(overview?.schedule.nextPrimaryAt)} 触发。`,
      });
    } else if (stats.cloudSignEnabled > 0) {
      list.push({
        tone: "success",
        title: "今日任务已完成",
        text: `${stats.cloudSignEnabled} 个已启用角色今日均已执行。`,
      });
    }
    if (accountRows.length > 1) {
      list.push({
        tone: "info",
        title: "账号角色分布",
        text: `共 ${accountRows.length} 个账号托管了角色，${accountRows[0].name} 拥有最多角色（${accountRows[0].total} 个）。`,
      });
    }
    return list;
  }, [runs.length, summary, stats, overview, accountRows]);

  const hasAnything = runs.length > 0 || stats.total > 0;
  const hasTrend = dailyRange.some((day) => day.total > 0);

  const exportCsv = () => {
    if (sortedDesc.length === 0) {
      addToast({ title: "暂无可导出的任务记录", color: "warning" });
      return;
    }
    const header = [
      "id",
      "runDate",
      "kind",
      "status",
      "trigger",
      "total",
      "succeeded",
      "alreadySigned",
      "failed",
      "startedAt",
      "finishedAt",
      "durationMs",
      "error",
    ];
    const lines = [
      header.join(","),
      ...sortedDesc.map((run) =>
        header.map((key) => csvCell(run[key as keyof RunSummary])).join(","),
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `endprotocol-cloud-runs-${todayKey}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    addToast({
      title: "已导出任务 CSV",
      description: `共 ${sortedDesc.length} 条任务记录`,
      color: "success",
    });
  };

  const TONE_STYLES: Record<string, { wrap: string; icon: string; Icon: typeof Lightbulb }> = {
    success: { wrap: "border-emerald-500/20 bg-emerald-500/[0.06]", icon: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400", Icon: TrendingUp },
    warning: { wrap: "border-amber-500/20 bg-amber-500/[0.06]", icon: "bg-amber-500/14 text-amber-600 dark:text-amber-400", Icon: Clock3 },
    danger: { wrap: "border-rose-500/20 bg-rose-500/[0.06]", icon: "bg-rose-500/12 text-rose-600 dark:text-rose-400", Icon: ShieldAlert },
    info: { wrap: "border-sky-500/20 bg-sky-500/[0.06]", icon: "bg-sky-500/12 text-sky-600 dark:text-sky-400", Icon: Lightbulb },
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Analytics"
        title="数据分析"
        description="签到趋势、结果分布、任务耗时与失败原因"
        updatedAt={updatedAt}
        actions={
          <>
            <Button
              size="sm"
              variant="bordered"
              className="border-default-200/80 bg-default-500/[0.04] font-medium"
              startContent={<Download size={14} />}
              isDisabled={sortedDesc.length === 0}
              onPress={exportCsv}
            >
              导出 CSV
            </Button>
            <Button
              size="sm"
              variant="bordered"
              className="border-default-200/80 bg-default-500/[0.04] font-medium"
              startContent={<RefreshCw size={14} className={loading ? "animate-spin" : ""} />}
              isDisabled={loading}
              onPress={() => void load(false)}
            >
              刷新
            </Button>
          </>
        }
      />

      {error ? (
        <ErrorState
          error={error}
          title={hasAnything ? "刷新分析数据失败" : "加载分析数据失败"}
          onRetry={() => void load(!hasAnything)}
        />
      ) : null}

      {loading && !hasAnything ? (
        <div className="glass-card rounded-2xl border p-5">
          <LoadingBlock rows={8} />
        </div>
      ) : null}

      {!loading && !error && !hasAnything ? (
        <section className="glass-card rounded-2xl border">
          <EmptyState
            icon={TrendingUp}
            title="暂无可分析的数据"
            description="上传账号数据并完成至少一次定时签到后，这里会生成趋势、分布、耗时与失败原因分析。"
            action={
              <Button size="sm" color="primary" onPress={() => navigate("/data")}>
                查看托管状态
              </Button>
            }
          />
        </section>
      ) : null}

      {hasAnything ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="任务总数"
              value={runs.length}
              icon={History}
              tone="primary"
              hint={`已完成 ${summary.completedRuns} · 跳过 ${summary.skippedRuns} · 失败 ${summary.failedRuns}`}
            />
            <StatCard
              label="整体成功率"
              value={summary.total > 0 ? formatPercent(summary.successRate, 1) : "—"}
              icon={Target}
              tone={summary.total === 0 ? "default" : summary.successRate >= 0.9 ? "success" : summary.successRate >= 0.7 ? "warning" : "danger"}
              mutedValue={summary.total === 0}
              hint="成功 + 已签到 / 全部角色执行次数"
            />
            <StatCard
              label="平均任务耗时"
              value={summary.avgDuration !== null ? formatDuration(summary.avgDuration) : "—"}
              icon={Timer}
              tone="info"
              mutedValue={summary.avgDuration === null}
              hint={summary.maxDuration !== null ? `最长 ${formatDuration(summary.maxDuration)}` : "暂无耗时数据"}
            />
            <StatCard
              label="失败角色次数"
              value={summary.failed}
              icon={CircleX}
              tone="danger"
              mutedValue={summary.failed === 0}
              hint={summary.failedRuns > 0 ? `${summary.failedRuns} 个任务运行失败` : "任务运行均正常"}
            />
            <StatCard
              label="已启用角色"
              value={stats.cloudSignEnabled}
              icon={CalendarRange}
              tone="primary"
              mutedValue={stats.cloudSignEnabled === 0}
              hint={`共 ${stats.total} 个角色 · 今日待签 ${stats.pendingToday}`}
            />
            <StatCard
              label="已签到 / 未签到"
              value={`${stats.alreadySigned} / ${stats.neverChecked}`}
              icon={CheckCheck}
              tone="info"
              hint={`最近成功 ${stats.success} · 最近失败 ${stats.failed}`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <SectionCard
              className="xl:col-span-8"
              title={`近 ${range} 日签到趋势`}
              subtitle="按 UTC+8 业务日期汇总，柱状为角色执行结果，折线为成功率"
              icon={TrendingUp}
              action={
                <ButtonGroup size="sm" variant="flat" color="primary">
                  {([14, 30, 60] as const).map((days) => (
                    <Button
                      key={days}
                      size="sm"
                      color={range === days ? "primary" : "default"}
                      variant={range === days ? "solid" : "flat"}
                      onPress={() => setRange(days)}
                    >
                      {days} 天
                    </Button>
                  ))}
                </ButtonGroup>
              }
            >
              {hasTrend ? (
                <EChart option={trendOption} height={310} />
              ) : (
                <EmptyState
                  icon={History}
                  title={`近 ${range} 日暂无签到任务`}
                  description="切换更长的时间范围，或等待下一次定时任务执行。"
                />
              )}
            </SectionCard>

            <SectionCard
              className="xl:col-span-4"
              title="任务状态分布"
              subtitle="全部历史任务的执行状态"
              icon={Gauge}
            >
              {runs.length > 0 ? (
                <EChart option={taskDonutOption} height={310} />
              ) : (
                <EmptyState icon={History} title="暂无任务" description="定时任务执行后显示状态分布。" />
              )}
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <SectionCard
              className="xl:col-span-5"
              title="签到日历热力图"
              subtitle={`近 35 天每日成功率 · 悬停查看详情 · ${heatWeeks.start} 至 ${todayKey}`}
              icon={Flame}
              action={
                <div className="hidden items-center gap-1.5 text-[10px] text-default-400 sm:flex">
                  <span>低</span>
                  <span className="h-2.5 w-2.5 rounded-sm bg-rose-500/30" />
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/40" />
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/45" />
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/80" />
                  <span>高</span>
                </div>
              }
            >
              <div className="grid grid-cols-7 gap-1.5">
                {heatWeeks.headers.map((label, index) => (
                  <div key={`${label}-${index}`} className="pb-1 text-center text-[10px] font-medium text-default-400">
                    {label}
                  </div>
                ))}
                {heatWeeks.weeks.flatMap((week) =>
                  week.cells.map((cell) => (
                    <HeatmapCell key={cell.date} point={cell.point} isToday={cell.date === todayKey} />
                  )),
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t hairline pt-3.5 text-[11px] text-default-400">
                <span>格子内数字为当日角色执行次数，颜色代表成功率</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-primary" /> 今天（{todayKey}）
                </span>
              </div>
            </SectionCard>

            <SectionCard
              className="xl:col-span-7"
              title="最近任务耗时"
              subtitle="最近 12 次带耗时记录的任务，虚线为平均耗时；颜色区分任务状态"
              icon={Timer}
              action={
                <div className="hidden items-center gap-3 text-[10px] text-default-400 sm:flex">
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> 完成</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-500" /> 失败</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" /> 跳过</span>
                </div>
              }
            >
              {durationSeries.length > 0 ? (
                <EChart option={durationOption} height={260} />
              ) : (
                <EmptyState icon={Timer} title="暂无耗时数据" description="任务完成后会记录总耗时。" />
              )}
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <SectionCard
              className="xl:col-span-6"
              title="各游戏角色状态"
              subtitle="按游戏对比最近一次签到结果与未签到角色数"
              icon={UsersRound}
            >
              {stats.total > 0 ? (
                <EChart option={gameOption} height={270} />
              ) : (
                <EmptyState icon={UsersRound} title="暂无角色数据" description="上传账号数据后显示各游戏分布。" />
              )}
            </SectionCard>

            <SectionCard
              className="xl:col-span-6"
              title="账号角色分布"
              subtitle={accountRows.length > 0 ? `角色数最多的 ${accountRows.length} 个托管账号` : "按托管账号统计角色数量"}
              icon={UsersRound}
            >
              {accountRows.length > 0 ? (
                <EChart option={accountOption} height={Math.max(200, accountRows.length * 38 + 70)} />
              ) : (
                <EmptyState icon={UsersRound} title="暂无账号角色数据" description="上传账号数据后显示账号分布。" />
              )}
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <SectionCard
              className="xl:col-span-7"
              title="失败原因排行"
              subtitle="按角色最近一次签到错误聚合，Top 6"
              icon={AlertTriangle}
              action={
                stats.failed > 0 ? (
                  <Button size="sm" variant="flat" color="danger" onPress={() => navigate("/roles?status=failed")}>
                    查看失败角色
                  </Button>
                ) : undefined
              }
            >
              {failureReasons.list.length > 0 ? (
                <div className="space-y-3">
                  {failureReasons.list.map((item, index) => (
                    <div key={item.message} className="rounded-2xl border hairline bg-default-500/[0.035] p-3.5">
                      <div className="flex items-start gap-3">
                        <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-rose-500/12 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="break-words text-xs leading-5 text-foreground">{item.message}</div>
                          <div className="mt-2 flex items-center gap-3">
                            <MiniBar value={(item.count / failureReasons.max) * 100} tone="danger" className="flex-1" />
                            <span className="num shrink-0 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                              {item.count} 个角色
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={CheckCheck}
                  title="没有失败角色"
                  description="当前所有角色最近一次签到均未记录错误。"
                />
              )}
            </SectionCard>

            <SectionCard
              className="xl:col-span-5"
              title="洞察与提示"
              subtitle="根据当前云端数据自动生成"
              icon={Lightbulb}
            >
              <div className="space-y-2.5">
                {insights.map((insight) => {
                  const style = TONE_STYLES[insight.tone];
                  const Icon = style.Icon;
                  return (
                    <div key={insight.title} className={`flex items-start gap-3 rounded-2xl border p-3.5 ${style.wrap}`}>
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.icon}`}>
                        <Icon size={15} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground">{insight.title}</div>
                        <div className="mt-1 text-[11px] leading-5 text-default-500">{insight.text}</div>
                      </div>
                    </div>
                  );
                })}
                {stats.failed > 0 ? (
                  <button
                    type="button"
                    onClick={() => navigate("/roles?status=failed")}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border hairline bg-default-500/[0.04] px-3 py-2.5 text-xs font-medium text-primary transition hover:border-primary/30 hover:bg-primary/[0.06]"
                  >
                    查看失败角色详情
                    <ArrowUpRight size={13} />
                  </button>
                ) : null}
              </div>
            </SectionCard>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-default-400">
            <span>
              数据来源：{runs.length} 条签到任务 · {roles.length} 个角色 ·{" "}
              {dataInfo ? `${dataInfo.accountCount} 个账号` : "账号摘要加载中"}
            </span>
            <span>所有统计均基于当前账户的云端数据实时计算</span>
          </div>
        </>
      ) : null}
    </div>
  );
}

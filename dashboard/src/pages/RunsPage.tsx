import {
  Button,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerHeader,
  Pagination,
  Progress,
  Select,
  SelectItem,
} from "@heroui/react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock3,
  FileJson,
  History,
  RefreshCw,
  RotateCcw,
  Timer,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import EChart, { baseTooltip, chartTokens } from "../components/EChart";
import {
  EmptyState,
  ErrorState,
  GameBadge,
  KindBadge,
  LoadingBlock,
  PageHeader,
  RoleAvatar,
  StatusChip,
} from "../components/ui";
import {
  formatDateTime,
  formatDuration,
  formatShortDateTime,
} from "../format";
import { useThemeMode } from "../ThemeModeContext";
import { getCachedRoleAvatarUrl, resolveRoleAvatar } from "../lib/sklandClient";
import type { EChartsOption } from "echarts";
import type { Paginated, RunDetailResponse, RunSummary } from "../types";

const SELECT_CLASSES = {
  trigger:
    "h-10 min-h-10 border-default-200/80 bg-default-500/[0.04] data-[hover=true]:border-primary/40",
  value: "text-sm",
  popoverContent: "glass-card border",
};

const PAGE_SIZES = [
  { key: "10", label: "10 条 / 页" },
  { key: "20", label: "20 条 / 页" },
  { key: "50", label: "50 条 / 页" },
  { key: "100", label: "100 条 / 页" },
];

function RunResultBar({ run }: { run: RunSummary }) {
  const base = run.succeeded + run.alreadySigned + run.failed;
  if (base <= 0) return <div className="h-1.5 w-24 rounded-full bg-default-500/10" />;
  return (
    <div className="flex h-1.5 w-28 overflow-hidden rounded-full bg-default-500/10">
      {run.succeeded > 0 ? <div className="h-full bg-emerald-500" style={{ width: `${(run.succeeded / base) * 100}%` }} /> : null}
      {run.alreadySigned > 0 ? <div className="h-full bg-indigo-500" style={{ width: `${(run.alreadySigned / base) * 100}%` }} /> : null}
      {run.failed > 0 ? <div className="h-full bg-rose-500" style={{ width: `${(run.failed / base) * 100}%` }} /> : null}
    </div>
  );
}

export function RunsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const openRunId = searchParams.get("open");
  const { isDark } = useThemeMode();

  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(20);
  const [data, setData] = useState<Paginated<RunSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const [detail, setDetail] = useState<RunDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<unknown>(null);
  const [detailNonce, setDetailNonce] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [resolvedRoleAvatars, setResolvedRoleAvatars] = useState<Record<string, string>>({});
  const requestedRoleAvatarsRef = useRef<Set<string>>(new Set());

  const loadList = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      try {
        const result = await api.getCheckins({
          kind: kind || undefined,
          status: status || undefined,
          limit,
          offset: page * limit,
        });
        setData(result);
        setUpdatedAt(new Date());
        setError(null);
      } catch (err) {
        setError(err);
      } finally {
        setLoading(false);
      }
    },
    [kind, status, limit, page],
  );

  useEffect(() => {
    void loadList(true);
  }, [loadList]);

  // 签到明细里的角色头像同样只使用角色自己的游戏内头像（不使用森空岛账号头像）；
  // 缺失时在浏览器端逐个解析并缓存，失败保留首字母占位。
  useEffect(() => {
    const pending = (detail?.items ?? []).filter(
      (item) =>
        !getCachedRoleAvatarUrl(item.roleKey) &&
        !resolvedRoleAvatars[item.roleKey] &&
        !requestedRoleAvatarsRef.current.has(item.roleKey),
    );
    if (pending.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (const item of pending) {
        if (cancelled) return;
        requestedRoleAvatarsRef.current.add(item.roleKey);
        const avatar = await resolveRoleAvatar(item.roleKey);
        if (avatar && !cancelled) {
          setResolvedRoleAvatars((current) =>
            current[item.roleKey] === avatar ? current : { ...current, [item.roleKey]: avatar },
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [detail, resolvedRoleAvatars]);

  const setOpenRun = useCallback(
    (runId: string | null) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (runId) next.set("open", runId);
          else next.delete("open");
          return next;
        },
        { replace: false },
      );
      setExpanded(new Set());
    },
    [setSearchParams],
  );

  useEffect(() => {
    if (!openRunId) {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }
    let cancelled = false;
    let timer: number | undefined;

    const fetchDetail = async (): Promise<RunDetailResponse | null> => {
      try {
        const result = await api.getCheckin(openRunId);
        if (!cancelled) {
          setDetail(result);
          setDetailError(null);
          setDetailLoading(false);
        }
        return result;
      } catch (err) {
        if (!cancelled) {
          setDetailError(err);
          setDetailLoading(false);
        }
        return null;
      }
    };

    const start = async () => {
      setDetailLoading(true);
      setDetail(null);
      setDetailError(null);
      const first = await fetchDetail();
      if (cancelled || !first) return;
      if (first.run.status === "running") {
        timer = window.setInterval(() => {
          void fetchDetail().then((next) => {
            if (cancelled) return;
            if (next && next.run.status !== "running") {
              if (timer) window.clearInterval(timer);
              void loadList(false);
            }
          });
        }, 2000);
      }
    };
    void start();
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [openRunId, loadList, detailNonce]);

  const hasActiveFilters = Boolean(kind || status);
  const rows = data?.data ?? [];
  const drawerOpen = Boolean(openRunId);

  const clearFilters = () => {
    setKind("");
    setStatus("");
    setPage(0);
  };

  const toggleExpanded = (key: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const rangeLabel = useMemo(() => {
    if (!data || data.meta.total === 0) return "共 0 条记录";
    const start = data.meta.offset + 1;
    const end = Math.min(data.meta.offset + data.meta.limit, data.meta.total);
    return `第 ${start}-${end} 条 / 共 ${data.meta.total} 条`;
  }, [data]);

  const totalPages = data ? Math.max(1, Math.ceil(data.meta.total / limit)) : 1;
  const currentPage = Math.min(page, totalPages - 1);

  const pageSummary = useMemo(() => {
    return rows.reduce(
      (acc, run) => {
        acc.succeeded += run.succeeded;
        acc.already += run.alreadySigned;
        acc.failed += run.failed;
        acc.failedRuns += run.status === "failed" ? 1 : 0;
        return acc;
      },
      { succeeded: 0, already: 0, failed: 0, failedRuns: 0 },
    );
  }, [rows]);

  const detailDonut = useMemo<EChartsOption>(() => {
    const t = chartTokens(isDark);
    const run = detail?.run;
    const data = run
      ? [
          { name: "成功", value: run.succeeded, itemStyle: { color: t.success } },
          { name: "已签到", value: run.alreadySigned, itemStyle: { color: t.info } },
          { name: "失败", value: run.failed, itemStyle: { color: t.danger } },
        ].filter((item) => item.value > 0)
      : [];
    return {
      tooltip: { ...baseTooltip(isDark), trigger: "item", formatter: "{b}：{c}（{d}%）" },
      legend: {
        bottom: 0,
        icon: "circle",
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 10,
        textStyle: { color: t.text, fontSize: 11 },
      },
      title: {
        text: String(run?.total ?? 0),
        subtext: "角色",
        left: "center",
        top: "30%",
        textStyle: { color: t.strongText, fontSize: 24, fontWeight: 700 },
        subtextStyle: { color: t.text, fontSize: 11 },
        itemGap: 2,
      },
      series: [
        {
          type: "pie",
          radius: ["58%", "78%"],
          center: ["50%", "42%"],
          itemStyle: { borderColor: t.pieBorder, borderWidth: 3, borderRadius: 5 },
          label: { show: false },
          emphasis: { scale: true, scaleSize: 4, label: { show: false } },
          data,
        },
      ],
    };
  }, [detail, isDark]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Check-in History"
        title="签到记录"
        description="每日定时签到与失败重试的执行历史，点击任意任务查看逐角色结果"
        updatedAt={updatedAt}
        actions={
          <>
            <span className="hidden text-xs text-default-400 sm:inline">{rangeLabel}</span>
            <Button
              size="sm"
              variant="bordered"
              className="border-default-200/80 bg-default-500/[0.04] font-medium"
              startContent={<RefreshCw size={14} className={loading ? "animate-spin" : ""} />}
              isDisabled={loading}
              onPress={() => void loadList()}
            >
              刷新
            </Button>
          </>
        }
      />

      <section className="glass-card rounded-2xl border p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            aria-label="按类型筛选"
            size="sm"
            variant="bordered"
            className="w-[140px]"
            classNames={SELECT_CLASSES}
            selectedKeys={[kind || "all"]}
            onSelectionChange={(keys) => {
              const key = Array.from(keys as Set<string>)[0] ?? "all";
              setKind(key === "all" ? "" : key);
              setPage(0);
            }}
          >
            <SelectItem key="all">全部类型</SelectItem>
            <SelectItem key="schedule">定时</SelectItem>
            <SelectItem key="retry">失败重试</SelectItem>
          </Select>

          <Select
            aria-label="按状态筛选"
            size="sm"
            variant="bordered"
            className="w-[140px]"
            classNames={SELECT_CLASSES}
            selectedKeys={[status || "all"]}
            onSelectionChange={(keys) => {
              const key = Array.from(keys as Set<string>)[0] ?? "all";
              setStatus(key === "all" ? "" : key);
              setPage(0);
            }}
          >
            <SelectItem key="all">全部状态</SelectItem>
            <SelectItem key="running">运行中</SelectItem>
            <SelectItem key="completed">已完成</SelectItem>
            <SelectItem key="failed">运行失败</SelectItem>
            <SelectItem key="skipped">已跳过</SelectItem>
          </Select>

          {hasActiveFilters ? (
            <Button
              size="sm"
              variant="light"
              color="default"
              startContent={<RotateCcw size={13} />}
              onPress={clearFilters}
            >
              清除筛选
            </Button>
          ) : null}

          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-default-500">
            <span>
              本页成功 <span className="num font-semibold text-emerald-600 dark:text-emerald-400">{pageSummary.succeeded}</span>
            </span>
            <span>
              已签到 <span className="num font-semibold text-indigo-600 dark:text-indigo-300">{pageSummary.already}</span>
            </span>
            <span>
              失败 <span className={`num font-semibold ${pageSummary.failed > 0 ? "text-rose-600 dark:text-rose-400" : ""}`}>{pageSummary.failed}</span>
            </span>
            {pageSummary.failedRuns > 0 ? (
              <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                <AlertTriangle size={12} /> {pageSummary.failedRuns} 个任务运行失败
              </span>
            ) : null}
          </div>
        </div>
      </section>

      {error ? (
        <ErrorState
          error={error}
          title={data ? "刷新签到记录失败" : "加载签到记录失败"}
          onRetry={() => void loadList()}
        />
      ) : null}

      <section className="glass-card overflow-hidden rounded-2xl border">
        {loading && !data ? (
          <div className="p-5">
            <LoadingBlock rows={7} />
          </div>
        ) : rows.length === 0 && !error ? (
          hasActiveFilters ? (
            <EmptyState
              icon={History}
              title="没有匹配的签到记录"
              description="尝试调整类型或状态筛选条件。"
              action={
                <Button size="sm" variant="flat" color="primary" onPress={clearFilters}>
                  清除筛选
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={History}
              title="暂无签到记录"
              description="每日 08:00 主签到与 16:00 失败重试执行后，这里会显示详细结果。"
              action={
                <Button size="sm" color="primary" onPress={() => navigate("/")}>
                  前往总览
                </Button>
              }
            />
          )
        ) : (
          <div className="divide-y hairline">
            {rows.map((run) => {
              const selected = openRunId === run.id;
              return (
                <div
                  key={run.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setOpenRun(run.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setOpenRun(run.id);
                    }
                  }}
                  className={`group flex cursor-pointer flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:gap-5 ${
                    selected ? "bg-primary/[0.07]" : "hover:bg-default-500/[0.04]"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <span
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        run.status === "completed"
                          ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                          : run.status === "failed"
                            ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                            : run.status === "running"
                              ? "bg-primary/12 text-primary"
                              : "bg-amber-500/14 text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {run.status === "completed" ? (
                        <Timer size={17} />
                      ) : run.status === "failed" ? (
                        <AlertTriangle size={17} />
                      ) : run.status === "running" ? (
                        <Timer size={17} className="animate-pulse" />
                      ) : (
                        <Clock3 size={17} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="num text-sm font-semibold text-foreground">
                          {formatDateTime(run.startedAt)}
                        </span>
                        <KindBadge kind={run.kind} />
                        <StatusChip status={run.status} />
                        {run.trigger ? (
                          <span className="num rounded-full bg-default-500/10 px-2 py-0.5 text-[11px] text-default-500">
                            {run.trigger}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-default-500">
                        <span>签到日期 {run.runDate}（UTC+8）</span>
                        <span className="num">耗时 {formatDuration(run.durationMs)}</span>
                        <span className="num text-default-400">{run.id}</span>
                      </div>
                      {run.error ? (
                        <div className="mt-2 line-clamp-1 text-[11px] text-rose-600 dark:text-rose-400">
                          {run.error}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 sm:justify-end">
                    <div className="min-w-[132px]">
                      <div className="num flex items-center gap-2.5 text-xs">
                        <span className="text-emerald-600 dark:text-emerald-400">成功 {run.succeeded}</span>
                        <span className="text-indigo-600 dark:text-indigo-300">已签 {run.alreadySigned}</span>
                        <span className={run.failed > 0 ? "text-rose-600 dark:text-rose-400" : "text-default-400"}>
                          失败 {run.failed}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <RunResultBar run={run} />
                        <span className="num text-[11px] text-default-400">共 {run.total}</span>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="flat"
                      color={selected ? "primary" : "default"}
                      className="shrink-0"
                      onPress={() => setOpenRun(run.id)}
                    >
                      查看详情
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {data && data.meta.total > 0 ? (
          <div className="flex flex-col gap-3 border-t hairline px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="text-xs text-default-400">{rangeLabel}</span>
              <Select
                aria-label="每页条数"
                size="sm"
                variant="bordered"
                className="w-[118px]"
                classNames={SELECT_CLASSES}
                selectedKeys={[String(limit)]}
                onSelectionChange={(keys) => {
                  const key = Number(Array.from(keys as Set<string>)[0] ?? 20);
                  setLimit(key);
                  setPage(0);
                }}
              >
                {PAGE_SIZES.map((item) => (
                  <SelectItem key={item.key}>{item.label}</SelectItem>
                ))}
              </Select>
            </div>
            <Pagination
              size="sm"
              color="primary"
              showControls
              total={totalPages}
              page={currentPage + 1}
              onChange={(next) => setPage(next - 1)}
            />
          </div>
        ) : null}
      </section>

      <Drawer
        isOpen={drawerOpen}
        onOpenChange={(open) => {
          if (!open) setOpenRun(null);
        }}
        placement="right"
        size="2xl"
        scrollBehavior="inside"
        classNames={{
          base: "bg-background/95 backdrop-blur-xl",
          header: "border-b hairline px-6 py-4",
          body: "px-6 py-5",
        }}
      >
        <DrawerContent>
          {() => (
            <>
              <DrawerHeader className="flex-col items-start gap-0.5">
                <h2 className="text-lg font-semibold tracking-tight">签到任务详情</h2>
                <p className="num text-[11px] font-normal text-default-400">
                  {detail?.run.id ?? openRunId ?? "—"}
                </p>
              </DrawerHeader>
              <DrawerBody>
                {detailLoading ? (
                  <LoadingBlock rows={7} />
                ) : detailError ? (
                  <ErrorState
                    error={detailError}
                    title="加载任务详情失败"
                    onRetry={() => setDetailNonce((value) => value + 1)}
                  />
                ) : detail ? (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusChip status={detail.run.status} size="md" />
                      <KindBadge kind={detail.run.kind} />
                      <span className="text-xs text-default-500">{detail.run.runDate}（UTC+8）</span>
                    </div>

                    {detail.run.status === "running" ? (
                      <div className="glass-soft rounded-2xl p-4">
                        <Progress
                          isIndeterminate
                          size="sm"
                          color="primary"
                          aria-label="任务执行进度"
                          classNames={{ indicator: "bg-gradient-to-r from-indigo-500 to-violet-500" }}
                        />
                        <p className="mt-2 text-xs text-default-500">
                          任务正在执行，每 2 秒自动刷新进度…
                        </p>
                      </div>
                    ) : null}

                    {detail.run.error ? (
                      <div
                        className={`flex items-start gap-2.5 rounded-2xl border p-4 text-xs leading-5 ${
                          detail.run.status === "skipped"
                            ? "border-amber-500/25 bg-amber-500/[0.07] text-amber-800 dark:text-amber-200"
                            : "border-rose-500/25 bg-rose-500/[0.07] text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                        <span className="break-words">{detail.run.error}</span>
                      </div>
                    ) : null}

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {[
                        { label: "角色总数", value: detail.run.total, className: "text-foreground" },
                        { label: "成功", value: detail.run.succeeded, className: "text-emerald-600 dark:text-emerald-400" },
                        { label: "已签到", value: detail.run.alreadySigned, className: "text-indigo-600 dark:text-indigo-300" },
                        {
                          label: "失败",
                          value: detail.run.failed,
                          className: detail.run.failed > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground",
                        },
                      ].map((tile) => (
                        <div key={tile.label} className="glass-soft rounded-2xl px-4 py-3">
                          <div className="text-[11px] text-default-400">{tile.label}</div>
                          <div className={`num mt-1 text-2xl font-semibold leading-none ${tile.className}`}>
                            {tile.value}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="glass-soft grid grid-cols-1 items-center gap-4 rounded-2xl p-4 sm:grid-cols-[190px_1fr]">
                      <div>
                        {detail.run.total > 0 ? (
                          <EChart option={detailDonut} height={176} />
                        ) : (
                          <div className="flex h-[176px] items-center justify-center text-xs text-default-400">
                            没有角色结果
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-2">
                        {[
                          { label: "开始时间", value: formatDateTime(detail.run.startedAt) },
                          { label: "结束时间", value: formatDateTime(detail.run.finishedAt) },
                          { label: "总耗时", value: formatDuration(detail.run.durationMs) },
                          { label: "触发方式", value: detail.run.trigger || "—" },
                          { label: "签到日期", value: `${detail.run.runDate}（UTC+8）` },
                          {
                            label: "结果占比",
                            value: detail.run.total > 0
                              ? `${Math.round(((detail.run.succeeded + detail.run.alreadySigned) / detail.run.total) * 100)}% 成功类`
                              : "—",
                          },
                        ].map((item) => (
                          <div key={item.label} className="min-w-0">
                            <div className="text-[11px] text-default-400">{item.label}</div>
                            <div className="num mt-0.5 truncate font-medium text-foreground" title={item.value}>
                              {item.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-foreground">
                          角色执行明细（{detail.items.length}）
                        </h3>
                        <span className="text-[11px] text-default-400">按完成顺序排列</span>
                      </div>

                      {detail.items.length === 0 ? (
                        <EmptyState
                          icon={History}
                          title={detail.run.status === "running" ? "任务正在执行" : "没有角色明细"}
                          description={
                            detail.run.status === "running"
                              ? "首个角色完成签到后，会在这里显示逐条结果。"
                              : "该任务没有执行任何角色，可能因为被跳过或没有符合条件的目标。"
                          }
                        />
                      ) : (
                        <div className="space-y-2.5">
                          {detail.items.map((item) => {
                            const isExpanded = expanded.has(item.roleKey);
                            const hasResponse = item.response !== null && item.response !== undefined;
                            return (
                              <article key={item.roleKey} className="glass-soft rounded-2xl p-4">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="flex min-w-0 items-start gap-3">
                                    <RoleAvatar
                                      name={item.nickname || item.roleId}
                                      game={item.game}
                                      src={resolvedRoleAvatars[item.roleKey] ?? getCachedRoleAvatarUrl(item.roleKey)}
                                    />
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="truncate text-sm font-semibold text-foreground">
                                          {item.nickname || item.roleId}
                                        </span>
                                        <GameBadge game={item.game} />
                                        {item.credentialRefreshed ? (
                                          <span className="rounded-full bg-sky-500/12 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                                            凭证已刷新
                                          </span>
                                        ) : null}
                                      </div>
                                      <div className="num mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-default-400">
                                        <span>ID {item.roleId}</span>
                                        <span>账号 {item.accountUserId}</span>
                                        {item.code !== null ? <span>code {item.code}</span> : null}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex flex-col items-end gap-1">
                                    <StatusChip status={item.status} />
                                    <span className="num text-[11px] text-default-400">
                                      {formatDuration(item.durationMs)}
                                    </span>
                                  </div>
                                </div>

                                {item.message ? (
                                  <div
                                    className={`mt-3 break-words rounded-xl px-3 py-2 text-[11px] leading-5 ${
                                      item.status === "failed"
                                        ? "bg-rose-500/[0.08] text-rose-700 dark:text-rose-300"
                                        : "bg-default-500/[0.06] text-default-600 dark:text-default-300"
                                    }`}
                                  >
                                    {item.message}
                                  </div>
                                ) : null}

                                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-default-400">
                                  <span className="num">完成于 {formatDateTime(item.finishedAt)}</span>
                                  {hasResponse ? (
                                    <Button
                                      size="sm"
                                      variant="light"
                                      color="primary"
                                      className="h-7 min-w-0 px-2 text-xs"
                                      startContent={<FileJson size={13} />}
                                      endContent={isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                      onPress={() => toggleExpanded(item.roleKey)}
                                    >
                                      {isExpanded ? "收起响应" : "查看响应 JSON"}
                                    </Button>
                                  ) : (
                                    <span>无上游响应摘要</span>
                                  )}
                                </div>

                                {hasResponse && isExpanded ? (
                                  <pre className="mt-3 max-h-[320px] overflow-auto rounded-xl border hairline bg-default-500/[0.05] p-3.5 font-mono text-[11px] leading-5 text-default-700 dark:text-default-200">
                                    {JSON.stringify(item.response, null, 2)}
                                  </pre>
                                ) : null}
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t hairline pt-4 text-[11px] text-default-400">
                      <span className="num">任务 ID：{detail.run.id}</span>
                      <span className="num">
                        {detail.run.status === "running" ? "自动刷新中" : `更新于 ${formatShortDateTime(updatedAt?.toISOString())}`}
                      </span>
                    </div>
                  </div>
                ) : (
                  <EmptyState title="未选择任务" description="从签到记录列表中选择一条记录查看详情。" />
                )}
              </DrawerBody>
            </>
          )}
        </DrawerContent>
      </Drawer>
    </div>
  );
}

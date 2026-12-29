import { addToast, Button, Switch, Tooltip } from "@heroui/react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCheck,
  ChevronRight,
  CircleCheckBig,
  CircleX,
  Clock3,
  CloudOff,
  CloudUpload,
  History,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Timer,
  UsersRound,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { useActiveGame } from "../GameContext";
import {
  EmptyState,
  ErrorState,
  GameBadge,
  KindBadge,
  LastUpdated,
  LoadingBlock,
  MiniBar,
  PageHeader,
  SectionCard,
  StatCard,
  StatusChip,
} from "../components/ui";
import {
  formatDateTime,
  formatDuration,
  formatPercent,
  formatRelative,
  formatShortDateTime,
  gameLabels,
} from "../format";
import type { Game, OverviewResponse, RoleStats, RunDetailResponse, RunSummary } from "../types";

function todayProgressLabel(stats: RoleStats): string {
  if (stats.cloudSignEnabled === 0) return "未启用任何角色的云端签到";
  if (stats.pendingToday === 0) return "所有已启用角色今日均已执行";
  return `还有 ${stats.pendingToday} 个已启用角色今日尚未执行`;
}

function GameOverviewCard({
  game,
  row,
  onOpen,
}: {
  game: Game;
  row: RoleStats;
  onOpen: () => void;
}) {
  const done = row.success + row.alreadySigned + row.failed + row.neverChecked;
  const pct = (value: number) => (done > 0 ? (value / done) * 100 : 0);
  return (
    <div className="glass-soft rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GameBadge game={game} />
          <span className="text-xs text-default-500">共 {row.total} 个角色</span>
        </div>
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary transition hover:gap-1.5"
        >
          管理角色
          <ArrowRight size={13} />
        </button>
      </div>

      <div className="mt-3.5 flex h-2 w-full overflow-hidden rounded-full bg-default-500/10">
        {row.success > 0 ? <div className="h-full bg-emerald-500" style={{ width: `${pct(row.success)}%` }} /> : null}
        {row.alreadySigned > 0 ? (
          <div className="h-full bg-indigo-500" style={{ width: `${pct(row.alreadySigned)}%` }} />
        ) : null}
        {row.failed > 0 ? <div className="h-full bg-rose-500" style={{ width: `${pct(row.failed)}%` }} /> : null}
        {row.neverChecked > 0 ? (
          <div className="h-full bg-slate-400/60" style={{ width: `${pct(row.neverChecked)}%` }} />
        ) : null}
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {[
          { label: "已启用", value: row.cloudSignEnabled, className: "text-primary" },
          { label: "成功", value: row.success, className: "text-emerald-600 dark:text-emerald-400" },
          { label: "已签到", value: row.alreadySigned, className: "text-indigo-600 dark:text-indigo-300" },
          {
            label: "失败",
            value: row.failed,
            className: row.failed > 0 ? "text-rose-600 dark:text-rose-400" : "text-default-400",
          },
          { label: "未签到", value: row.neverChecked, className: "text-default-500" },
          {
            label: "今日待签",
            value: row.pendingToday,
            className: row.pendingToday > 0 ? "text-amber-600 dark:text-amber-400" : "text-default-400",
          },
        ].map((item) => (
          <div key={item.label} className="min-w-0">
            <div className={`num text-lg font-semibold leading-6 ${item.className}`}>{item.value}</div>
            <div className="truncate text-[11px] text-default-400">{item.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OverviewPage() {
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const { setActiveGame } = useActiveGame();

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [activeDetail, setActiveDetail] = useState<RunDetailResponse | null>(null);
  const [, setTick] = useState(0);

  const load = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      try {
        const [data, runPage] = await Promise.all([
          api.getOverview(),
          api.getCheckins({ limit: 100 }).catch(() => null),
        ]);
        setOverview(data);
        if (runPage) setRuns(runPage.data);
        setUser(data.user);
        setUpdatedAt(new Date());
        setError(null);
      } catch (err) {
        setError(err);
      } finally {
        setLoading(false);
      }
    },
    [setUser],
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const activeRunId = overview?.activeRun?.id ?? null;

  useEffect(() => {
    if (!activeRunId) {
      setActiveDetail(null);
      return;
    }
    let cancelled = false;
    const tick = async () => {
      try {
        const [nextOverview, detail] = await Promise.all([
          api.getOverview(),
          api.getCheckin(activeRunId),
        ]);
        if (cancelled) return;
        setOverview(nextOverview);
        setUser(nextOverview.user);
        setUpdatedAt(new Date());
        setActiveDetail(detail);
      } catch {
        // Polling failures are transient; the next tick retries.
      }
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeRunId, setUser]);

  const hasData = Boolean(user?.consentGranted && user?.dataUploadedAt);
  const stats = overview?.roles ?? null;
  const today = overview?.today ?? null;

  const handleCloudToggle = async (cloudEnabled: boolean) => {
    setToggleBusy(true);
    try {
      const result = await api.updateMe({ cloudEnabled });
      setUser(result.user);
      setOverview((current) => (current ? { ...current, user: result.user } : current));
      addToast({
        title: cloudEnabled ? "已开启每日云端定时签到" : "已关闭每日云端定时签到",
        description: cloudEnabled ? "每日 08:00 自动签到，失败角色 16:00 重试。" : "已启用的角色将不再自动签到。",
        color: "success",
      });
    } catch (err) {
      addToast({ title: "操作失败", description: formatApiError(err), color: "danger" });
    } finally {
      setToggleBusy(false);
    }
  };

  const progress = useMemo(() => {
    if (!overview?.activeRun) return null;
    const run = activeDetail?.run ?? overview.activeRun;
    const items = activeDetail?.items ?? [];
    const done = Math.min(run.total, items.length || run.succeeded + run.alreadySigned + run.failed);
    const percent = run.total > 0 ? Math.min(100, Math.round((done / run.total) * 100)) : 0;
    return { run, items, done, percent };
  }, [overview, activeDetail]);

  const sortedRuns = useMemo(
    () => [...runs].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)),
    [runs],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="仪表盘"
        description="今日签到状态、定时计划与最近任务"
        updatedAt={updatedAt}
        actions={
          <Button
            size="sm"
            variant="bordered"
            className="border-default-200/80 bg-default-500/[0.04] font-medium"
            startContent={<RefreshCw size={14} className={loading ? "animate-spin" : ""} />}
            isDisabled={loading}
            onPress={() => void load(false)}
          >
            刷新数据
          </Button>
        }
      />

      {error ? (
        <ErrorState
          error={error}
          title={overview ? "刷新数据失败" : "加载仪表盘失败"}
          onRetry={() => void load(!overview)}
        />
      ) : null}

      {overview && !overview.user.consentGranted ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <ShieldAlert size={16} />
            </span>
            <div>
              <div className="text-sm font-semibold text-foreground">尚未同意云端数据托管</div>
              <div className="mt-0.5 text-xs leading-5 text-default-500">
                无法执行云端签到。请在 EndProtocol 客户端中同意托管并上传数据。
              </div>
            </div>
          </div>
          <Button size="sm" variant="flat" color="warning" onPress={() => navigate("/data")}>
            查看托管状态
          </Button>
        </div>
      ) : null}

      {overview &&
      overview.user.consentGranted &&
      overview.user.consentVersion &&
      overview.requiredConsentVersion &&
      overview.user.consentVersion !== overview.requiredConsentVersion ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <AlertTriangle size={16} />
            </span>
            <div>
              <div className="text-sm font-semibold text-foreground">
                云端托管条款已更新（当前版本 {overview.requiredConsentVersion}）
              </div>
              <div className="mt-0.5 text-xs leading-5 text-default-500">
                请在 EndProtocol 客户端中重新上传数据以确认最新条款。
              </div>
            </div>
          </div>
          <Button size="sm" variant="flat" color="warning" onPress={() => navigate("/data")}>
            查看托管状态
          </Button>
        </div>
      ) : null}

      {loading && !overview ? (
        <div className="glass-card rounded-2xl border p-5">
          <LoadingBlock rows={6} />
        </div>
      ) : null}

      {overview && progress ? (
        <section className="glass-card relative overflow-hidden rounded-2xl border border-primary/25 p-5">
          <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
          <div className="relative">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Timer size={17} className="animate-pulse" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold tracking-tight">正在执行签到</h2>
                    <StatusChip status="running" />
                  </div>
                  <div className="mt-0.5 text-xs text-default-500">
                    {progress.run.kind === "retry" ? "失败重试" : "定时"}任务 · 开始于{" "}
                    {formatDateTime(progress.run.startedAt)}
                  </div>
                </div>
              </div>
              <Button
                size="sm"
                variant="flat"
                color="primary"
                endContent={<ArrowRight size={14} />}
                onPress={() => navigate(`/runs?open=${progress.run.id}`)}
              >
                查看详情
              </Button>
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-default-500">
              <span>
                进度 <span className="num font-semibold text-foreground">{progress.done}</span> /{" "}
                <span className="num">{progress.run.total}</span>
              </span>
              <span className="num font-semibold text-primary">{progress.percent}%</span>
            </div>
            <MiniBar value={progress.percent} className="mt-2 h-2" />

            <div className="mt-3.5 flex flex-wrap gap-x-5 gap-y-1 text-xs">
              <span className="text-emerald-600 dark:text-emerald-400">成功 {progress.run.succeeded}</span>
              <span className="text-indigo-600 dark:text-indigo-300">已签到 {progress.run.alreadySigned}</span>
              <span className={progress.run.failed > 0 ? "text-rose-600 dark:text-rose-400" : "text-default-400"}>
                失败 {progress.run.failed}
              </span>
            </div>

            {progress.items.length > 0 ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {progress.items
                  .slice(-6)
                  .reverse()
                  .map((item) => (
                    <div
                      key={item.roleKey}
                      className="flex items-center gap-2.5 rounded-xl border hairline bg-default-500/[0.04] px-3 py-2"
                    >
                      <StatusChip status={item.status} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-foreground">
                          {item.nickname || item.roleId}
                        </div>
                        <div className="truncate text-[11px] text-default-400">
                          {gameLabels[item.game]} · {item.message || item.accountUserId}
                        </div>
                      </div>
                      <span className="num shrink-0 text-[11px] text-default-400">
                        {formatDuration(item.durationMs)}
                      </span>
                    </div>
                  ))}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {overview && !hasData ? (
        <section className="glass-card rounded-2xl border">
          <EmptyState
            icon={CloudUpload}
            title="尚未上传云端数据"
            description="请在 EndProtocol 客户端中登录云服务、同意托管并上传账号数据；上传后可在此查看每日 08:00 定时签到、趋势与角色状态。"
            action={
              <Button color="primary" size="sm" startContent={<CloudUpload size={15} />} onPress={() => navigate("/data")}>
                查看托管状态
              </Button>
            }
          />
        </section>
      ) : null}

      {overview && stats && (stats.total > 0 || hasData) ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="角色总数"
              value={stats.total}
              icon={UsersRound}
              tone="default"
              hint={`${gameLabels.endfield} ${stats.byGame.endfield.total} · ${gameLabels.arknights} ${stats.byGame.arknights.total}`}
            />
            <StatCard
              label="已启用定时签到"
              value={stats.cloudSignEnabled}
              icon={CalendarClock}
              tone="primary"
              mutedValue={stats.cloudSignEnabled === 0}
              hint={`占全部角色 ${formatPercent(stats.total > 0 ? stats.cloudSignEnabled / stats.total : 0)}`}
            />
            <StatCard
              label="今日待签到"
              value={stats.pendingToday}
              icon={Clock3}
              tone="warning"
              mutedValue={stats.pendingToday === 0}
              hint={todayProgressLabel(stats)}
            />
            <StatCard
              label="最近成功"
              value={stats.success}
              icon={CircleCheckBig}
              tone="success"
              mutedValue={stats.success === 0}
              hint="最近一次签到成功"
            />
            <StatCard
              label="最近已签到"
              value={stats.alreadySigned}
              icon={CheckCheck}
              tone="info"
              mutedValue={stats.alreadySigned === 0}
              hint="今日已签到，无需重复"
            />
            <StatCard
              label="最近失败"
              value={stats.failed}
              icon={CircleX}
              tone="danger"
              mutedValue={stats.failed === 0}
              hint={stats.failed > 0 ? "将在 16:00 自动重试" : "没有失败角色"}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <SectionCard
              className="xl:col-span-7"
              title="今日定时签到"
              subtitle={`${today?.date ?? "—"} · Asia/Shanghai（UTC+8）`}
              icon={CalendarClock}
              action={
                <Tooltip
                  content={
                    hasData
                      ? "开启后每日 08:00 自动签到已启用的角色，失败的在 16:00 重试一次"
                      : "请在 EndProtocol 客户端上传云端数据后才能开启定时签到"
                  }
                  placement="top"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-default-500">
                      {overview.user.cloudEnabled ? "已开启" : "已关闭"}
                    </span>
                    <Switch
                      size="sm"
                      color="primary"
                      isSelected={Boolean(overview.user.cloudEnabled)}
                      isDisabled={!hasData || toggleBusy}
                      onValueChange={(checked) => void handleCloudToggle(checked)}
                      aria-label="云端每日定时签到"
                    />
                  </div>
                </Tooltip>
              }
            >
              {!overview.user.cloudEnabled && hasData ? (
                <div className="mb-3.5 flex items-center gap-2 rounded-xl border border-sky-500/20 bg-sky-500/[0.06] px-3 py-2 text-xs text-sky-700 dark:text-sky-300">
                  <Info size={14} className="shrink-0" />
                  定时自动签到当前已关闭，开启后才会在 08:00 自动执行。
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  {
                    key: "primary",
                    title: "主签到",
                    clock: overview.schedule.primaryClock,
                    nextAt: overview.schedule.nextPrimaryAt,
                    run: today?.primaryRun ?? null,
                    hint: "为所有已启用定时签到的角色执行签到",
                    icon: CalendarClock,
                    accent: "text-indigo-600 dark:text-indigo-300 bg-indigo-500/10",
                    emptyHint: "开启定时签到后自动运行",
                  },
                  {
                    key: "retry",
                    title: "失败重试",
                    clock: overview.schedule.retryClock,
                    nextAt: overview.schedule.nextRetryAt,
                    run: today?.retryRun ?? null,
                    hint: "仅重试今日主签到失败的角色一次",
                    icon: RotateCcw,
                    accent: "text-amber-600 dark:text-amber-300 bg-amber-500/12",
                    emptyHint: "无失败角色时不会创建任务",
                  },
                ].map((slot) => {
                  const SlotIcon = slot.icon;
                  return (
                    <div key={slot.key} className="glass-soft flex flex-col rounded-2xl p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${slot.accent}`}>
                            <SlotIcon size={15} />
                          </span>
                          <div>
                            <div className="text-sm font-semibold leading-5 text-foreground">{slot.title}</div>
                            <div className="num text-[11px] text-default-400">{slot.clock} UTC+8</div>
                          </div>
                        </div>
                        {slot.run ? <StatusChip status={slot.run.status} /> : null}
                      </div>
                      <p className="mt-2.5 text-[11px] leading-4 text-default-500">{slot.hint}</p>

                      <div className="mt-3 flex items-center justify-between rounded-xl bg-default-500/[0.06] px-3 py-2 text-xs">
                        <span className="text-default-500">下次执行</span>
                        <span className="num font-medium text-foreground">
                          {formatShortDateTime(slot.nextAt)}
                          <span className="ml-1.5 font-normal text-default-400">{formatRelative(slot.nextAt)}</span>
                        </span>
                      </div>

                      <div className="mt-3 flex-1">
                        {slot.run ? (
                          <div className="space-y-2">
                            <div className="num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                              <span className="text-emerald-600 dark:text-emerald-400">成功 {slot.run.succeeded}</span>
                              <span className="text-indigo-600 dark:text-indigo-300">已签 {slot.run.alreadySigned}</span>
                              <span className={slot.run.failed > 0 ? "text-rose-600 dark:text-rose-400" : "text-default-400"}>
                                失败 {slot.run.failed}
                              </span>
                              <span className="text-default-400">/ 共 {slot.run.total}</span>
                            </div>
                            {slot.run.error ? (
                              <div className="break-words rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] leading-4 text-rose-600 dark:text-rose-300">
                                {slot.run.error}
                              </div>
                            ) : null}
                            <Button
                              size="sm"
                              variant="flat"
                              color="primary"
                              className="mt-1"
                              endContent={<ChevronRight size={13} />}
                              onPress={() => navigate(`/runs?open=${slot.run?.id}`)}
                            >
                              查看任务详情
                            </Button>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-dashed hairline px-3 py-3 text-[11px] leading-4 text-default-400">
                            今日尚未触发（{slot.emptyHint}）
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3.5 flex items-center gap-2 text-xs text-default-500">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    stats.pendingToday > 0 ? "bg-amber-500" : "bg-emerald-500"
                  }`}
                />
                {todayProgressLabel(stats)}
              </div>
            </SectionCard>

            <SectionCard
              className="xl:col-span-5"
              title="最近任务"
              subtitle="最近 5 次定时签到与失败重试"
              icon={History}
              action={
                <Button size="sm" variant="light" color="primary" endContent={<ArrowRight size={14} />} onPress={() => navigate("/runs")}>
                  全部记录
                </Button>
              }
              bodyClassName="space-y-2"
            >
              {sortedRuns.length > 0 ? (
                sortedRuns.slice(0, 5).map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => navigate(`/runs?open=${run.id}`)}
                    className="group flex w-full items-center gap-3 rounded-xl border hairline bg-default-500/[0.035] px-3 py-2.5 text-left transition hover:border-primary/30 hover:bg-primary/[0.05]"
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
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
                        <CircleCheckBig size={15} />
                      ) : run.status === "failed" ? (
                        <CircleX size={15} />
                      ) : run.status === "running" ? (
                        <Timer size={15} className="animate-pulse" />
                      ) : (
                        <AlertTriangle size={15} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <KindBadge kind={run.kind} />
                        <span className="num truncate text-xs font-medium text-foreground">
                          {formatShortDateTime(run.startedAt)}
                        </span>
                      </div>
                      <div className="num mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-default-400">
                        <span className="text-emerald-600 dark:text-emerald-400">成功 {run.succeeded}</span>
                        <span>已签 {run.alreadySigned}</span>
                        <span className={run.failed > 0 ? "text-rose-600 dark:text-rose-400" : ""}>
                          失败 {run.failed}
                        </span>
                        <span>· {formatDuration(run.durationMs)}</span>
                      </div>
                    </div>
                    <ChevronRight size={15} className="shrink-0 text-default-300 transition group-hover:translate-x-0.5 group-hover:text-primary" />
                  </button>
                ))
              ) : (
                <EmptyState
                  icon={CloudOff}
                  title="暂无签到记录"
                  description="每日 08:00 主签到与 16:00 失败重试执行后，这里会显示最近任务。"
                />
              )}
            </SectionCard>
          </div>

          <SectionCard
            title="角色签到概览"
            subtitle="按游戏查看角色最近一次签到结果与今日待签数量"
            icon={UsersRound}
            action={
              <Button size="sm" variant="flat" color="primary" endContent={<ArrowRight size={14} />} onPress={() => navigate("/roles")}>
                全部角色
              </Button>
            }
          >
            <div className="grid gap-3 lg:grid-cols-2">
              {(["endfield", "arknights"] as Game[]).map((game) => (
                <GameOverviewCard
                  key={game}
                  game={game}
                  row={stats.byGame[game]}
                  onOpen={() => {
                    setActiveGame(game);
                    navigate("/roles");
                  }}
                />
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t hairline pt-3.5 text-xs text-default-500">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> 成功 {stats.success}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" /> 已签到 {stats.alreadySigned}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-rose-500" /> 失败 {stats.failed}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-slate-400/70" /> 未签到 {stats.neverChecked}
                </span>
              </div>
              <span>
                共 <span className="num font-semibold text-foreground">{stats.total}</span> 个角色 · 已启用{" "}
                <span className="num font-semibold text-foreground">{stats.cloudSignEnabled}</span> · 今日待签{" "}
                <span className="num font-semibold text-foreground">{stats.pendingToday}</span>
              </span>
            </div>
          </SectionCard>
        </>
      ) : null}

      {overview ? <LastUpdated at={updatedAt} /> : null}
    </div>
  );
}

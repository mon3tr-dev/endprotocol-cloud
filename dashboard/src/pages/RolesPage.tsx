import {
  addToast,
  Button,
  ButtonGroup,
  Input,
  Pagination,
  Select,
  SelectItem,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
  Tooltip,
} from "@heroui/react";
import {
  CalendarClock,
  CheckCheck,
  CircleCheckBig,
  CircleX,
  Clock3,
  LayoutGrid,
  ListFilter,
  RefreshCw,
  RotateCcw,
  Search,
  Table2,
  UsersRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { useActiveGame } from "../GameContext";
import {
  EmptyState,
  ErrorState,
  GameBadge,
  LoadingBlock,
  PageHeader,
  RoleAvatar,
  StatusChip,
} from "../components/ui";
import {
  formatDateTime,
  formatRelative,
  formatShortDateTime,
  gameLabels,
  roleStatusLabels,
} from "../format";
import {
  getCachedRoleAvatarUrl,
  resolveRoleAvatar,
} from "../lib/sklandClient";
import type { OverviewResponse, Paginated, RoleView } from "../types";

type RoleStatsWithGames = OverviewResponse["roles"];

function roleDisplayName(row: RoleView): string {
  return row.nickname || row.roleId;
}

const SELECT_CLASSES = {
  trigger:
    "h-10 min-h-10 border-default-200/80 bg-default-500/[0.04] data-[hover=true]:border-primary/40",
  value: "text-sm",
  popoverContent: "glass-card border",
};

const PAGE_SIZES = [
  { key: "12", label: "12 条 / 页" },
  { key: "24", label: "24 条 / 页" },
  { key: "48", label: "48 条 / 页" },
  { key: "96", label: "96 条 / 页" },
];

function CompactStat({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: typeof UsersRound;
  tone: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <Icon size={16} />
      </span>
      <div className="min-w-0">
        <div className="num text-xl font-semibold leading-6 text-foreground">{value}</div>
        <div className="truncate text-[11px] text-default-400">{label}</div>
      </div>
    </div>
  );
}

export function RolesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { activeGame, setActiveGame } = useActiveGame();
  const game = activeGame;

  const [searchInput, setSearchInput] = useState(() => searchParams.get("search") ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get("search") ?? "");
  const [status, setStatus] = useState(() => searchParams.get("status") ?? "");
  const [cloudSign, setCloudSign] = useState(() => searchParams.get("cloudSign") ?? "");
  const [view, setView] = useState<"table" | "grid">("table");
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(24);

  const [data, setData] = useState<Paginated<RoleView> | null>(null);
  const [stats, setStats] = useState<RoleStatsWithGames | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [toggling, setToggling] = useState<Set<string>>(new Set());
  const [resolvedRoleAvatars, setResolvedRoleAvatars] = useState<Record<string, string>>({});
  const requestedRoleAvatarsRef = useRef<Set<string>>(new Set());
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(0);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // 兼容旧链接 /roles?game=arknights：写入全局游戏切换后由游戏开关统一驱动
  useEffect(() => {
    const param = searchParams.get("game");
    if (param === "endfield" || param === "arknights") setActiveGame(param);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPage(0);
  }, [activeGame]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [result, overview] = await Promise.all([
        api.getRoles({
          game: game || undefined,
          status: status || undefined,
          cloudSign: cloudSign || undefined,
          search: debouncedSearch || undefined,
          limit,
          offset: page * limit,
        }),
        api.getOverview().catch(() => null as OverviewResponse | null),
      ]);
      setData(result);
      if (overview) setStats(overview.roles);
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [game, status, cloudSign, debouncedSearch, limit, page]);

  useEffect(() => {
    void load();
  }, [load]);

  // 角色头像只来自该角色自己的游戏数据（与本地客户端一致）：缺失时由浏览器直连森空岛逐个补全，
  // 不能使用森空岛账号头像（那是账号级展示用图）。串行执行避免同时向上游并发过多请求。
  useEffect(() => {
    const pending = (data?.data ?? []).filter(
      (row) =>
        !row.avatar &&
        !getCachedRoleAvatarUrl(row.key) &&
        !requestedRoleAvatarsRef.current.has(row.key),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const row of pending) {
        if (cancelled) return;
        requestedRoleAvatarsRef.current.add(row.key);
        const avatar = await resolveRoleAvatar(row.key);
        if (avatar) {
          if (!cancelled) {
            setResolvedRoleAvatars((current) =>
              current[row.key] === avatar ? current : { ...current, [row.key]: avatar },
            );
          }
          continue;
        }
        // 失败不写入占位缓存，下次刷新页面会重试。
        if (cancelled) requestedRoleAvatarsRef.current.delete(row.key);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [data]);

  const avatarOf = useCallback(
    (row: RoleView): string | null =>
      // 仅使用角色专属游戏内头像：服务端回写值 → 本轮解析结果 → 本地缓存；缺失时显示首字母占位。
      row.avatar ?? resolvedRoleAvatars[row.key] ?? getCachedRoleAvatarUrl(row.key) ?? null,
    [resolvedRoleAvatars],
  );

  const hasActiveFilters = Boolean(searchInput.trim() || status || cloudSign);
  const rows = data?.data ?? [];
  const canSign = Boolean(user?.consentGranted && user?.dataUploadedAt);

  const clearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setStatus("");
    setCloudSign("");
    setPage(0);
  };

  const handleToggle = async (row: RoleView, next: boolean) => {
    setToggling((current) => new Set(current).add(row.key));
    try {
      const result = await api.updateRole(row.key, next);
      setData((current) =>
        current
          ? {
              ...current,
              data: current.data.map((item) => (item.key === row.key ? result.role : item)),
            }
          : current,
      );
      setStats((current) => {
        if (!current) return current;
        const delta = next ? 1 : -1;
        const byGame = { ...current.byGame };
        byGame[row.game] = {
          ...byGame[row.game],
          cloudSignEnabled: Math.max(0, byGame[row.game].cloudSignEnabled + delta),
          pendingToday: Math.max(0, byGame[row.game].pendingToday + delta),
        };
        return {
          ...current,
          cloudSignEnabled: Math.max(0, current.cloudSignEnabled + delta),
          pendingToday: Math.max(0, current.pendingToday + delta),
          byGame,
        };
      });
      addToast({
        title: `${roleDisplayName(row)}：云端定时签到已${next ? "开启" : "关闭"}`,
        description: next ? "该角色将参与每日 08:00 定时签到。" : "该角色不再参与每日定时签到。",
        color: "success",
      });
      if (cloudSign) void load();
    } catch (err) {
      addToast({ title: "操作失败", description: formatApiError(err), color: "danger" });
    } finally {
      setToggling((current) => {
        const nextSet = new Set(current);
        nextSet.delete(row.key);
        return nextSet;
      });
    }
  };

  const rangeLabel = useMemo(() => {
    if (!data || data.meta.total === 0) return "共 0 个角色";
    const start = data.meta.offset + 1;
    const end = Math.min(data.meta.offset + data.meta.limit, data.meta.total);
    return `第 ${start}-${end} 条 / 共 ${data.meta.total} 个角色`;
  }, [data]);

  const totalPages = data ? Math.max(1, Math.ceil(data.meta.total / limit)) : 1;
  const currentPage = Math.min(page, totalPages - 1);
  const scopedStats = stats ? stats.byGame[activeGame] : null;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Roles"
        title="角色"
        description={`${gameLabels[activeGame]} · 按角色控制云端定时签到，查看最近一次签到结果与错误信息`}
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
              onPress={() => void load()}
            >
              刷新
            </Button>
          </>
        }
      />

      {!canSign ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs leading-5 text-amber-800 dark:text-amber-200">
            尚未上传云端数据或未同意托管，角色列表为空且无法签到。请在 EndProtocol 客户端中完成上传。
          </div>
          <Button size="sm" variant="flat" color="warning" onPress={() => navigate("/data")}>
            查看托管状态
          </Button>
        </div>
      ) : null}

      {scopedStats ? (
        <div className="glass-card grid grid-cols-2 gap-1 rounded-2xl border p-3 sm:grid-cols-3 lg:grid-cols-6">
          <CompactStat label="角色总数" value={scopedStats.total} icon={UsersRound} tone="bg-slate-500/10 text-slate-600 dark:text-slate-300" />
          <CompactStat label="已启用定时签到" value={scopedStats.cloudSignEnabled} icon={CalendarClock} tone="bg-primary/12 text-primary" />
          <CompactStat label="今日待签到" value={scopedStats.pendingToday} icon={Clock3} tone="bg-amber-500/14 text-amber-600 dark:text-amber-400" />
          <CompactStat label="最近成功" value={scopedStats.success} icon={CircleCheckBig} tone="bg-emerald-500/12 text-emerald-600 dark:text-emerald-400" />
          <CompactStat label="最近已签到" value={scopedStats.alreadySigned} icon={CheckCheck} tone="bg-sky-500/12 text-sky-600 dark:text-sky-400" />
          <CompactStat label="最近失败" value={scopedStats.failed} icon={CircleX} tone="bg-rose-500/12 text-rose-600 dark:text-rose-400" />
        </div>
      ) : null}

      <section className="glass-card rounded-2xl border p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            ref={searchRef as never}
            aria-label="搜索角色"
            placeholder="搜索角色名 / roleId / 服务器 / 账号（按 / 聚焦）"
            value={searchInput}
            onValueChange={setSearchInput}
            size="sm"
            variant="bordered"
            startContent={<Search size={15} className="text-default-400" />}
            endContent={
              searchInput ? (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setSearchInput("")}
                  className="text-default-400 transition hover:text-foreground"
                >
                  <X size={14} />
                </button>
              ) : null
            }
            classNames={{
              base: "min-w-[240px] flex-1 sm:max-w-[420px]",
              inputWrapper: "h-10 min-h-10 border-default-200/80 bg-default-500/[0.04] hover:border-primary/40 group-data-[focus=true]:border-primary",
              input: "text-sm",
            }}
          />

          <Select
            aria-label="按最近状态筛选"
            size="sm"
            variant="bordered"
            className="w-[128px]"
            classNames={SELECT_CLASSES}
            selectedKeys={[status || "all"]}
            onSelectionChange={(keys) => {
              const key = Array.from(keys as Set<string>)[0] ?? "all";
              setStatus(key === "all" ? "" : key);
              setPage(0);
            }}
          >
            <SelectItem key="all">全部状态</SelectItem>
            <SelectItem key="failed">{roleStatusLabels.failed}</SelectItem>
            <SelectItem key="success">{roleStatusLabels.success}</SelectItem>
            <SelectItem key="already_signed">{roleStatusLabels.already_signed}</SelectItem>
            <SelectItem key="never">{roleStatusLabels.never}</SelectItem>
          </Select>

          <Select
            aria-label="按定时签到开关筛选"
            size="sm"
            variant="bordered"
            className="w-[128px]"
            classNames={SELECT_CLASSES}
            selectedKeys={[cloudSign || "all"]}
            onSelectionChange={(keys) => {
              const key = Array.from(keys as Set<string>)[0] ?? "all";
              setCloudSign(key === "all" ? "" : key);
              setPage(0);
            }}
          >
            <SelectItem key="all">全部开关</SelectItem>
            <SelectItem key="true">已启用</SelectItem>
            <SelectItem key="false">未启用</SelectItem>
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
          ) : (
            <span className="hidden items-center gap-1.5 text-[11px] text-default-400 xl:inline-flex">
              <ListFilter size={13} />
              支持按游戏、状态、开关组合筛选
            </span>
          )}

          <div className="ml-auto">
            <ButtonGroup size="sm" variant="flat" color="primary">
              <Tooltip content="表格视图">
                <Button
                  isIconOnly
                  aria-label="表格视图"
                  color={view === "table" ? "primary" : "default"}
                  variant={view === "table" ? "solid" : "flat"}
                  onPress={() => setView("table")}
                >
                  <Table2 size={15} />
                </Button>
              </Tooltip>
              <Tooltip content="卡片视图">
                <Button
                  isIconOnly
                  aria-label="卡片视图"
                  color={view === "grid" ? "primary" : "default"}
                  variant={view === "grid" ? "solid" : "flat"}
                  onPress={() => setView("grid")}
                >
                  <LayoutGrid size={15} />
                </Button>
              </Tooltip>
            </ButtonGroup>
          </div>
        </div>
      </section>

      {error ? (
        <ErrorState
          error={error}
          title={data ? "刷新角色列表失败" : "加载角色列表失败"}
          onRetry={() => void load()}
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
              icon={Search}
              title="没有匹配的角色"
              description="尝试调整搜索关键字或筛选条件。"
              action={
                <Button size="sm" variant="flat" color="primary" onPress={clearFilters}>
                  清除筛选
                </Button>
              }
            />
          ) : !canSign ? (
            <EmptyState
              icon={UsersRound}
              title="还没有云端角色数据"
              description="请在 EndProtocol 客户端中上传账号数据并同意云端托管，完成后这里会列出所有游戏角色。"
              action={
                <Button size="sm" color="primary" onPress={() => navigate("/data")}>
                  查看托管状态
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={UsersRound}
              title="没有可管理的角色"
              description="当前云端数据中没有角色，请在 EndProtocol 客户端中重新上传包含角色的账号数据。"
              action={
                <Button size="sm" variant="flat" color="primary" onPress={() => navigate("/data")}>
                  查看托管状态
                </Button>
              }
            />
          )
        ) : view === "table" ? (
          <div className="table-scroll">
            <Table
              aria-label="角色列表"
              removeWrapper
              classNames={{
                table: "min-w-[1040px]",
                th: "bg-transparent px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-default-400 first:pl-5 last:pr-5",
                td: "border-t hairline px-4 py-3 align-middle text-sm first:pl-5 last:pr-5",
                tr: "transition-colors hover:bg-default-500/[0.04]",
              }}
            >
              <TableHeader>
                <TableColumn>角色</TableColumn>
                <TableColumn>游戏</TableColumn>
                <TableColumn>账号 / 服务器</TableColumn>
                <TableColumn>等级</TableColumn>
                <TableColumn>定时签到</TableColumn>
                <TableColumn>最近状态</TableColumn>
                <TableColumn>最近签到</TableColumn>
                <TableColumn>错误信息</TableColumn>
              </TableHeader>
              <TableBody items={rows}>
                {(row) => {
                  const busy = toggling.has(row.key);
                  return (
                    <TableRow key={row.key}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <RoleAvatar
                            name={roleDisplayName(row)}
                            game={row.game}
                            src={avatarOf(row)}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-foreground">
                              {row.nickname || "未命名角色"}
                            </div>
                            <div className="num mt-0.5 truncate text-[11px] text-default-400">
                              ID {row.roleId}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <GameBadge game={row.game} />
                      </TableCell>
                      <TableCell>
                        <div className="max-w-[160px] truncate text-xs font-medium text-foreground" title={row.accountUserId}>
                          {row.accountUserId}
                        </div>
                        <div className="mt-0.5 text-[11px] text-default-400">
                          服务器 {row.serverId || "—"}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="num inline-flex min-w-[36px] items-center justify-center rounded-lg bg-default-500/10 px-2 py-1 text-xs font-semibold text-foreground">
                          {row.level ?? "—"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Switch
                            size="sm"
                            color="primary"
                            isSelected={row.cloudSign}
                            isDisabled={busy}
                            onValueChange={(next) => void handleToggle(row, next)}
                            aria-label={`定时签到 ${roleDisplayName(row)}`}
                          />
                          <span className={`text-[11px] ${row.cloudSign ? "text-primary" : "text-default-400"}`}>
                            {row.cloudSign ? "已启用" : "未启用"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusChip status={row.lastStatus ?? "never"} />
                      </TableCell>
                      <TableCell>
                        <div className="num text-xs text-foreground" title={formatDateTime(row.lastCheckedAt)}>
                          {formatShortDateTime(row.lastCheckedAt)}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-default-400">
                          <span>{formatRelative(row.lastCheckedAt)}</span>
                          {row.lastRunId ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/runs?open=${row.lastRunId}`)}
                              className="font-medium text-primary hover:underline"
                            >
                              查看任务
                            </button>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        {row.lastError ? (
                          <Tooltip content={row.lastError} placement="top">
                            <div className="max-w-[190px] cursor-help truncate text-[11px] text-rose-600 dark:text-rose-400">
                              {row.lastError}
                            </div>
                          </Tooltip>
                        ) : (
                          <span className="text-[11px] text-default-300">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                }}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row) => {
              const busy = toggling.has(row.key);
              return (
                <article
                  key={row.key}
                  className="glass-soft group flex flex-col rounded-2xl p-4 transition hover:border-primary/30"
                >
                  <div className="flex items-start gap-3">
                    <RoleAvatar
                      name={roleDisplayName(row)}
                      game={row.game}
                      size="lg"
                      src={avatarOf(row)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {row.nickname || "未命名角色"}
                      </div>
                      <div className="num mt-0.5 truncate text-[11px] text-default-400">
                        ID {row.roleId} · 服务器 {row.serverId || "—"}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <GameBadge game={row.game} />
                        <span className="rounded-full bg-default-500/10 px-2 py-0.5 text-[11px] text-default-500">
                          Lv.{row.level ?? "—"}
                        </span>
                        <StatusChip status={row.lastStatus ?? "never"} />
                      </div>
                    </div>
                    <Switch
                      size="sm"
                      color="primary"
                      isSelected={row.cloudSign}
                      isDisabled={busy}
                      onValueChange={(next) => void handleToggle(row, next)}
                      aria-label={`定时签到 ${roleDisplayName(row)}`}
                    />
                  </div>

                  <div className="mt-3.5 grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-xl bg-default-500/[0.06] px-3 py-2">
                      <div className="text-default-400">定时签到</div>
                      <div className={`mt-0.5 font-semibold ${row.cloudSign ? "text-primary" : "text-default-500"}`}>
                        {row.cloudSign ? "已启用" : "未启用"}
                      </div>
                    </div>
                    <div className="rounded-xl bg-default-500/[0.06] px-3 py-2">
                      <div className="text-default-400">账号</div>
                      <div className="mt-0.5 truncate font-semibold text-foreground" title={row.accountUserId}>
                        {row.accountUserId}
                      </div>
                    </div>
                  </div>

                  {row.lastError ? (
                    <div className="mt-3 line-clamp-2 rounded-xl bg-rose-500/[0.08] px-3 py-2 text-[11px] leading-4 text-rose-600 dark:text-rose-300">
                      {row.lastError}
                    </div>
                  ) : null}

                  <div className="mt-auto flex items-center justify-between gap-2 pt-3.5">
                    <span className="num text-[11px] text-default-400">
                      {row.lastCheckedAt ? `${formatShortDateTime(row.lastCheckedAt)} · ${formatRelative(row.lastCheckedAt)}` : "尚未签到"}
                    </span>
                    {row.lastRunId ? (
                      <Button
                        size="sm"
                        variant="light"
                        color="primary"
                        className="h-7 min-w-0 px-2 text-xs"
                        onPress={() => navigate(`/runs?open=${row.lastRunId}`)}
                      >
                        查看任务
                      </Button>
                    ) : null}
                  </div>
                </article>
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
                  const key = Number(Array.from(keys as Set<string>)[0] ?? 24);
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
    </div>
  );
}

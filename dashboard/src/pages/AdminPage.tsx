import {
  addToast,
  Button,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  Pagination,
  Select,
  SelectItem,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
  Tabs,
  Textarea,
  Tooltip,
} from "@heroui/react";
import {
  Activity,
  Ban,
  CalendarClock,
  Database,
  History,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UsersRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  EmptyState,
  ErrorState,
  GameBadge,
  LoadingBlock,
  PageHeader,
  StatCard,
  StatusChip,
} from "../components/ui";
import {
  formatDateTime,
  formatDuration,
  formatShortDateTime,
  gameLabels,
  kindLabels,
  roleStatusLabels,
  runStatusLabels,
} from "../format";
import type {
  AdminAuditEntry,
  AdminOverview,
  AdminRoleRow,
  AdminRunDetailResponse,
  AdminRunRow,
  AdminUserDetail,
  Paginated,
  PublicUser,
} from "../types";

const SELECT_CLASSES = {
  trigger:
    "h-9 min-h-9 border-default-200/80 bg-default-500/[0.04] data-[hover=true]:border-primary/40",
  value: "text-xs",
  popoverContent: "glass-card border",
};

const TABLE_CLASSES = {
  table: "min-w-[960px]",
  th: "bg-transparent px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-default-400 first:pl-5 last:pr-5",
  td: "border-t hairline px-4 py-3 align-middle text-sm first:pl-5 last:pr-5",
  tr: "transition-colors hover:bg-default-500/[0.04]",
};

function userStatusMeta(user: PublicUser): { label: string; className: string; dot: string } {
  if (user.banned) {
    return {
      label: "已封禁",
      className: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
      dot: "bg-rose-500",
    };
  }
  if (user.isAdmin) {
    return {
      label: "管理员",
      className: "bg-indigo-500/12 text-indigo-600 dark:text-indigo-300",
      dot: "bg-indigo-500",
    };
  }
  if (user.cloudEnabled && user.consentGranted && user.dataUploadedAt) {
    return {
      label: "活跃",
      className: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
      dot: "bg-emerald-500",
    };
  }
  return {
    label: "未激活",
    className: "bg-default-500/10 text-default-500",
    dot: "bg-default-400",
  };
}

function useDebouncedValue<T>(value: T, delayMs = 320): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/* ------------------------------------------------------------------ */
/* 总览                                                                */
/* ------------------------------------------------------------------ */

function OverviewTab({ refreshToken }: { refreshToken: number }) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [savingSetting, setSavingSetting] = useState(false);

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const result = await api.getAdminOverview();
      setOverview(result);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load, refreshToken]);

  const handleToggleRegistration = async (next: boolean) => {
    setSavingSetting(true);
    try {
      const result = await api.updateAdminSettings(next);
      setOverview((current) =>
        current ? { ...current, registrationEnabled: result.registrationEnabled } : current,
      );
      addToast({
        title: result.registrationEnabled ? "已开放新账号注册" : "已停止新账号注册",
        description: result.registrationEnabled
          ? "新用户可以通过注册页面创建账号。"
          : "注册接口将返回 403 REGISTRATION_DISABLED，现有账号不受影响。",
        color: "success",
      });
    } catch (err) {
      addToast({ title: "更新注册开关失败", description: formatApiError(err), color: "danger" });
    } finally {
      setSavingSetting(false);
    }
  };

  if (loading && !overview) {
    return (
      <div className="glass-card rounded-2xl border p-5">
        <LoadingBlock rows={6} />
      </div>
    );
  }
  if (error && !overview) {
    return <ErrorState error={error} title="加载管理总览失败" onRetry={() => void load()} />;
  }
  if (!overview) return null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="用户总数"
          value={overview.users.total}
          icon={UsersRound}
          tone="primary"
          hint={`管理员 ${overview.users.admins} 人`}
        />
        <StatCard
          label="活跃用户"
          value={overview.users.active}
          icon={UserCheck}
          tone="success"
          hint="已同意托管并上传数据"
        />
        <StatCard
          label="已封禁用户"
          value={overview.users.banned}
          icon={Ban}
          tone="danger"
          hint="无法登录与参与定时签到"
        />
        <StatCard
          label="角色总数"
          value={overview.roles.total}
          icon={Database}
          tone="info"
          hint={`最近失败 ${overview.roles.failed} 个`}
        />
        <StatCard
          label="签到任务"
          value={overview.runs.total}
          icon={History}
          tone="default"
          hint={`今日 ${overview.runs.today} 次 · 运行中 ${overview.runs.running}`}
        />
        <StatCard
          label="站点日期"
          value={<span className="whitespace-nowrap text-base">{overview.today}</span>}
          icon={CalendarClock}
          tone="warning"
          hint="Asia/Shanghai"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <section className="glass-card rounded-2xl border p-5 xl:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                <Settings2 size={17} />
              </span>
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-foreground">新账号注册</h2>
                <p className="mt-1 max-w-md text-xs leading-5 text-default-500">
                  关闭后注册接口立即返回 403 REGISTRATION_DISABLED，登录页也会隐藏注册入口；已有账号的登录与签到不受影响。
                </p>
              </div>
            </div>
            <Switch
              size="sm"
              color="primary"
              isSelected={overview.registrationEnabled}
              isDisabled={savingSetting}
              aria-label="允许新账号注册"
              onValueChange={(next) => void handleToggleRegistration(next)}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                overview.registrationEnabled
                  ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : "bg-rose-500/12 text-rose-600 dark:text-rose-400"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  overview.registrationEnabled ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />
              {overview.registrationEnabled ? "当前允许注册" : "当前已停止注册"}
            </span>
            <span className="rounded-full bg-default-500/10 px-2.5 py-1 text-[11px] text-default-500">
              管理员操作会记录审计日志
            </span>
          </div>
        </section>

        <section className="glass-card rounded-2xl border p-5 xl:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Activity size={15} className="text-primary" />
              最近审计事件
            </div>
            <span className="text-[11px] text-default-400">最近 10 条</span>
          </div>
          {overview.recentAudit.length === 0 ? (
            <div className="rounded-xl bg-default-500/[0.05] p-4 text-center text-xs text-default-500">
              暂无审计记录
            </div>
          ) : (
            <div className="space-y-1.5">
              {overview.recentAudit.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-default-500/[0.04] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-foreground">
                      {entry.action}
                    </div>
                    <div className="num mt-0.5 truncate text-[10px] text-default-400">
                      {entry.userEmail || entry.userDisplayName || "系统"}
                      {entry.detail ? ` · ${entry.detail}` : ""}
                    </div>
                  </div>
                  <span className="num shrink-0 text-[10px] text-default-400">
                    {formatShortDateTime(entry.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 用户管理                                                            */
/* ------------------------------------------------------------------ */

function UserDetailModal({
  detail,
  loading,
  onClose,
}: {
  detail: AdminUserDetail | null;
  loading: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      isOpen={Boolean(detail) || loading}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="4xl"
      scrollBehavior="inside"
      backdrop="blur"
      classNames={{ base: "glass-card border", header: "px-5 pb-2 pt-4", body: "px-5 py-3" }}
    >
      <ModalContent>
        {() =>
          loading || !detail ? (
            <ModalBody className="py-8">
              <LoadingBlock rows={6} />
            </ModalBody>
          ) : (
            <>
              <ModalHeader className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-indigo-500 text-sm font-semibold text-white">
                    {(detail.user.displayName || detail.user.email || "U").slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
                      {detail.user.displayName || "未设置显示名"}
                      {detail.user.isAdmin ? (
                        <span className="rounded-full bg-indigo-500/12 px-2 py-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-300">
                          管理员
                        </span>
                      ) : null}
                      {detail.user.banned ? (
                        <span className="rounded-full bg-rose-500/12 px-2 py-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400">
                          已封禁
                        </span>
                      ) : null}
                    </div>
                    <div className="num mt-0.5 text-[11px] font-normal text-default-500">
                      {detail.user.email} · {detail.user.id}
                    </div>
                  </div>
                </div>
              </ModalHeader>
              <ModalBody>
                {detail.user.banned ? (
                  <div className="mb-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] px-3.5 py-2.5 text-xs leading-5 text-rose-700 dark:text-rose-300">
                    封禁时间：{formatDateTime(detail.user.bannedAt)}
                    {detail.user.banReason ? ` · 原因：${detail.user.banReason}` : ""}
                  </div>
                ) : null}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { label: "创建时间", value: formatDateTime(detail.user.createdAt) },
                    { label: "最近更新", value: formatDateTime(detail.user.updatedAt) },
                    { label: "上传时间", value: formatDateTime(detail.user.dataUploadedAt) },
                    { label: "数据版本", value: `v${detail.user.dataRevision}` },
                    { label: "账号数", value: String(detail.user.accountCount) },
                    { label: "角色数", value: String(detail.user.roleCount) },
                    { label: "云端签到", value: detail.user.cloudEnabled ? "开启" : "关闭" },
                    { label: "托管同意", value: detail.user.consentGranted ? "已同意" : "未同意" },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl bg-default-500/[0.05] px-3 py-2.5">
                      <div className="text-[10px] text-default-400">{item.label}</div>
                      <div className="num mt-1 truncate text-xs font-semibold text-foreground" title={item.value}>
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4">
                  <div className="mb-2 text-xs font-semibold text-foreground">
                    云端账号摘要（{detail.accounts.length}）
                  </div>
                  {detail.accounts.length === 0 ? (
                    <div className="rounded-xl bg-default-500/[0.05] p-3 text-[11px] text-default-500">
                      未上传云端数据
                    </div>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {detail.accounts.map((account) => (
                        <div key={account.userId} className="rounded-xl bg-default-500/[0.05] px-3 py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-foreground">
                              {account.nickname || "未命名账号"}
                            </span>
                            <span className="num shrink-0 text-[10px] text-default-400">
                              {account.credentialStatus}
                            </span>
                          </div>
                          <div className="num mt-0.5 truncate text-[10px] text-default-400">
                            {account.userId} · 终末地 {account.games.endfield} · 方舟 {account.games.arknights}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <div className="mb-2 text-xs font-semibold text-foreground">
                    角色（{detail.roles.length}）
                  </div>
                  {detail.roles.length === 0 ? (
                    <div className="rounded-xl bg-default-500/[0.05] p-3 text-[11px] text-default-500">
                      暂无角色
                    </div>
                  ) : (
                    <div className="max-h-[220px] space-y-1.5 overflow-y-auto pr-1">
                      {detail.roles.map((role) => (
                        <div
                          key={role.key}
                          className="flex items-center justify-between gap-3 rounded-xl bg-default-500/[0.04] px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <GameBadge game={role.game} />
                            <span className="truncate text-xs font-medium text-foreground">
                              {role.nickname || role.roleId}
                            </span>
                            <span className="num shrink-0 text-[10px] text-default-400">
                              Lv.{role.level ?? "—"}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {role.cloudSign ? (
                              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">
                                定时开启
                              </span>
                            ) : null}
                            <StatusChip status={role.lastStatus ?? "never"} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <div className="mb-2 text-xs font-semibold text-foreground">最近签到任务</div>
                  {detail.runs.length === 0 ? (
                    <div className="rounded-xl bg-default-500/[0.05] p-3 text-[11px] text-default-500">
                      暂无签到记录
                    </div>
                  ) : (
                    <div className="max-h-[200px] space-y-1.5 overflow-y-auto pr-1">
                      {detail.runs.map((run) => (
                        <div
                          key={run.id}
                          className="flex items-center justify-between gap-3 rounded-xl bg-default-500/[0.04] px-3 py-2 text-[11px]"
                        >
                          <span className="num text-default-500">
                            {run.runDate} · {kindLabels[run.kind]}
                          </span>
                          <span className="num text-foreground">
                            成功 {run.succeeded} / 已签 {run.alreadySigned} / 失败 {run.failed}
                          </span>
                          <span className="text-default-500">{runStatusLabels[run.status]}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </ModalBody>
            </>
          )
        }
      </ModalContent>
    </Modal>
  );
}

function UsersTab({ refreshToken }: { refreshToken: number }) {
  const { user: currentUser } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const search = useDebouncedValue(searchInput.trim(), 320);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const limit = 20;
  const [data, setData] = useState<Paginated<PublicUser> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [banTarget, setBanTarget] = useState<PublicUser | null>(null);
  const [banReason, setBanReason] = useState("");
  const [banLoading, setBanLoading] = useState(false);
  const [unbanTarget, setUnbanTarget] = useState<PublicUser | null>(null);
  const [unbanLoading, setUnbanLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PublicUser | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.getAdminUsers({
        search: search || undefined,
        status: status || undefined,
        limit,
        offset: page * limit,
      });
      setData(result);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [search, status, page]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  useEffect(() => {
    setPage(0);
  }, [search, status]);

  const openDetail = async (userId: string) => {
    setDetailLoading(true);
    try {
      const result = await api.getAdminUser(userId);
      setDetail(result);
    } catch (err) {
      addToast({ title: "加载用户详情失败", description: formatApiError(err), color: "danger" });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleBan = async () => {
    if (!banTarget) return;
    setBanLoading(true);
    try {
      await api.banAdminUser(banTarget.id, banReason.trim() || undefined);
      addToast({
        title: `已封禁 ${banTarget.displayName || banTarget.email}`,
        description: "该用户的会话已全部失效，且不会参与定时签到。",
        color: "success",
      });
      setBanTarget(null);
      setBanReason("");
      await load();
    } catch (err) {
      addToast({ title: "封禁失败", description: formatApiError(err), color: "danger" });
    } finally {
      setBanLoading(false);
    }
  };

  const handleUnban = async () => {
    if (!unbanTarget) return;
    setUnbanLoading(true);
    try {
      await api.unbanAdminUser(unbanTarget.id);
      addToast({
        title: `已解封 ${unbanTarget.displayName || unbanTarget.email}`,
        description: "该用户可以重新登录并参与云端签到。",
        color: "success",
      });
      setUnbanTarget(null);
      await load();
    } catch (err) {
      addToast({ title: "解封失败", description: formatApiError(err), color: "danger" });
    } finally {
      setUnbanLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await api.deleteAdminUser(deleteTarget.id);
      addToast({
        title: `已删除账号 ${deleteTarget.displayName || deleteTarget.email}`,
        description: "该用户的云端数据、角色索引、签到记录与登录会话已全部删除。",
        color: "success",
      });
      setDeleteTarget(null);
      await load();
    } catch (err) {
      addToast({ title: "删除账号失败", description: formatApiError(err), color: "danger" });
    } finally {
      setDeleteLoading(false);
    }
  };

  const rows = data?.data ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.meta.total / limit)) : 1;
  const currentPage = Math.min(page, totalPages - 1);

  return (
    <div className="space-y-3">
      <section className="glass-card flex flex-wrap items-center gap-2.5 rounded-2xl border p-4">
        <Input
          aria-label="搜索用户"
          placeholder="搜索邮箱 / 显示名 / 用户 ID"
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
                className="text-default-400 hover:text-foreground"
              >
                <X size={14} />
              </button>
            ) : null
          }
          classNames={{
            base: "min-w-[240px] flex-1 sm:max-w-[360px]",
            inputWrapper: "h-9 min-h-9 border-default-200/80 bg-default-500/[0.04]",
            input: "text-sm",
          }}
        />
        <Select
          aria-label="按用户状态筛选"
          size="sm"
          variant="bordered"
          className="w-[128px]"
          classNames={SELECT_CLASSES}
          selectedKeys={[status || "all"]}
          onSelectionChange={(keys) => {
            const key = Array.from(keys as Set<string>)[0] ?? "all";
            setStatus(key === "all" ? "" : key);
          }}
        >
          <SelectItem key="all">全部用户</SelectItem>
          <SelectItem key="active">活跃</SelectItem>
          <SelectItem key="inactive">未激活</SelectItem>
          <SelectItem key="banned">已封禁</SelectItem>
          <SelectItem key="admin">管理员</SelectItem>
        </Select>
        {data ? (
          <span className="ml-auto text-xs text-default-400">共 {data.meta.total} 个用户</span>
        ) : null}
      </section>

      {error ? (
        <ErrorState error={error} title="加载用户列表失败" onRetry={() => void load()} />
      ) : null}

      <section className="glass-card overflow-hidden rounded-2xl border">
        {loading && !data ? (
          <div className="p-5">
            <LoadingBlock rows={6} />
          </div>
        ) : rows.length === 0 && !error ? (
          <EmptyState icon={UsersRound} title="没有匹配的用户" description="尝试调整搜索关键字或状态筛选。" />
        ) : (
          <div className="table-scroll">
            <Table aria-label="用户列表" removeWrapper classNames={TABLE_CLASSES}>
              <TableHeader>
                <TableColumn>用户</TableColumn>
                <TableColumn>状态</TableColumn>
                <TableColumn>数据</TableColumn>
                <TableColumn>创建 / 上传</TableColumn>
                <TableColumn>操作</TableColumn>
              </TableHeader>
              <TableBody items={rows}>
                {(row) => {
                  const meta = userStatusMeta(row);
                  const isSelf = row.id === currentUser?.id;
                  return (
                    <TableRow key={row.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-indigo-500 text-xs font-semibold text-white">
                            {(row.displayName || row.email || "U").slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-foreground">
                              {row.displayName || "未设置显示名"}
                              {isSelf ? (
                                <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                  我
                                </span>
                              ) : null}
                            </div>
                            <div className="num mt-0.5 truncate text-[11px] text-default-400">
                              {row.email}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${meta.className}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                          {meta.label}
                        </span>
                        {row.banned && row.banReason ? (
                          <Tooltip content={row.banReason} placement="top">
                            <div className="mt-1 max-w-[160px] cursor-help truncate text-[10px] text-rose-500">
                              {row.banReason}
                            </div>
                          </Tooltip>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="num text-xs font-medium text-foreground">
                          {row.accountCount} 账号 · {row.roleCount} 角色
                        </div>
                        <div className="num mt-0.5 text-[11px] text-default-400">
                          版本 v{row.dataRevision}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="num text-xs text-foreground">{formatShortDateTime(row.createdAt)}</div>
                        <div className="num mt-0.5 text-[11px] text-default-400">
                          上传 {row.dataUploadedAt ? formatShortDateTime(row.dataUploadedAt) : "—"}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="flat"
                            color="primary"
                            className="h-7 min-w-0 px-2 text-xs"
                            onPress={() => void openDetail(row.id)}
                          >
                            详情
                          </Button>
                          {row.banned ? (
                            <Button
                              size="sm"
                              variant="flat"
                              color="success"
                              className="h-7 min-w-0 px-2 text-xs"
                              startContent={<RotateCcw size={12} />}
                              isDisabled={isSelf}
                              onPress={() => setUnbanTarget(row)}
                            >
                              解封
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="flat"
                              color="warning"
                              className="h-7 min-w-0 px-2 text-xs"
                              startContent={<Ban size={12} />}
                              isDisabled={isSelf || row.isAdmin}
                              onPress={() => {
                                setBanReason("");
                                setBanTarget(row);
                              }}
                            >
                              封禁
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="flat"
                            color="danger"
                            className="h-7 min-w-0 px-2 text-xs"
                            startContent={<Trash2 size={12} />}
                            isDisabled={isSelf || row.isAdmin}
                            onPress={() => setDeleteTarget(row)}
                          >
                            删除
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                }}
              </TableBody>
            </Table>
          </div>
        )}

        {data && data.meta.total > limit ? (
          <div className="flex items-center justify-between gap-3 border-t hairline px-5 py-3.5">
            <span className="text-xs text-default-400">
              第 {data.meta.offset + 1}-{Math.min(data.meta.offset + data.meta.limit, data.meta.total)} 条 / 共{" "}
              {data.meta.total} 条
            </span>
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

      <UserDetailModal
        detail={detail}
        loading={detailLoading}
        onClose={() => {
          setDetail(null);
          setDetailLoading(false);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(banTarget)}
        title={`封禁 ${banTarget?.displayName || banTarget?.email || "用户"}？`}
        description="封禁后该用户的所有登录会话立即失效，无法重新登录、上传数据或参与定时签到；历史数据保留。"
        confirmLabel="确认封禁"
        tone="warning"
        loading={banLoading}
        onConfirm={() => void handleBan()}
        onClose={() => setBanTarget(null)}
      >
        <Textarea
          aria-label="封禁原因"
          label="封禁原因（可选）"
          labelPlacement="outside"
          placeholder="例如：滥用接口、异常数据"
          value={banReason}
          onValueChange={setBanReason}
          minRows={2}
          maxLength={200}
          variant="bordered"
          classNames={{
            inputWrapper: "border-default-200/80 bg-default-500/[0.04]",
            input: "text-sm",
          }}
        />
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={Boolean(unbanTarget)}
        title={`解封 ${unbanTarget?.displayName || unbanTarget?.email || "用户"}？`}
        description="解封后该用户可以重新登录，并恢复参与云端定时签到。"
        confirmLabel="确认解封"
        tone="success"
        loading={unbanLoading}
        onConfirm={() => void handleUnban()}
        onClose={() => setUnbanTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={`永久删除账号 ${deleteTarget?.displayName || deleteTarget?.email || ""}？`}
        description={
          <div className="space-y-2">
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.08] p-3 text-xs leading-5 text-rose-700 dark:text-rose-300">
              此操作不可恢复：将同时删除该用户的云端凭据文件、角色索引、全部签到记录、会话与审计日志。
            </div>
            <div className="num text-xs text-default-500">
              用户 ID：{deleteTarget?.id ?? "—"} · 邮箱：{deleteTarget?.email ?? "—"}
            </div>
          </div>
        }
        confirmLabel="永久删除"
        tone="danger"
        loading={deleteLoading}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 角色监管                                                            */
/* ------------------------------------------------------------------ */

function RolesTab({ refreshToken }: { refreshToken: number }) {
  const [searchInput, setSearchInput] = useState("");
  const search = useDebouncedValue(searchInput.trim(), 320);
  const [game, setGame] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const limit = 50;
  const [data, setData] = useState<Paginated<AdminRoleRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.getAdminRoles({
        search: search || undefined,
        game: game || undefined,
        status: status || undefined,
        limit,
        offset: page * limit,
      });
      setData(result);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [search, game, status, page]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  useEffect(() => {
    setPage(0);
  }, [search, game, status]);

  const rows = data?.data ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.meta.total / limit)) : 1;
  const currentPage = Math.min(page, totalPages - 1);

  return (
    <div className="space-y-3">
      <section className="glass-card flex flex-wrap items-center gap-2.5 rounded-2xl border p-4">
        <Input
          aria-label="搜索角色"
          placeholder="搜索角色名 / roleId / 账号 / 邮箱"
          value={searchInput}
          onValueChange={setSearchInput}
          size="sm"
          variant="bordered"
          startContent={<Search size={15} className="text-default-400" />}
          classNames={{
            base: "min-w-[240px] flex-1 sm:max-w-[360px]",
            inputWrapper: "h-9 min-h-9 border-default-200/80 bg-default-500/[0.04]",
            input: "text-sm",
          }}
        />
        <Select
          aria-label="按游戏筛选"
          size="sm"
          variant="bordered"
          className="w-[124px]"
          classNames={SELECT_CLASSES}
          selectedKeys={[game || "all"]}
          onSelectionChange={(keys) => {
            const key = Array.from(keys as Set<string>)[0] ?? "all";
            setGame(key === "all" ? "" : key);
          }}
        >
          <SelectItem key="all">全部游戏</SelectItem>
          <SelectItem key="endfield">{gameLabels.endfield}</SelectItem>
          <SelectItem key="arknights">{gameLabels.arknights}</SelectItem>
        </Select>
        <Select
          aria-label="按最近状态筛选"
          size="sm"
          variant="bordered"
          className="w-[124px]"
          classNames={SELECT_CLASSES}
          selectedKeys={[status || "all"]}
          onSelectionChange={(keys) => {
            const key = Array.from(keys as Set<string>)[0] ?? "all";
            setStatus(key === "all" ? "" : key);
          }}
        >
          <SelectItem key="all">全部状态</SelectItem>
          <SelectItem key="failed">{roleStatusLabels.failed}</SelectItem>
          <SelectItem key="success">{roleStatusLabels.success}</SelectItem>
          <SelectItem key="already_signed">{roleStatusLabels.already_signed}</SelectItem>
          <SelectItem key="never">{roleStatusLabels.never}</SelectItem>
        </Select>
        {data ? (
          <span className="ml-auto text-xs text-default-400">共 {data.meta.total} 个角色</span>
        ) : null}
      </section>

      {error ? (
        <ErrorState error={error} title="加载角色列表失败" onRetry={() => void load()} />
      ) : null}

      <section className="glass-card overflow-hidden rounded-2xl border">
        {loading && !data ? (
          <div className="p-5">
            <LoadingBlock rows={6} />
          </div>
        ) : rows.length === 0 && !error ? (
          <EmptyState icon={Database} title="没有匹配的角色" description="尝试调整搜索或筛选条件。" />
        ) : (
          <div className="table-scroll">
            <Table aria-label="全部角色" removeWrapper classNames={TABLE_CLASSES}>
              <TableHeader>
                <TableColumn>所属用户</TableColumn>
                <TableColumn>角色</TableColumn>
                <TableColumn>游戏</TableColumn>
                <TableColumn>账号 / 服务器</TableColumn>
                <TableColumn>定时签到</TableColumn>
                <TableColumn>最近状态</TableColumn>
                <TableColumn>最近签到</TableColumn>
                <TableColumn>错误信息</TableColumn>
              </TableHeader>
              <TableBody items={rows}>
                {(row) => (
                  <TableRow key={`${row.userId}-${row.key}`}>
                    <TableCell>
                      <div className="max-w-[180px] truncate text-xs font-medium text-foreground">
                        {row.userDisplayName || "未命名"}
                      </div>
                      <div className="num mt-0.5 max-w-[180px] truncate text-[11px] text-default-400">
                        {row.userEmail ?? row.userId}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="max-w-[160px] truncate text-sm font-semibold text-foreground">
                        {row.nickname || "未命名角色"}
                      </div>
                      <div className="num mt-0.5 max-w-[160px] truncate text-[11px] text-default-400">
                        ID {row.roleId}
                      </div>
                    </TableCell>
                    <TableCell>
                      <GameBadge game={row.game} />
                    </TableCell>
                    <TableCell>
                      <div className="max-w-[140px] truncate text-xs text-foreground" title={row.accountUserId}>
                        {row.accountUserId}
                      </div>
                      <div className="mt-0.5 text-[11px] text-default-400">
                        服务器 {row.serverId || "—"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          row.cloudSign
                            ? "bg-primary/10 text-primary"
                            : "bg-default-500/10 text-default-500"
                        }`}
                      >
                        {row.cloudSign ? "已启用" : "未启用"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <StatusChip status={row.lastStatus ?? "never"} />
                    </TableCell>
                    <TableCell>
                      <div className="num text-xs text-foreground">
                        {formatShortDateTime(row.lastCheckedAt)}
                      </div>
                      <div className="num mt-0.5 text-[11px] text-default-400">
                        {row.lastRunDate ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell>
                      {row.lastError ? (
                        <Tooltip content={row.lastError} placement="top">
                          <div className="max-w-[180px] cursor-help truncate text-[11px] text-rose-600 dark:text-rose-400">
                            {row.lastError}
                          </div>
                        </Tooltip>
                      ) : (
                        <span className="text-[11px] text-default-300">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}

        {data && data.meta.total > limit ? (
          <div className="flex items-center justify-between gap-3 border-t hairline px-5 py-3.5">
            <span className="text-xs text-default-400">
              第 {data.meta.offset + 1}-{Math.min(data.meta.offset + data.meta.limit, data.meta.total)} 条 / 共{" "}
              {data.meta.total} 条
            </span>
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

/* ------------------------------------------------------------------ */
/* 签到记录监管                                                        */
/* ------------------------------------------------------------------ */

function RunDetailModal({
  detail,
  onClose,
}: {
  detail: AdminRunDetailResponse | null;
  onClose: () => void;
}) {
  return (
    <Modal
      isOpen={Boolean(detail)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="4xl"
      scrollBehavior="inside"
      backdrop="blur"
      classNames={{ base: "glass-card border", header: "px-5 pb-2 pt-4", body: "px-5 py-3" }}
    >
      <ModalContent>
        {() =>
          detail ? (
            <>
              <ModalHeader className="flex flex-col gap-1">
                <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
                  签到任务 {detail.run.id.slice(0, 16)}…
                  <span className="rounded-full bg-default-500/10 px-2 py-0.5 text-[10px] font-medium text-default-500">
                    {kindLabels[detail.run.kind]} · {runStatusLabels[detail.run.status]}
                  </span>
                </div>
                <div className="num text-[11px] font-normal text-default-500">
                  {detail.user.email || detail.user.id} · {detail.run.runDate} · 开始{" "}
                  {formatDateTime(detail.run.startedAt)} · 耗时 {formatDuration(detail.run.durationMs)}
                </div>
              </ModalHeader>
              <ModalBody>
                <div className="mb-3 grid grid-cols-4 gap-2">
                  {[
                    { label: "总数", value: detail.run.total },
                    { label: "成功", value: detail.run.succeeded },
                    { label: "已签到", value: detail.run.alreadySigned },
                    { label: "失败", value: detail.run.failed },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl bg-default-500/[0.05] px-3 py-2 text-center">
                      <div className="num text-lg font-semibold text-foreground">{item.value}</div>
                      <div className="text-[10px] text-default-400">{item.label}</div>
                    </div>
                  ))}
                </div>
                {detail.run.error ? (
                  <div className="mb-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {detail.run.error}
                  </div>
                ) : null}
                <div className="space-y-1.5">
                  {detail.items.map((item) => (
                    <div
                      key={item.roleKey}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-default-500/[0.04] px-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <GameBadge game={item.game} />
                        <span className="truncate text-xs font-semibold text-foreground">
                          {item.nickname || item.roleId}
                        </span>
                        <span className="num shrink-0 text-[10px] text-default-400">
                          {item.accountUserId}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {item.credentialRefreshed ? (
                          <span className="rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] text-sky-600 dark:text-sky-300">
                            已刷新凭据
                          </span>
                        ) : null}
                        <span className="num text-[10px] text-default-400">
                          {item.code !== null ? `code ${item.code}` : "—"} · {formatDuration(item.durationMs)}
                        </span>
                        <StatusChip status={item.status} />
                      </div>
                      {item.message ? (
                        <div className="w-full truncate text-[11px] text-default-500" title={item.message}>
                          {item.message}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </ModalBody>
            </>
          ) : null
        }
      </ModalContent>
    </Modal>
  );
}

function RunsTab({ refreshToken }: { refreshToken: number }) {
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const limit = 20;
  const [data, setData] = useState<Paginated<AdminRunRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [detail, setDetail] = useState<AdminRunDetailResponse | null>(null);
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.getAdminCheckins({
        kind: kind || undefined,
        status: status || undefined,
        limit,
        offset: page * limit,
      });
      setData(result);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [kind, status, page]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  useEffect(() => {
    setPage(0);
  }, [kind, status]);

  const openDetail = async (runId: string) => {
    setDetailLoadingId(runId);
    try {
      const result = await api.getAdminCheckin(runId);
      setDetail(result);
    } catch (err) {
      addToast({ title: "加载任务详情失败", description: formatApiError(err), color: "danger" });
    } finally {
      setDetailLoadingId(null);
    }
  };

  const rows = data?.data ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.meta.total / limit)) : 1;
  const currentPage = Math.min(page, totalPages - 1);

  return (
    <div className="space-y-3">
      <section className="glass-card flex flex-wrap items-center gap-2.5 rounded-2xl border p-4">
        <Select
          aria-label="按任务类型筛选"
          size="sm"
          variant="bordered"
          className="w-[124px]"
          classNames={SELECT_CLASSES}
          selectedKeys={[kind || "all"]}
          onSelectionChange={(keys) => {
            const key = Array.from(keys as Set<string>)[0] ?? "all";
            setKind(key === "all" ? "" : key);
          }}
        >
          <SelectItem key="all">全部类型</SelectItem>
          <SelectItem key="schedule">{kindLabels.schedule}</SelectItem>
          <SelectItem key="retry">{kindLabels.retry}</SelectItem>
          <SelectItem key="manual">{kindLabels.manual}</SelectItem>
        </Select>
        <Select
          aria-label="按任务状态筛选"
          size="sm"
          variant="bordered"
          className="w-[132px]"
          classNames={SELECT_CLASSES}
          selectedKeys={[status || "all"]}
          onSelectionChange={(keys) => {
            const key = Array.from(keys as Set<string>)[0] ?? "all";
            setStatus(key === "all" ? "" : key);
          }}
        >
          <SelectItem key="all">全部状态</SelectItem>
          <SelectItem key="running">{runStatusLabels.running}</SelectItem>
          <SelectItem key="completed">{runStatusLabels.completed}</SelectItem>
          <SelectItem key="failed">{runStatusLabels.failed}</SelectItem>
          <SelectItem key="skipped">{runStatusLabels.skipped}</SelectItem>
        </Select>
        {data ? (
          <span className="ml-auto text-xs text-default-400">共 {data.meta.total} 条任务</span>
        ) : null}
      </section>

      {error ? (
        <ErrorState error={error} title="加载签到记录失败" onRetry={() => void load()} />
      ) : null}

      <section className="glass-card overflow-hidden rounded-2xl border">
        {loading && !data ? (
          <div className="p-5">
            <LoadingBlock rows={6} />
          </div>
        ) : rows.length === 0 && !error ? (
          <EmptyState icon={History} title="没有匹配的签到任务" description="尝试调整筛选条件。" />
        ) : (
          <div className="table-scroll">
            <Table aria-label="全部签到记录" removeWrapper classNames={TABLE_CLASSES}>
              <TableHeader>
                <TableColumn>所属用户</TableColumn>
                <TableColumn>任务</TableColumn>
                <TableColumn>日期</TableColumn>
                <TableColumn>状态</TableColumn>
                <TableColumn>结果</TableColumn>
                <TableColumn>耗时</TableColumn>
                <TableColumn>操作</TableColumn>
              </TableHeader>
              <TableBody items={rows}>
                {(row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="max-w-[180px] truncate text-xs font-medium text-foreground">
                        {row.userDisplayName || "未命名"}
                      </div>
                      <div className="num mt-0.5 max-w-[180px] truncate text-[11px] text-default-400">
                        {row.userEmail ?? row.userId}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-medium text-foreground">{kindLabels[row.kind]}</div>
                      <div className="num mt-0.5 text-[10px] text-default-400">{row.id.slice(0, 14)}…</div>
                    </TableCell>
                    <TableCell>
                      <div className="num text-xs text-foreground">{row.runDate}</div>
                      <div className="num mt-0.5 text-[10px] text-default-400">
                        {formatShortDateTime(row.startedAt)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusChip status={row.status} />
                    </TableCell>
                    <TableCell>
                      <div className="num text-xs text-foreground">
                        {row.succeeded} / {row.alreadySigned} / {row.failed}
                      </div>
                      <div className="text-[10px] text-default-400">
                        成功 / 已签 / 失败（共 {row.total}）
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="num text-xs text-default-500">{formatDuration(row.durationMs)}</span>
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="flat"
                        color="primary"
                        className="h-7 min-w-0 px-2 text-xs"
                        isLoading={detailLoadingId === row.id}
                        onPress={() => void openDetail(row.id)}
                      >
                        详情
                      </Button>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}

        {data && data.meta.total > limit ? (
          <div className="flex items-center justify-between gap-3 border-t hairline px-5 py-3.5">
            <span className="text-xs text-default-400">
              第 {data.meta.offset + 1}-{Math.min(data.meta.offset + data.meta.limit, data.meta.total)} 条 / 共{" "}
              {data.meta.total} 条
            </span>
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

      <RunDetailModal detail={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 审计日志                                                            */
/* ------------------------------------------------------------------ */

function AuditTab({ refreshToken }: { refreshToken: number }) {
  const [actionInput, setActionInput] = useState("");
  const action = useDebouncedValue(actionInput.trim(), 320);
  const [page, setPage] = useState(0);
  const limit = 50;
  const [data, setData] = useState<Paginated<AdminAuditEntry> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.getAdminAudit({
        action: action || undefined,
        limit,
        offset: page * limit,
      });
      setData(result);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [action, page]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  useEffect(() => {
    setPage(0);
  }, [action]);

  const rows = data?.data ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.meta.total / limit)) : 1;
  const currentPage = Math.min(page, totalPages - 1);

  return (
    <div className="space-y-3">
      <section className="glass-card flex flex-wrap items-center gap-2.5 rounded-2xl border p-4">
        <Input
          aria-label="搜索审计动作"
          placeholder="按动作筛选，例如 admin. / auth.login / data.upload"
          value={actionInput}
          onValueChange={setActionInput}
          size="sm"
          variant="bordered"
          startContent={<Search size={15} className="text-default-400" />}
          classNames={{
            base: "min-w-[260px] flex-1 sm:max-w-[420px]",
            inputWrapper: "h-9 min-h-9 border-default-200/80 bg-default-500/[0.04]",
            input: "text-sm",
          }}
        />
        {data ? (
          <span className="ml-auto text-xs text-default-400">共 {data.meta.total} 条日志</span>
        ) : null}
      </section>

      {error ? (
        <ErrorState error={error} title="加载审计日志失败" onRetry={() => void load()} />
      ) : null}

      <section className="glass-card overflow-hidden rounded-2xl border">
        {loading && !data ? (
          <div className="p-5">
            <LoadingBlock rows={6} />
          </div>
        ) : rows.length === 0 && !error ? (
          <EmptyState icon={ShieldCheck} title="没有审计日志" description="尝试调整筛选条件。" />
        ) : (
          <div className="table-scroll">
            <Table aria-label="审计日志" removeWrapper classNames={TABLE_CLASSES}>
              <TableHeader>
                <TableColumn>时间</TableColumn>
                <TableColumn>用户</TableColumn>
                <TableColumn>动作</TableColumn>
                <TableColumn>详情</TableColumn>
              </TableHeader>
              <TableBody items={rows}>
                {(row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <span className="num whitespace-nowrap text-xs text-foreground">
                        {formatDateTime(row.createdAt)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="max-w-[180px] truncate text-xs font-medium text-foreground">
                        {row.userDisplayName || "系统"}
                      </div>
                      <div className="num mt-0.5 max-w-[180px] truncate text-[11px] text-default-400">
                        {row.userEmail || row.userId || "—"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                        {row.action}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Tooltip content={row.detail ?? "—"} placement="top">
                        <div className="max-w-[360px] cursor-help truncate text-[11px] text-default-500">
                          {row.detail ?? "—"}
                        </div>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}

        {data && data.meta.total > limit ? (
          <div className="flex items-center justify-between gap-3 border-t hairline px-5 py-3.5">
            <span className="text-xs text-default-400">
              第 {data.meta.offset + 1}-{Math.min(data.meta.offset + data.meta.limit, data.meta.total)} 条 / 共{" "}
              {data.meta.total} 条
            </span>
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

/* ------------------------------------------------------------------ */
/* 管理后台页面                                                        */
/* ------------------------------------------------------------------ */

type AdminTab = "overview" | "users" | "roles" | "runs" | "audit";

export function AdminPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [refreshToken, setRefreshToken] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setUpdatedAt(new Date());
  }, [refreshToken]);

  if (!user?.isAdmin) {
    return <Navigate to="/" replace />;
  }

  const tabContent = useMemo(() => {
    switch (tab) {
      case "overview":
        return <OverviewTab refreshToken={refreshToken} />;
      case "users":
        return <UsersTab refreshToken={refreshToken} />;
      case "roles":
        return <RolesTab refreshToken={refreshToken} />;
      case "runs":
        return <RunsTab refreshToken={refreshToken} />;
      case "audit":
        return <AuditTab refreshToken={refreshToken} />;
      default:
        return null;
    }
  }, [tab, refreshToken]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin"
        title="管理后台"
        description="监管全部用户数据、封禁或删除账号，并控制新账号注册开关"
        updatedAt={updatedAt}
        actions={
          <Button
            size="sm"
            variant="bordered"
            className="border-default-200/80 bg-default-500/[0.04] font-medium"
            startContent={<RefreshCw size={14} />}
            onPress={() => setRefreshToken((v) => v + 1)}
          >
            刷新
          </Button>
        }
      />

      <div className="flex items-start gap-3 rounded-2xl border border-indigo-500/20 bg-indigo-500/[0.06] p-4">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-300">
          <ShieldAlert size={16} />
        </span>
        <div className="text-xs leading-5 text-indigo-900/80 dark:text-indigo-100/80">
          你正在以管理员身份操作。封禁会立即使目标用户全部会话失效并停止其定时签到；删除账号将永久清除其云端凭据与全部记录，且不可恢复。所有管理操作都会写入审计日志。
        </div>
      </div>

      <section className="glass-card rounded-2xl border p-2">
        <Tabs
          aria-label="管理后台导航"
          variant="solid"
          color="primary"
          selectedKey={tab}
          onSelectionChange={(key) => {
            setTab(key as AdminTab);
            scrollRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          classNames={{
            base: "w-full",
            tabList: "w-full gap-1 rounded-xl bg-transparent p-1",
            tab: "h-9 px-3 text-xs font-medium sm:px-4 sm:text-sm",
            cursor: "rounded-lg",
            panel: "hidden",
          }}
        >
          <Tab
            key="overview"
            title={
              <span className="flex items-center gap-1.5">
                <Activity size={14} /> 总览
              </span>
            }
          />
          <Tab
            key="users"
            title={
              <span className="flex items-center gap-1.5">
                <UsersRound size={14} /> 用户管理
              </span>
            }
          />
          <Tab
            key="roles"
            title={
              <span className="flex items-center gap-1.5">
                <Database size={14} /> 角色监管
              </span>
            }
          />
          <Tab
            key="runs"
            title={
              <span className="flex items-center gap-1.5">
                <History size={14} /> 签到记录
              </span>
            }
          />
          <Tab
            key="audit"
            title={
              <span className="flex items-center gap-1.5">
                <ShieldCheck size={14} /> 审计日志
              </span>
            }
          />
        </Tabs>
      </section>

      <div ref={scrollRef}>{tabContent}</div>
    </div>
  );
}

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import BoltRoundedIcon from "@mui/icons-material/BoltRounded";
import CloudUploadRoundedIcon from "@mui/icons-material/CloudUploadRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState, ErrorAlert, LastUpdated, LoadingBlock } from "../components/StateViews";
import { StatusChip } from "../components/StatusChip";
import { formatDateTime, gameLabels, kindLabels } from "../format";
import type { Game, OverviewResponse, RoleStats, RunDetailResponse } from "../types";

interface SnackState {
  open: boolean;
  message: string;
  severity: "success" | "error" | "info" | "warning";
}

function StatTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "default" | "success" | "error" | "warning" | "info";
}) {
  const color =
    value === 0 || !tone || tone === "default" ? "text.primary" : `${tone}.main`;
  return (
    <Paper variant="outlined" sx={{ px: 1.75, py: 1.25, minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" noWrap component="div">
        {label}
      </Typography>
      <Typography
        component="div"
        sx={{ fontSize: "1.5rem", fontWeight: 700, lineHeight: 1.25, color, fontVariantNumeric: "tabular-nums" }}
      >
        {value}
      </Typography>
    </Paper>
  );
}

function todayProgressLabel(stats: RoleStats): string {
  if (stats.cloudSignEnabled === 0) return "未启用任何角色的云端签到";
  if (stats.pendingToday === 0) return "所有已启用角色今日均已执行";
  return `还有 ${stats.pendingToday} 个已启用角色今日尚未执行`;
}

export function OverviewPage() {
  const navigate = useNavigate();
  const { user, setUser } = useAuth();

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [manualBusy, setManualBusy] = useState(false);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [activeDetail, setActiveDetail] = useState<RunDetailResponse | null>(null);
  const [snack, setSnack] = useState<SnackState>({
    open: false,
    message: "",
    severity: "info",
  });

  const notify = useCallback((message: string, severity: SnackState["severity"]) => {
    setSnack({ open: true, message, severity });
  }, []);

  const load = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      try {
        const data = await api.getOverview();
        setOverview(data);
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
  const canManualCheckin = Boolean(hasData && overview && overview.roles.total > 0 && !activeRunId);

  const manualDisabledReason = useMemo(() => {
    if (!hasData) return "请先在 EndProtocol 客户端上传数据并同意托管";
    if (!overview) return "正在加载数据";
    if (overview.roles.total === 0) return "云端没有可签到的角色";
    if (activeRunId) return "已有签到任务正在执行，请等待完成";
    return "";
  }, [hasData, overview, activeRunId]);

  const handleManualCheckin = async () => {
    setManualBusy(true);
    try {
      const result = await api.createCheckin();
      setConfirmOpen(false);
      notify(`已创建手动签到任务，共 ${result.run.total} 个角色`, "success");
      await load(false);
    } catch (err) {
      setConfirmOpen(false);
      notify(formatApiError(err), "error");
      await load(false);
    } finally {
      setManualBusy(false);
    }
  };

  const handleCloudToggle = async (cloudEnabled: boolean) => {
    setToggleBusy(true);
    try {
      const result = await api.updateMe({ cloudEnabled });
      setUser(result.user);
      setOverview((current) => (current ? { ...current, user: result.user } : current));
      notify(cloudEnabled ? "已开启每日云端定时签到" : "已关闭每日云端定时签到", "success");
    } catch (err) {
      notify(formatApiError(err), "error");
    } finally {
      setToggleBusy(false);
    }
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === "Enter" && canManualCheckin && !confirmOpen) {
        event.preventDefault();
        setConfirmOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [canManualCheckin, confirmOpen]);

  const progress = useMemo(() => {
    if (!overview?.activeRun) return null;
    const run = activeDetail?.run ?? overview.activeRun;
    const items = activeDetail?.items ?? [];
    const done = Math.min(run.total, items.length || run.succeeded + run.alreadySigned + run.failed);
    const percent = run.total > 0 ? Math.min(100, Math.round((done / run.total) * 100)) : 0;
    return { run, items, done, percent };
  }, [overview, activeDetail]);

  const latestRun = overview?.latestRun ?? null;
  const today = overview?.today;
  const stats = overview?.roles;

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "flex-start", sm: "flex-end" }}
        spacing={1.5}
      >
        <Box>
          <Typography variant="h1" component="h1">
            总览
          </Typography>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2" color="text.secondary">
              今日签到状态、定时任务与一键手动签到
            </Typography>
            <LastUpdated at={updatedAt} />
          </Stack>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <Tooltip title="刷新数据">
            <span>
              <Button
                variant="outlined"
                color="inherit"
                size="small"
                startIcon={<RefreshRoundedIcon />}
                onClick={() => void load(false)}
                disabled={loading}
              >
                刷新
              </Button>
            </span>
          </Tooltip>
          <Tooltip title={manualDisabledReason || "立即为全部角色执行签到（Ctrl + Enter）"}>
            <span>
              <Button
                variant="contained"
                size="small"
                startIcon={
                  manualBusy ? <CircularProgress size={15} color="inherit" /> : <BoltRoundedIcon />
                }
                disabled={!canManualCheckin || manualBusy}
                onClick={() => setConfirmOpen(true)}
              >
                一键签到全部角色
              </Button>
            </span>
          </Tooltip>
        </Stack>
      </Stack>

      {error ? (
        <ErrorAlert
          error={error}
          title={overview ? "刷新数据失败" : "加载总览失败"}
          onRetry={() => void load(!overview)}
        />
      ) : null}

      {overview && !overview.user.consentGranted ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => navigate("/data")}>
              查看托管状态
            </Button>
          }
        >
          尚未同意云端数据托管，无法执行云端签到。请在 EndProtocol 客户端中同意托管并上传数据。
        </Alert>
      ) : null}

      {overview &&
      overview.user.consentGranted &&
      overview.user.consentVersion &&
      overview.requiredConsentVersion &&
      overview.user.consentVersion !== overview.requiredConsentVersion ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => navigate("/data")}>
              查看托管状态
            </Button>
          }
        >
          云端托管条款已更新（当前版本 {overview.requiredConsentVersion}），请在 EndProtocol 客户端中重新上传数据以确认最新条款。
        </Alert>
      ) : null}

      {loading && !overview ? <LoadingBlock rows={5} /> : null}

      {overview && progress ? (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            justifyContent="space-between"
            spacing={1}
            sx={{ mb: 1.25 }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="h2" component="h2">
                正在执行签到
              </Typography>
              <StatusChip status="running" />
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="body2" color="text.secondary">
                {kindLabels[progress.run.kind]}任务 · 开始于 {formatDateTime(progress.run.startedAt)}
              </Typography>
              <Button size="small" onClick={() => navigate(`/runs?open=${progress.run.id}`)}>
                查看详情
              </Button>
            </Stack>
          </Stack>
          <LinearProgress variant="determinate" value={progress.percent} sx={{ height: 6, borderRadius: 3 }} />
          <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
            <Typography variant="body2">
              进度 {progress.done}/{progress.run.total}
            </Typography>
            <Typography variant="body2" color="success.main">
              成功 {progress.run.succeeded}
            </Typography>
            <Typography variant="body2" color="secondary.main">
              已签到 {progress.run.alreadySigned}
            </Typography>
            <Typography variant="body2" color={progress.run.failed > 0 ? "error.main" : "text.secondary"}>
              失败 {progress.run.failed}
            </Typography>
          </Stack>
          {progress.items.length > 0 ? (
            <Stack spacing={0.5} sx={{ mt: 1.5 }}>
              {progress.items.slice(-6).reverse().map((item) => (
                <Stack
                  key={item.roleKey}
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  flexWrap="wrap"
                  useFlexGap
                >
                  <StatusChip status={item.status} />
                  <Typography variant="body2">
                    {item.nickname || item.roleId}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {gameLabels[item.game]} · {item.accountUserId}
                  </Typography>
                  {item.message ? (
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: 360 }}>
                      {item.message}
                    </Typography>
                  ) : null}
                </Stack>
              ))}
            </Stack>
          ) : null}
        </Paper>
      ) : null}

      {overview && !hasData ? (
        <Paper variant="outlined">
          <EmptyState
            icon={<CloudUploadRoundedIcon sx={{ fontSize: 42 }} />}
            title="尚未上传云端数据"
            description="请在 EndProtocol 客户端中登录云服务、同意托管并上传账号数据；上传完成后即可在这里一键签到全部角色，并开启每日 08:00 定时签到。"
            action={
              <Button variant="contained" startIcon={<CloudUploadRoundedIcon />} onClick={() => navigate("/data")}>
                查看托管状态
              </Button>
            }
          />
        </Paper>
      ) : null}

      {overview && stats && (stats.total > 0 || hasData) ? (
        <Box
          sx={{
            display: "grid",
            gap: 1.25,
            gridTemplateColumns: {
              xs: "repeat(2, minmax(0, 1fr))",
              sm: "repeat(3, minmax(0, 1fr))",
              lg: "repeat(6, minmax(0, 1fr))",
            },
          }}
        >
          <StatTile label="角色总数" value={stats.total} />
          <StatTile label="已启用定时签到" value={stats.cloudSignEnabled} tone="info" />
          <StatTile label="今日待签到" value={stats.pendingToday} tone="warning" />
          <StatTile label="最近成功" value={stats.success} tone="success" />
          <StatTile label="最近已签到" value={stats.alreadySigned} tone="info" />
          <StatTile label="最近失败" value={stats.failed} tone="error" />
        </Box>
      ) : null}

      {overview && stats && (stats.total > 0 || hasData) ? (
        <Box
          sx={{
            display: "grid",
            gap: 2,
            gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.15fr) minmax(0, 1fr)" },
          }}
        >
          <Card variant="outlined">
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{ px: 2, pt: 1.75, pb: 1 }}
            >
              <Box>
                <Typography variant="h2" component="h2">
                  今日定时签到
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {today?.date ?? "—"} · Asia/Shanghai (UTC+8)
                </Typography>
              </Box>
              <Tooltip
                title={
                  hasData
                    ? "开启后每日 08:00 自动签到已启用的角色，失败的在 16:00 重试一次"
                    : "请在 EndProtocol 客户端上传云端数据后才能开启定时签到"
                }
              >
                <span>
                  <FormControlLabel
                    sx={{ mr: 0 }}
                    control={
                      <Switch
                        size="small"
                        checked={Boolean(overview.user.cloudEnabled)}
                        disabled={!hasData || toggleBusy}
                        onChange={(event) => void handleCloudToggle(event.target.checked)}
                        inputProps={{ "aria-label": "云端每日定时签到" }}
                      />
                    }
                    label={
                      <Typography variant="body2">
                        {overview.user.cloudEnabled ? "已开启" : "已关闭"}
                      </Typography>
                    }
                  />
                </span>
              </Tooltip>
            </Stack>
            <Divider />
            <Box sx={{ p: 2 }}>
              {!overview.user.cloudEnabled && hasData ? (
                <Alert severity="info" sx={{ mb: 1.5 }}>
                  定时自动签到当前已关闭，手动一键签到仍可使用。
                </Alert>
              ) : null}
              <Box
                sx={{
                  display: "grid",
                  gap: 1.25,
                  gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                }}
              >
                {[
                  {
                    key: "primary",
                    title: `主签到 ${overview.schedule.primaryClock}`,
                    nextAt: overview.schedule.nextPrimaryAt,
                    run: today?.primaryRun ?? null,
                    hint: "为所有已启用定时签到的角色执行签到",
                  },
                  {
                    key: "retry",
                    title: `失败重试 ${overview.schedule.retryClock}`,
                    nextAt: overview.schedule.nextRetryAt,
                    run: today?.retryRun ?? null,
                    hint: "仅重试今日主签到失败的角色一次",
                  },
                ].map((slot) => (
                  <Paper key={slot.key} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                      <Typography variant="h3" component="h3">
                        {slot.title}
                      </Typography>
                      {slot.run ? <StatusChip status={slot.run.status} /> : null}
                    </Stack>
                    <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
                      {slot.hint}
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 1 }}>
                      下次执行：{formatDateTime(slot.nextAt)}
                    </Typography>
                    {slot.run ? (
                      <Stack spacing={0.5} sx={{ mt: 0.75 }}>
                        <Typography variant="body2" color="text.secondary">
                          今日记录：{kindLabels[slot.run.kind]} · 成功 {slot.run.succeeded} · 已签{" "}
                          {slot.run.alreadySigned} · 失败 {slot.run.failed} / 共 {slot.run.total}
                        </Typography>
                        {slot.run.error ? (
                          <Typography variant="caption" color="error.main" component="p">
                            {slot.run.error}
                          </Typography>
                        ) : null}
                        <Box>
                          <Button size="small" onClick={() => navigate(`/runs?open=${slot.run?.id}`)}>
                            查看任务详情
                          </Button>
                        </Box>
                      </Stack>
                    ) : (
                      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.75 }}>
                        今日尚未触发（{slot.key === "retry" ? "无失败角色时不会创建任务" : "开启定时签到后自动运行"}）
                      </Typography>
                    )}
                  </Paper>
                ))}
              </Box>
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>
                {todayProgressLabel(stats)}
              </Typography>
            </Box>
          </Card>

          <Card variant="outlined">
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{ px: 2, pt: 1.75, pb: 1 }}
            >
              <Typography variant="h2" component="h2">
                角色签到概览
              </Typography>
              <Button size="small" onClick={() => navigate("/roles")}>
                管理角色
              </Button>
            </Stack>
            <Divider />
            <TableContainer>
              <Table aria-label="按游戏统计角色签到状态">
                <TableHead>
                  <TableRow>
                    <TableCell>游戏</TableCell>
                    <TableCell align="right">角色</TableCell>
                    <TableCell align="right">已启用</TableCell>
                    <TableCell align="right">成功</TableCell>
                    <TableCell align="right">已签到</TableCell>
                    <TableCell align="right">失败</TableCell>
                    <TableCell align="right">未签到</TableCell>
                    <TableCell align="right">今日待签</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(["endfield", "arknights"] as Game[]).map((game) => {
                    const row = stats.byGame[game];
                    return (
                      <TableRow key={game} hover>
                        <TableCell>
                          <Button
                            size="small"
                            sx={{ px: 0, minWidth: 0 }}
                            onClick={() => navigate(`/roles?game=${game}`)}
                          >
                            {gameLabels[game]}
                          </Button>
                        </TableCell>
                        <TableCell align="right">{row.total}</TableCell>
                        <TableCell align="right">{row.cloudSignEnabled}</TableCell>
                        <TableCell align="right">{row.success}</TableCell>
                        <TableCell align="right">{row.alreadySigned}</TableCell>
                        <TableCell align="right" sx={{ color: row.failed > 0 ? "error.main" : undefined }}>
                          {row.failed}
                        </TableCell>
                        <TableCell align="right">{row.neverChecked}</TableCell>
                        <TableCell align="right" sx={{ color: row.pendingToday > 0 ? "warning.main" : undefined }}>
                          {row.pendingToday}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  <TableRow sx={{ "& td": { fontWeight: 650, borderBottom: 0 } }}>
                    <TableCell>全部</TableCell>
                    <TableCell align="right">{stats.total}</TableCell>
                    <TableCell align="right">{stats.cloudSignEnabled}</TableCell>
                    <TableCell align="right">{stats.success}</TableCell>
                    <TableCell align="right">{stats.alreadySigned}</TableCell>
                    <TableCell align="right" sx={{ color: stats.failed > 0 ? "error.main" : undefined }}>
                      {stats.failed}
                    </TableCell>
                    <TableCell align="right">{stats.neverChecked}</TableCell>
                    <TableCell align="right" sx={{ color: stats.pendingToday > 0 ? "warning.main" : undefined }}>
                      {stats.pendingToday}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
            <Divider />
            <Stack
              direction={{ xs: "column", sm: "row" }}
              justifyContent="space-between"
              alignItems={{ xs: "flex-start", sm: "center" }}
              spacing={1}
              sx={{ px: 2, py: 1.25 }}
            >
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="caption" color="text.secondary">
                  最近一次任务：
                </Typography>
                {latestRun ? (
                  <>
                    <StatusChip status={latestRun.status} />
                    <Typography variant="body2">
                      {kindLabels[latestRun.kind]} · {formatDateTime(latestRun.startedAt)} · 成功{" "}
                      {latestRun.succeeded} / 已签 {latestRun.alreadySigned} / 失败 {latestRun.failed} / 共{" "}
                      {latestRun.total}
                    </Typography>
                    <Button size="small" onClick={() => navigate(`/runs?open=${latestRun.id}`)}>
                      查看详情
                    </Button>
                  </>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    暂无签到记录
                  </Typography>
                )}
              </Stack>
            </Stack>
          </Card>
        </Box>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        title="一键签到全部角色？"
        description={
          overview
            ? `将立即为云端全部 ${overview.roles.total} 个角色创建手动签到任务（包含未开启定时签到的角色）。任务在后台执行，可在总览或签到记录中查看进度。`
            : ""
        }
        confirmLabel="开始签到"
        confirmColor="primary"
        loading={manualBusy}
        onConfirm={() => void handleManualCheckin()}
        onClose={() => setConfirmOpen(false)}
      />

      <Snackbar
        open={snack.open}
        autoHideDuration={snack.severity === "error" ? 7000 : 4000}
        onClose={() => setSnack((current) => ({ ...current, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          onClose={() => setSnack((current) => ({ ...current, open: false }))}
          severity={snack.severity}
          variant="filled"
          sx={{ width: "100%" }}
        >
          {snack.message}
        </Alert>
      </Snackbar>
    </Stack>
  );
}

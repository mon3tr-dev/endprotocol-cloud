import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Collapse from "@mui/material/Collapse";
import Divider from "@mui/material/Divider";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import HistoryRoundedIcon from "@mui/icons-material/HistoryRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { EmptyState, ErrorAlert, LastUpdated, LoadingBlock } from "../components/StateViews";
import { StatusChip } from "../components/StatusChip";
import { formatDateTime, formatDuration, gameLabels, kindLabels } from "../format";
import type { Paginated, RunDetailResponse, RunSummary } from "../types";

const KIND_COLORS: Record<string, "primary" | "info" | "warning"> = {
  manual: "primary",
  schedule: "info",
  retry: "warning",
};

export function RunsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const openRunId = searchParams.get("open");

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

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "flex-start", sm: "flex-end" }}
        spacing={1}
      >
        <Box>
          <Typography variant="h1" component="h1">
            签到记录
          </Typography>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2" color="text.secondary">
              手动签到、每日定时签到与失败重试的执行历史
            </Typography>
            <LastUpdated at={updatedAt} />
          </Stack>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <Typography variant="caption" color="text.secondary" component="span">
            {rangeLabel}
          </Typography>
          <Button
            variant="outlined"
            color="inherit"
            size="small"
            startIcon={<RefreshRoundedIcon />}
            onClick={() => void loadList()}
            disabled={loading}
          >
            刷新
          </Button>
        </Stack>
      </Stack>

      <Paper variant="outlined" sx={{ p: 1.5 }}>
        <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap alignItems="center">
          <TextField
            select
            label="类型"
            value={kind}
            onChange={(event) => {
              setKind(event.target.value);
              setPage(0);
            }}
            sx={{ width: 140 }}
          >
            <MenuItem value="">全部</MenuItem>
            <MenuItem value="manual">手动</MenuItem>
            <MenuItem value="schedule">定时</MenuItem>
            <MenuItem value="retry">失败重试</MenuItem>
          </TextField>
          <TextField
            select
            label="状态"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
            sx={{ width: 150 }}
          >
            <MenuItem value="">全部</MenuItem>
            <MenuItem value="running">运行中</MenuItem>
            <MenuItem value="completed">已完成</MenuItem>
            <MenuItem value="failed">运行失败</MenuItem>
            <MenuItem value="skipped">已跳过</MenuItem>
          </TextField>
          <Button
            variant="text"
            color="inherit"
            size="small"
            onClick={clearFilters}
            disabled={!hasActiveFilters}
          >
            清除筛选
          </Button>
        </Stack>
      </Paper>

      {error ? (
        <ErrorAlert
          error={error}
          title={data ? "刷新签到记录失败" : "加载签到记录失败"}
          onRetry={() => void loadList()}
        />
      ) : null}

      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        {loading && !data ? (
          <Box sx={{ p: 2 }}>
            <LoadingBlock rows={6} />
          </Box>
        ) : (
          <>
            {loading ? <LinearProgress sx={{ height: 2 }} /> : null}
            {rows.length === 0 && !error ? (
              hasActiveFilters ? (
                <EmptyState
                  icon={<HistoryRoundedIcon sx={{ fontSize: 40 }} />}
                  title="没有匹配的签到记录"
                  description="尝试调整类型或状态筛选条件。"
                  action={
                    <Button variant="outlined" size="small" onClick={clearFilters}>
                      清除筛选
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<HistoryRoundedIcon sx={{ fontSize: 40 }} />}
                  title="暂无签到记录"
                  description="在总览页面点击“一键签到全部角色”，或等待每日 08:00 定时任务执行后，这里会显示每次签到的详细结果。"
                  action={
                    <Button variant="contained" size="small" onClick={() => navigate("/")}>
                      前往总览
                    </Button>
                  }
                />
              )
            ) : rows.length > 0 ? (
              <TableContainer>
                <Table aria-label="签到记录列表">
                  <TableHead>
                    <TableRow>
                      <TableCell>开始时间</TableCell>
                      <TableCell>类型</TableCell>
                      <TableCell>状态</TableCell>
                      <TableCell>结果</TableCell>
                      <TableCell align="right">耗时</TableCell>
                      <TableCell>触发方式</TableCell>
                      <TableCell align="right">操作</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((run) => (
                      <TableRow
                        key={run.id}
                        hover
                        selected={openRunId === run.id}
                        onClick={() => setOpenRun(run.id)}
                        sx={{ cursor: "pointer" }}
                      >
                        <TableCell>
                          <Typography variant="body2" noWrap>
                            {formatDateTime(run.startedAt)}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            签到日期 {run.runDate}（UTC+8）
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            variant="outlined"
                            color={KIND_COLORS[run.kind] ?? "default"}
                            label={kindLabels[run.kind]}
                          />
                        </TableCell>
                        <TableCell>
                          <StatusChip status={run.status} />
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                            <Typography variant="body2" color="success.main">
                              成功 {run.succeeded}
                            </Typography>
                            <Typography variant="body2" color="secondary.main">
                              已签到 {run.alreadySigned}
                            </Typography>
                            <Typography
                              variant="body2"
                              color={run.failed > 0 ? "error.main" : "text.secondary"}
                            >
                              失败 {run.failed}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                              / 共 {run.total}
                            </Typography>
                          </Stack>
                          {run.error ? (
                            <Typography
                              variant="caption"
                              color="error.main"
                              noWrap
                              component="div"
                              sx={{ maxWidth: 320 }}
                            >
                              {run.error}
                            </Typography>
                          ) : null}
                        </TableCell>
                        <TableCell align="right">{formatDuration(run.durationMs)}</TableCell>
                        <TableCell>
                          <Typography variant="caption" color="text.secondary">
                            {run.trigger || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            size="small"
                            onClick={(event) => {
                              event.stopPropagation();
                              setOpenRun(run.id);
                            }}
                          >
                            详情
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : null}
            {data && data.meta.total > 0 ? (
              <TablePagination
                component="div"
                count={data.meta.total}
                page={Math.min(page, Math.max(0, Math.ceil(data.meta.total / limit) - 1))}
                rowsPerPage={limit}
                rowsPerPageOptions={[10, 20, 50, 100]}
                onPageChange={(_, nextPage) => setPage(nextPage)}
                onRowsPerPageChange={(event) => {
                  setLimit(Number(event.target.value));
                  setPage(0);
                }}
                labelRowsPerPage="每页行数"
                labelDisplayedRows={({ from, to, count }) => `${from}-${to} / 共 ${count} 条`}
              />
            ) : null}
          </>
        )}
      </Paper>

      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={() => setOpenRun(null)}
        slotProps={{ paper: { sx: { width: { xs: "100%", sm: 780 }, maxWidth: "100%" } } }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{ px: 2.5, py: 1.5, borderBottom: 1, borderColor: "divider" }}
          >
            <Typography variant="h2" component="h2">
              签到任务详情
            </Typography>
            <IconButton aria-label="关闭详情" size="small" onClick={() => setOpenRun(null)}>
              <CloseRoundedIcon />
            </IconButton>
          </Stack>
          <Box sx={{ p: 2.5, overflowY: "auto", flexGrow: 1 }}>
            {detailLoading ? (
              <LoadingBlock rows={6} />
            ) : detailError ? (
              <ErrorAlert
                error={detailError}
                title="加载任务详情失败"
                onRetry={() => setDetailNonce((value) => value + 1)}
              />
            ) : detail ? (
              <Stack spacing={2}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <StatusChip status={detail.run.status} size="medium" />
                  <Chip
                    size="small"
                    variant="outlined"
                    color={KIND_COLORS[detail.run.kind] ?? "default"}
                    label={kindLabels[detail.run.kind]}
                  />
                  <Typography variant="body2" color="text.secondary">
                    {detail.run.runDate}（UTC+8）
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace" }}>
                    {detail.run.id}
                  </Typography>
                </Stack>

                {detail.run.status === "running" ? (
                  <Box>
                    <LinearProgress sx={{ height: 4, borderRadius: 2 }} />
                    <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.75 }}>
                      任务正在执行，每 2 秒自动刷新进度…
                    </Typography>
                  </Box>
                ) : null}

                {detail.run.error ? (
                  <Alert severity={detail.run.status === "skipped" ? "warning" : "error"}>
                    {detail.run.error}
                  </Alert>
                ) : null}

                <Box
                  sx={{
                    display: "grid",
                    gap: 1.25,
                    gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(4, minmax(0, 1fr))" },
                  }}
                >
                  {[
                    { label: "角色总数", value: detail.run.total, color: "text.primary" },
                    { label: "成功", value: detail.run.succeeded, color: "success.main" },
                    { label: "已签到", value: detail.run.alreadySigned, color: "secondary.main" },
                    { label: "失败", value: detail.run.failed, color: detail.run.failed > 0 ? "error.main" : "text.primary" },
                  ].map((tile) => (
                    <Paper key={tile.label} variant="outlined" sx={{ px: 1.5, py: 1 }}>
                      <Typography variant="caption" color="text.secondary" component="div">
                        {tile.label}
                      </Typography>
                      <Typography
                        component="div"
                        sx={{ fontSize: "1.35rem", fontWeight: 700, color: tile.color, lineHeight: 1.3 }}
                      >
                        {tile.value}
                      </Typography>
                    </Paper>
                  ))}
                </Box>

                <Box
                  sx={{
                    display: "grid",
                    gap: 0.75,
                    gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                  }}
                >
                  <Typography variant="body2" color="text.secondary">
                    开始：{formatDateTime(detail.run.startedAt)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    结束：{formatDateTime(detail.run.finishedAt)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    耗时：{formatDuration(detail.run.durationMs)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    触发：{detail.run.trigger || "—"}
                  </Typography>
                </Box>

                <Divider />

                <Box>
                  <Typography variant="h3" component="h3" sx={{ mb: 1 }}>
                    角色执行明细（{detail.items.length}）
                  </Typography>
                  {detail.items.length === 0 ? (
                    <EmptyState
                      title={detail.run.status === "running" ? "任务正在执行" : "没有角色明细"}
                      description={
                        detail.run.status === "running"
                          ? "首个角色完成签到后，会在这里显示逐条结果。"
                          : "该任务没有执行任何角色，可能因为被跳过或没有符合条件的目标。"
                      }
                    />
                  ) : (
                    <TableContainer component={Paper} variant="outlined">
                      <Table aria-label="角色执行明细">
                        <TableHead>
                          <TableRow>
                            <TableCell>角色 / 账号</TableCell>
                            <TableCell>状态</TableCell>
                            <TableCell>结果信息</TableCell>
                            <TableCell align="right">耗时</TableCell>
                            <TableCell>完成时间</TableCell>
                            <TableCell align="right">响应</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {detail.items.map((item) => {
                            const isExpanded = expanded.has(item.roleKey);
                            const hasResponse = item.response !== null && item.response !== undefined;
                            return (
                              <FragmentRow
                                key={item.roleKey}
                                item={item}
                                isExpanded={isExpanded}
                                hasResponse={hasResponse}
                                onToggle={() => toggleExpanded(item.roleKey)}
                              />
                            );
                          })}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  )}
                </Box>
              </Stack>
            ) : (
              <EmptyState title="未选择任务" description="从签到记录列表中选择一条记录查看详情。" />
            )}
          </Box>
        </Box>
      </Drawer>
    </Stack>
  );
}

function FragmentRow({
  item,
  isExpanded,
  hasResponse,
  onToggle,
}: {
  item: RunDetailResponse["items"][number];
  isExpanded: boolean;
  hasResponse: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <TableRow hover>
        <TableCell>
          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
            {item.nickname || item.roleId}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="div" noWrap>
            {gameLabels[item.game]} · {item.roleId}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="div" noWrap>
            账号 {item.accountUserId}
          </Typography>
        </TableCell>
        <TableCell>
          <Stack spacing={0.5} alignItems="flex-start">
            <StatusChip status={item.status} />
            {item.credentialRefreshed ? (
              <Chip size="small" variant="outlined" color="info" label="凭证已刷新" sx={{ height: 20 }} />
            ) : null}
          </Stack>
        </TableCell>
        <TableCell sx={{ maxWidth: 220 }}>
          {item.code !== null ? (
            <Typography variant="caption" color="text.secondary" component="div">
              code {item.code}
            </Typography>
          ) : null}
          {item.message ? (
            <Typography
              variant="caption"
              color={item.status === "failed" ? "error.main" : "text.secondary"}
              sx={{ wordBreak: "break-word" }}
              component="div"
            >
              {item.message}
            </Typography>
          ) : (
            <Typography variant="caption" color="text.secondary">
              —
            </Typography>
          )}
        </TableCell>
        <TableCell align="right">{formatDuration(item.durationMs)}</TableCell>
        <TableCell>
          <Typography variant="caption" color="text.secondary">
            {formatDateTime(item.finishedAt)}
          </Typography>
        </TableCell>
        <TableCell align="right">
          {hasResponse ? (
            <Button size="small" onClick={onToggle}>
              {isExpanded ? "收起" : "查看"}
            </Button>
          ) : (
            <Typography variant="caption" color="text.secondary">
              —
            </Typography>
          )}
        </TableCell>
      </TableRow>
      {hasResponse ? (
        <TableRow>
          <TableCell colSpan={6} sx={{ py: 0, borderBottom: 0 }}>
            <Collapse in={isExpanded} timeout="auto" unmountOnExit>
              <Box
                component="pre"
                sx={{
                  m: 0,
                  mb: 1.5,
                  mt: 0.5,
                  p: 1.5,
                  borderRadius: 1,
                  bgcolor: "action.hover",
                  fontSize: "0.72rem",
                  lineHeight: 1.5,
                  overflowX: "auto",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {JSON.stringify(item.response, null, 2)}
              </Box>
            </Collapse>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

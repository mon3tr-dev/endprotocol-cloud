import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import InputAdornment from "@mui/material/InputAdornment";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import BoltRoundedIcon from "@mui/icons-material/BoltRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState, ErrorAlert, LastUpdated, LoadingBlock } from "../components/StateViews";
import { StatusChip } from "../components/StatusChip";
import { formatDateTime, gameLabels } from "../format";
import type { Paginated, RoleView } from "../types";

interface SnackState {
  open: boolean;
  message: string;
  severity: "success" | "error" | "info" | "warning";
}

function roleDisplayName(row: RoleView): string {
  return row.nickname || row.roleId;
}

export function RolesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const [searchInput, setSearchInput] = useState(() => searchParams.get("search") ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get("search") ?? "");
  const [game, setGame] = useState(() => searchParams.get("game") ?? "");
  const [status, setStatus] = useState(() => searchParams.get("status") ?? "");
  const [cloudSign, setCloudSign] = useState(() => searchParams.get("cloudSign") ?? "");
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(() =>
    searchParams.get("limit") && Number(searchParams.get("limit")) > 0
      ? Number(searchParams.get("limit"))
      : 50,
  );

  const [data, setData] = useState<Paginated<RoleView> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [toggling, setToggling] = useState<Set<string>>(new Set());
  const [signingKey, setSigningKey] = useState<string | null>(null);
  const [pendingSign, setPendingSign] = useState<RoleView | null>(null);
  const [snack, setSnack] = useState<SnackState>({ open: false, message: "", severity: "info" });
  const searchRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((message: string, severity: SnackState["severity"]) => {
    setSnack({ open: true, message, severity });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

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
      const result = await api.getRoles({
        game: game || undefined,
        status: status || undefined,
        cloudSign: cloudSign || undefined,
        search: debouncedSearch || undefined,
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
  }, [game, status, cloudSign, debouncedSearch, limit, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasActiveFilters = Boolean(searchInput.trim() || game || status || cloudSign);
  const rows = data?.data ?? [];
  const canSign = Boolean(user?.consentGranted && user?.dataUploadedAt);

  const clearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setGame("");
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
      notify(
        `${roleDisplayName(row)}：云端定时签到已${next ? "开启" : "关闭"}`,
        "success",
      );
    } catch (err) {
      notify(formatApiError(err), "error");
    } finally {
      setToggling((current) => {
        const nextSet = new Set(current);
        nextSet.delete(row.key);
        return nextSet;
      });
    }
  };

  const confirmSign = async () => {
    if (!pendingSign) return;
    const target = pendingSign;
    setSigningKey(target.key);
    try {
      const result = await api.createCheckin([target.key]);
      setPendingSign(null);
      notify(`已为 ${roleDisplayName(target)} 创建签到任务`, "success");
      navigate(`/runs?open=${result.run.id}`);
    } catch (err) {
      setPendingSign(null);
      notify(formatApiError(err), "error");
    } finally {
      setSigningKey(null);
    }
  };

  const rangeLabel = useMemo(() => {
    if (!data || data.meta.total === 0) return "共 0 个角色";
    const start = data.meta.offset + 1;
    const end = Math.min(data.meta.offset + data.meta.limit, data.meta.total);
    return `第 ${start}-${end} 条 / 共 ${data.meta.total} 个角色`;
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
            角色
          </Typography>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2" color="text.secondary">
              按角色控制云端定时签到，查看最近签到结果并单独触发签到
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
            onClick={() => void load()}
            disabled={loading}
          >
            刷新
          </Button>
        </Stack>
      </Stack>

      {!canSign ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => navigate("/data")}>
              查看托管状态
            </Button>
          }
        >
          尚未上传云端数据或未同意托管，角色列表为空且无法签到。请在 EndProtocol 客户端中完成上传。
        </Alert>
      ) : null}

      <Paper variant="outlined" sx={{ p: 1.5 }}>
        <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap alignItems="center">
          <TextField
            inputRef={searchRef}
            placeholder="搜索角色名 / roleId / 服务器 / 账号（按 / 聚焦）"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            sx={{ flex: "1 1 280px", maxWidth: { sm: 420 } }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
              htmlInput: { "aria-label": "搜索角色" },
            }}
          />
          <TextField
            select
            label="游戏"
            value={game}
            onChange={(event) => {
              setGame(event.target.value);
              setPage(0);
            }}
            sx={{ width: 130 }}
          >
            <MenuItem value="">全部</MenuItem>
            <MenuItem value="endfield">{gameLabels.endfield}</MenuItem>
            <MenuItem value="arknights">{gameLabels.arknights}</MenuItem>
          </TextField>
          <TextField
            select
            label="最近状态"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
            sx={{ width: 140 }}
          >
            <MenuItem value="">全部</MenuItem>
            <MenuItem value="failed">失败</MenuItem>
            <MenuItem value="success">成功</MenuItem>
            <MenuItem value="already_signed">已签到</MenuItem>
            <MenuItem value="never">未签到</MenuItem>
          </TextField>
          <TextField
            select
            label="定时签到"
            value={cloudSign}
            onChange={(event) => {
              setCloudSign(event.target.value);
              setPage(0);
            }}
            sx={{ width: 140 }}
          >
            <MenuItem value="">全部</MenuItem>
            <MenuItem value="true">已启用</MenuItem>
            <MenuItem value="false">未启用</MenuItem>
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
          title={data ? "刷新角色列表失败" : "加载角色列表失败"}
          onRetry={() => void load()}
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
                  title="没有匹配的角色"
                  description="尝试调整搜索关键字或筛选条件。"
                  action={
                    <Button variant="outlined" size="small" onClick={clearFilters}>
                      清除筛选
                    </Button>
                  }
                />
              ) : !canSign ? (
                <EmptyState
                  title="还没有云端角色数据"
                  description="请在 EndProtocol 客户端中上传账号数据并同意云端托管，完成后这里会列出所有游戏角色。"
                  action={
                    <Button variant="contained" size="small" onClick={() => navigate("/data")}>
                      查看托管状态
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  title="没有可管理的角色"
                  description="当前云端数据中没有角色，请在 EndProtocol 客户端中重新上传包含角色的账号数据。"
                  action={
                    <Button variant="outlined" size="small" onClick={() => navigate("/data")}>
                      查看托管状态
                    </Button>
                  }
                />
              )
            ) : rows.length > 0 ? (
              <TableContainer>
                <Table aria-label="角色列表">
                  <TableHead>
                    <TableRow>
                      <TableCell>角色</TableCell>
                      <TableCell>游戏</TableCell>
                      <TableCell>账号</TableCell>
                      <TableCell>服务器</TableCell>
                      <TableCell align="right">等级</TableCell>
                      <TableCell align="center">定时签到</TableCell>
                      <TableCell>最近状态</TableCell>
                      <TableCell>最近签到时间</TableCell>
                      <TableCell>错误信息</TableCell>
                      <TableCell align="right">操作</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((row) => {
                      const toggleBusy = toggling.has(row.key);
                      return (
                        <TableRow key={row.key} hover>
                          <TableCell>
                            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                              {row.nickname || "未命名角色"}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" noWrap component="div">
                              {row.roleId}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              variant="outlined"
                              label={gameLabels[row.game]}
                              color={row.game === "endfield" ? "primary" : "secondary"}
                            />
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" noWrap sx={{ maxWidth: 160 }} title={row.accountUserId}>
                              {row.accountUserId}
                            </Typography>
                          </TableCell>
                          <TableCell>{row.serverId || "—"}</TableCell>
                          <TableCell align="right">{row.level ?? "—"}</TableCell>
                          <TableCell align="center">
                            <Tooltip title={row.cloudSign ? "已启用定时签到" : "未启用定时签到"}>
                              <span>
                                <Switch
                                  size="small"
                                  checked={row.cloudSign}
                                  disabled={toggleBusy}
                                  onChange={(event) => void handleToggle(row, event.target.checked)}
                                  inputProps={{
                                    "aria-label": `定时签到 ${roleDisplayName(row)}`,
                                  }}
                                />
                              </span>
                            </Tooltip>
                          </TableCell>
                          <TableCell>
                            <StatusChip status={row.lastStatus ?? "never"} />
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" noWrap>
                              {formatDateTime(row.lastCheckedAt)}
                            </Typography>
                            {row.lastRunId ? (
                              <Button
                                size="small"
                                sx={{ px: 0, minWidth: 0, fontSize: "0.75rem" }}
                                onClick={() => navigate(`/runs?open=${row.lastRunId}`)}
                              >
                                查看任务
                              </Button>
                            ) : null}
                          </TableCell>
                          <TableCell sx={{ maxWidth: 220 }}>
                            {row.lastError ? (
                              <Tooltip title={row.lastError}>
                                <Typography variant="caption" color="error.main" noWrap component="div">
                                  {row.lastError}
                                </Typography>
                              </Tooltip>
                            ) : (
                              <Typography variant="caption" color="text.secondary">
                                —
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell align="right">
                            <Tooltip
                              title={
                                canSign
                                  ? `立即为 ${roleDisplayName(row)} 执行签到`
                                  : "请先在 EndProtocol 客户端上传云端数据并同意托管"
                              }
                            >
                              <span>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  startIcon={
                                    signingKey === row.key ? (
                                      <CircularProgress size={13} color="inherit" />
                                    ) : (
                                      <BoltRoundedIcon fontSize="small" />
                                    )
                                  }
                                  disabled={!canSign || signingKey !== null}
                                  onClick={() => setPendingSign(row)}
                                >
                                  签到
                                </Button>
                              </span>
                            </Tooltip>
                          </TableCell>
                        </TableRow>
                      );
                    })}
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
                rowsPerPageOptions={[25, 50, 100, 200]}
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

      <ConfirmDialog
        open={pendingSign !== null}
        title="仅签到该角色？"
        description={
          pendingSign
            ? `将立即为 ${roleDisplayName(pendingSign)}（${gameLabels[pendingSign.game]} · 账号 ${pendingSign.accountUserId}）创建签到任务，无论其是否启用定时签到。`
            : ""
        }
        confirmLabel="开始签到"
        loading={signingKey !== null}
        onConfirm={() => void confirmSign()}
        onClose={() => setPendingSign(null)}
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

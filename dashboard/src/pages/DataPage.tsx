import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import DeleteForeverRoundedIcon from "@mui/icons-material/DeleteForeverRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import { useCallback, useEffect, useState } from "react";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ErrorAlert, LastUpdated, LoadingBlock } from "../components/StateViews";
import { formatDateTime } from "../format";
import type { DataResponse } from "../types";

const CONSENT_TEXT = `云端数据托管说明：
1. 仅在您在 EndProtocol 客户端中明确同意后，客户端才会将森空岛账号凭据（cred、token、hytoken）以及角色信息上传并保存到 Cloudflare R2 私有存储；D1 数据库仅保存账户、会话、角色索引、签到任务与审计日志等元数据。
2. 云端签到使用这些凭据代替您调用森空岛签到接口。每日 08:00（UTC+8）为启用定时签到的角色执行签到，失败的账号在 16:00（UTC+8）自动重试一次。
3. 您可以在“角色”页面随时开启或关闭单个角色的定时签到，在总览页关闭每日定时签到，或在本页撤回同意并删除全部云端数据。如需更新数据，请在 EndProtocol 客户端中重新上传。
4. 网站不支持上传或粘贴凭据，请不要在公共设备上导出或上传凭据。重新上传会覆盖云端配置文件并重建角色索引，历史签到记录保留但角色最近状态会重置。`;

interface SnackState {
  open: boolean;
  message: string;
  severity: "success" | "error" | "info" | "warning";
}

function credentialChipStatus(status: string): {
  label: string;
  color: "success" | "warning" | "error" | "default";
} {
  if (status === "ready") return { label: "凭据就绪", color: "success" };
  if (status === "refreshable") return { label: "可自动刷新", color: "warning" };
  return { label: "凭据缺失", color: "error" };
}

export function DataPage() {
  const { user, setUser } = useAuth();
  const [data, setData] = useState<DataResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [snack, setSnack] = useState<SnackState>({ open: false, message: "", severity: "info" });

  const notify = useCallback((message: string, severity: SnackState["severity"]) => {
    setSnack({ open: true, message, severity });
  }, []);

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const result = await api.getData();
      setData(result);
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

  const requiredVersion = data?.consent.requiredVersion ?? null;

  const handleRevoke = async () => {
    setRevoking(true);
    try {
      const result = await api.deleteData();
      setUser(result.user);
      setRevokeOpen(false);
      notify("已撤回同意并删除全部云端数据", "success");
      await load(false);
    } catch (err) {
      setRevokeOpen(false);
      notify(formatApiError(err), "error");
    } finally {
      setRevoking(false);
    }
  };

  const consentVersionMismatch = Boolean(
    data?.consent.granted &&
      data.consent.version &&
      requiredVersion &&
      data.consent.version !== requiredVersion,
  );

  const consentDescription = (
    <Stack spacing={1.5}>
      <Alert severity="warning">
        撤回同意将永久删除云端保存的账号凭据、角色索引和全部签到记录，此操作不可恢复。您的登录账户本身不会被删除。
      </Alert>
      <Typography variant="body2" color="text.secondary">
        如果只想暂停自动签到，可以关闭总览页的“云端定时签到”开关，无需删除数据。
      </Typography>
    </Stack>
  );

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
            云端数据
          </Typography>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2" color="text.secondary">
              查看托管状态与账号摘要，或撤回同意并删除云端数据
            </Typography>
            <LastUpdated at={updatedAt} />
          </Stack>
        </Box>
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

      <Alert severity="info">
        出于凭据安全考虑，本网站不支持上传、粘贴或编辑云端数据。请在 EndProtocol 客户端的「云端签到」页面中登录云服务、阅读并同意托管条款后完成首次上传或更新；上传完成后，数据会自动同步到这里。
      </Alert>

      {loading && !data ? <LoadingBlock rows={5} /> : null}

      {error ? (
        <Stack spacing={1.5}>
          <ErrorAlert
            error={error}
            title={data ? "刷新云端数据状态失败" : "加载云端数据状态失败"}
            onRetry={() => void load()}
          />
          {!data ? (
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                如果云端数据文件已损坏导致无法读取，可以直接清除云端数据，然后在 EndProtocol 客户端中重新上传。
              </Typography>
              <Button
                variant="outlined"
                color="error"
                size="small"
                startIcon={<DeleteForeverRoundedIcon />}
                onClick={() => setRevokeOpen(true)}
              >
                清除云端数据
              </Button>
            </Paper>
          ) : null}
        </Stack>
      ) : null}

      {data ? (
        <>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              justifyContent="space-between"
              alignItems={{ xs: "flex-start", sm: "center" }}
              spacing={1}
              sx={{ mb: 1.5 }}
            >
              <Typography variant="h2" component="h2">
                当前托管状态
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Chip
                  size="small"
                  color={data.uploaded ? "success" : "default"}
                  variant={data.uploaded ? "filled" : "outlined"}
                  label={data.uploaded ? "已上传云端数据" : "尚未上传数据"}
                />
                <Chip
                  size="small"
                  color={data.consent.granted ? "success" : "default"}
                  variant={data.consent.granted ? "filled" : "outlined"}
                  label={data.consent.granted ? "已同意托管" : "未同意托管"}
                />
                {user?.cloudEnabled && data.uploaded ? (
                  <Chip size="small" color="info" variant="outlined" label="定时签到已开启" />
                ) : null}
              </Stack>
            </Stack>

            {consentVersionMismatch ? (
              <Alert severity="warning" sx={{ mb: 1.5 }}>
                当前同意的条款版本为 {data.consent.version}，最新要求版本为 {requiredVersion}。请在 EndProtocol 客户端中重新上传数据并同意最新条款。
              </Alert>
            ) : null}
            {!data.consent.granted ? (
              <Alert severity="info" sx={{ mb: 1.5 }}>
                尚未同意云端数据托管。请在 EndProtocol 客户端中完成登录与授权上传后，再开启云端定时签到。
              </Alert>
            ) : null}

            <Box
              sx={{
                display: "grid",
                gap: 1,
                gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
              }}
            >
              {[
                { label: "数据版本", value: data.uploaded ? `v${data.revision}` : "—" },
                { label: "账号数量", value: String(data.accountCount) },
                { label: "角色数量", value: String(data.roleCount) },
                { label: "最近上传时间", value: formatDateTime(data.uploadedAt) },
                { label: "条款版本（当前同意）", value: data.consent.version ?? "—" },
                { label: "条款版本（最新要求）", value: requiredVersion ?? "—" },
                { label: "同意时间", value: formatDateTime(data.consent.grantedAt) },
                { label: "撤回时间", value: formatDateTime(data.consent.revokedAt) },
              ].map((item) => (
                <Box key={item.label} sx={{ minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary" component="div">
                    {item.label}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={item.value}>
                    {item.value}
                  </Typography>
                </Box>
              ))}
            </Box>

            {data.accounts.length > 0 ? (
              <>
                <Typography variant="h3" component="h3" sx={{ mt: 2, mb: 0.75 }}>
                  已托管账号摘要
                </Typography>
                <TableContainer component={Paper} variant="outlined">
                  <Table aria-label="已托管账号摘要">
                    <TableHead>
                      <TableRow>
                        <TableCell>账号 userId</TableCell>
                        <TableCell>昵称</TableCell>
                        <TableCell align="right">角色数</TableCell>
                        <TableCell align="right">终末地</TableCell>
                        <TableCell align="right">明日方舟</TableCell>
                        <TableCell>凭据状态</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {data.accounts.map((account) => {
                        const chip = credentialChipStatus(account.credentialStatus);
                        return (
                          <TableRow key={account.userId} hover>
                            <TableCell>{account.userId}</TableCell>
                            <TableCell>{account.nickname || "—"}</TableCell>
                            <TableCell align="right">{account.roleCount}</TableCell>
                            <TableCell align="right">{account.games.endfield}</TableCell>
                            <TableCell align="right">{account.games.arknights}</TableCell>
                            <TableCell>
                              <Chip size="small" variant="outlined" color={chip.color} label={chip.label} />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
                <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.75 }}>
                  为保护凭据安全，接口只返回账号摘要，不会回显 cred、token 或 hytoken。
                </Typography>
              </>
            ) : (
              <Alert severity="info" variant="outlined" sx={{ mt: 2 }}>
                还没有已托管的账号数据。请打开 EndProtocol 客户端，在「云端签到」页面登录并完成上传；上传成功后这里会显示账号与角色摘要。
              </Alert>
            )}
          </Paper>

          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="h2" component="h2" sx={{ mb: 0.75 }}>
              在客户端中上传或更新数据
            </Typography>
            <Typography variant="body2" color="text.secondary" component="ol" sx={{ pl: 2.5, m: 0 }}>
              <li>在 EndProtocol 中打开「云端签到」，配置云服务地址（默认使用托管服务，自托管时可改为自己的 URL）。</li>
              <li>使用本网站注册的邮箱和密码登录，并完成 Cloudflare Turnstile 人机验证。</li>
              <li>勾选同意云端托管说明后点击「上传到云端」，客户端会从本地配置读取账号凭据与角色并加密传输。</li>
              <li>上传成功后返回本网站，即可查看状态、调整角色定时签到开关、一键签到或查看历史记录。</li>
            </Typography>
            <Accordion disableGutters variant="outlined" sx={{ mt: 1.5, "&:before": { display: "none" } }}>
              <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  查看云端数据托管说明
                </Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-line" }}>
                  {CONSENT_TEXT}
                </Typography>
                <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>
                  API 文档中的上传端点同样要求请求头 <code>X-EndProtocol-Client: endprotocol</code>，浏览器页面无法设置该自定义头并被服务端拒绝（403 CLIENT_UPLOAD_REQUIRED）。
                </Typography>
              </AccordionDetails>
            </Accordion>
          </Paper>
        </>
      ) : null}

      {data ? (
        <Paper variant="outlined" sx={{ p: 2, borderColor: "error.main" }}>
          <Typography variant="h2" component="h2" sx={{ color: "error.main", mb: 0.75 }}>
            撤回同意并删除云端数据
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, maxWidth: 820 }}>
            删除云端保存的账号凭据、角色索引和全部签到历史，同时撤回托管同意并关闭基于数据的云端签到。登录账户保留，可随时在 EndProtocol 客户端中重新上传数据。
          </Typography>
          <Button
            variant="outlined"
            color="error"
            size="small"
            startIcon={<DeleteForeverRoundedIcon />}
            disabled={revoking || (!data.uploaded && !data.consent.granted && data.accountCount === 0)}
            onClick={() => setRevokeOpen(true)}
          >
            撤回同意并删除云端数据
          </Button>
        </Paper>
      ) : null}

      <ConfirmDialog
        open={revokeOpen}
        title="撤回同意并删除全部云端数据？"
        description={consentDescription}
        confirmLabel="删除云端数据"
        confirmColor="error"
        loading={revoking}
        onConfirm={() => void handleRevoke()}
        onClose={() => setRevokeOpen(false)}
      />

      <Snackbar
        open={snack.open}
        autoHideDuration={snack.severity === "error" ? 8000 : 4500}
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

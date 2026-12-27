import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Paper from "@mui/material/Paper";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import DeleteForeverRoundedIcon from "@mui/icons-material/DeleteForeverRounded";
import LockRoundedIcon from "@mui/icons-material/LockRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import { useCallback, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { useThemeMode } from "../ThemeModeContext";
import { formatDateTime } from "../format";

interface SnackState {
  open: boolean;
  message: string;
  severity: "success" | "error" | "info" | "warning";
}

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, setUser, clearSession } = useAuth();
  const { mode, toggleMode } = useThemeMode();

  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [profileBusy, setProfileBusy] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [snack, setSnack] = useState<SnackState>({ open: false, message: "", severity: "info" });

  const notify = useCallback((message: string, severity: SnackState["severity"]) => {
    setSnack({ open: true, message, severity });
  }, []);

  if (!user) return null;

  const handleSaveProfile = async () => {
    setProfileBusy(true);
    try {
      const trimmed = displayName.trim();
      const result = await api.updateMe({ displayName: trimmed || null });
      setUser(result.user);
      setDisplayName(result.user.displayName ?? "");
      notify("个人资料已保存", "success");
    } catch (err) {
      notify(formatApiError(err), "error");
    } finally {
      setProfileBusy(false);
    }
  };

  const handleCloudToggle = async (cloudEnabled: boolean) => {
    setCloudBusy(true);
    try {
      const result = await api.updateMe({ cloudEnabled });
      setUser(result.user);
      notify(cloudEnabled ? "已开启每日云端定时签到" : "已关闭每日云端定时签到", "success");
    } catch (err) {
      notify(formatApiError(err), "error");
    } finally {
      setCloudBusy(false);
    }
  };

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    if (!currentPassword) {
      setPasswordError("请输入当前密码");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("新密码长度至少为 8 位");
      return;
    }
    if (newPassword.length > 128) {
      setPasswordError("新密码长度不能超过 128 位");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("新密码不能与当前密码相同");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("两次输入的新密码不一致");
      return;
    }
    setPasswordBusy(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      notify("密码已更新，其他设备上的会话已失效", "success");
    } catch (err) {
      setPasswordError(formatApiError(err));
    } finally {
      setPasswordBusy(false);
    }
  };

  const openDeleteDialog = () => {
    setDeletePassword("");
    setDeleteError(null);
    setDeleteOpen(true);
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword) {
      setDeleteError("请输入当前密码以确认删除");
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deleteMe(deletePassword);
      setDeleteOpen(false);
      clearSession();
      navigate("/login", { replace: true });
    } catch (err) {
      setDeleteError(formatApiError(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <Stack spacing={2} sx={{ maxWidth: 920 }}>
      <Box>
        <Typography variant="h1" component="h1">
          设置
        </Typography>
        <Typography variant="body2" color="text.secondary">
          个人资料、密码安全、外观与账户删除
        </Typography>
      </Box>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="h2" component="h2" sx={{ mb: 1.5 }}>
          个人资料
        </Typography>
        <Stack spacing={1.5}>
          <Box
            sx={{
              display: "grid",
              gap: 1.5,
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            }}
          >
            <TextField label="邮箱" value={user.email} disabled fullWidth />
            <TextField
              label="显示名称"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              fullWidth
              slotProps={{ htmlInput: { maxLength: 40 } }}
              helperText="最多 40 个字符，留空则显示邮箱"
            />
          </Box>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ xs: "flex-start", sm: "center" }}>
            <Button
              variant="contained"
              size="small"
              startIcon={profileBusy ? <CircularProgress size={15} color="inherit" /> : <SaveRoundedIcon />}
              onClick={() => void handleSaveProfile()}
              disabled={profileBusy || (user.displayName ?? "") === displayName.trim()}
            >
              保存资料
            </Button>
            <Typography variant="caption" color="text.secondary">
              账户创建于 {formatDateTime(user.createdAt)} · 最近更新 {formatDateTime(user.updatedAt)}
            </Typography>
          </Stack>
          <Divider />
          <Stack
            direction={{ xs: "column", sm: "row" }}
            justifyContent="space-between"
            alignItems={{ xs: "flex-start", sm: "center" }}
            spacing={1}
          >
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                每日云端定时签到
              </Typography>
              <Typography variant="caption" color="text.secondary" component="p">
                每日 08:00（UTC+8）为已启用角色签到，失败账号在 16:00 重试一次。
                {!user.consentGranted || !user.dataUploadedAt
                  ? " 需要先在 EndProtocol 客户端中同意托管并上传数据后才会生效。"
                  : ""}
              </Typography>
            </Box>
            <FormControlLabel
              sx={{ mr: 0 }}
              control={
                <Switch
                  checked={user.cloudEnabled}
                  disabled={cloudBusy}
                  onChange={(event) => void handleCloudToggle(event.target.checked)}
                  inputProps={{ "aria-label": "每日云端定时签到" }}
                />
              }
              label={user.cloudEnabled ? "已开启" : "已关闭"}
            />
          </Stack>
          <Box
            sx={{
              display: "grid",
              gap: 1,
              gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(4, minmax(0, 1fr))" },
              pt: 1,
              borderTop: 1,
              borderColor: "divider",
            }}
          >
            {[
              { label: "用户 ID", value: user.id },
              { label: "托管同意", value: user.consentGranted ? `已同意（${user.consentVersion ?? "—"}）` : "未同意" },
              { label: "云端数据版本", value: user.dataUploadedAt ? `v${user.dataRevision}` : "—" },
              { label: "最近上传", value: formatDateTime(user.dataUploadedAt) },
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
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
          <LockRoundedIcon fontSize="small" />
          <Typography variant="h2" component="h2">
            修改密码
          </Typography>
        </Stack>
        <Box component="form" onSubmit={handleChangePassword} noValidate>
          <Stack spacing={1.5} sx={{ maxWidth: 460 }}>
            {passwordError ? <Alert severity="error">{passwordError}</Alert> : null}
            <TextField
              label="当前密码"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              fullWidth
              required
            />
            <TextField
              label="新密码"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              fullWidth
              required
              helperText="至少 8 位，不能与当前密码相同"
            />
            <TextField
              label="确认新密码"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              fullWidth
              required
            />
            <Box>
              <Button
                type="submit"
                variant="contained"
                size="small"
                startIcon={passwordBusy ? <CircularProgress size={15} color="inherit" /> : undefined}
                disabled={passwordBusy}
              >
                {passwordBusy ? "提交中…" : "更新密码"}
              </Button>
            </Box>
            <Typography variant="caption" color="text.secondary">
              密码更新后，除当前会话外的其他登录会话会被立即注销。
            </Typography>
          </Stack>
        </Box>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="h2" component="h2" sx={{ mb: 1 }}>
          外观
        </Typography>
        <FormControlLabel
          control={<Switch checked={mode === "dark"} onChange={toggleMode} />}
          label={<Typography variant="body2">深色主题</Typography>}
        />
        <Typography variant="caption" color="text.secondary" component="p">
          主题偏好仅保存在此浏览器本地。
        </Typography>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2, borderColor: "error.main" }}>
        <Typography variant="h2" component="h2" sx={{ color: "error.main", mb: 0.75 }}>
          删除账户
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, maxWidth: 780 }}>
          永久删除您的登录账户、全部云端数据（R2 配置与签到记录）、角色索引、签到任务记录与审计日志，并注销所有会话。此操作不可恢复。
        </Typography>
        <Button
          variant="outlined"
          color="error"
          size="small"
          startIcon={<DeleteForeverRoundedIcon />}
          onClick={openDeleteDialog}
        >
          删除账户
        </Button>
      </Paper>

      <Dialog
        open={deleteOpen}
        onClose={deleteBusy ? undefined : () => setDeleteOpen(false)}
        maxWidth="xs"
        fullWidth
        aria-labelledby="delete-account-title"
      >
        <DialogTitle id="delete-account-title">永久删除账户？</DialogTitle>
        <DialogContent>
          <DialogContentText variant="body2" sx={{ mb: 1.5 }}>
            将永久删除账户 {user.email} 及全部云端数据，无法恢复。请输入当前密码以确认。
          </DialogContentText>
          <Stack spacing={1.5}>
            {deleteError ? <Alert severity="error">{deleteError}</Alert> : null}
            <TextField
              label="当前密码"
              type="password"
              autoComplete="current-password"
              value={deletePassword}
              onChange={(event) => setDeletePassword(event.target.value)}
              fullWidth
              autoFocus
              disabled={deleteBusy}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDeleteOpen(false)} disabled={deleteBusy} color="inherit">
            取消
          </Button>
          <Button
            onClick={() => void handleDeleteAccount()}
            disabled={deleteBusy || !deletePassword}
            color="error"
            variant="contained"
          >
            {deleteBusy ? "删除中…" : "永久删除账户"}
          </Button>
        </DialogActions>
      </Dialog>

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

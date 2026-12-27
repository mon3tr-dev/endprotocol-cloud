import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { TurnstileWidget } from "../components/TurnstileWidget";
import type { HealthResponse } from "../types";

type AuthMode = "login" | "register";

export function AuthPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || "/";

  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileKey, setTurnstileKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then((data) => {
        if (!cancelled) setHealth(data);
      })
      .catch(() => {
        // Health info is informational only.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const turnstile = health?.turnstile;
  const turnstileEnabled = Boolean(turnstile?.enabled && turnstile.siteKey);

  if (user) return <Navigate to="/" replace />;

  const resetTurnstile = () => {
    setTurnstileToken("");
    setTurnstileKey((value) => value + 1);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError("请输入邮箱");
      return;
    }
    if (!password) {
      setError("请输入密码");
      return;
    }
    if (mode === "register") {
      if (password.length < 8) {
        setError("密码长度至少为 8 位");
        return;
      }
      if (password !== confirmPassword) {
        setError("两次输入的密码不一致");
        return;
      }
    }
    if (turnstileEnabled && !turnstileToken) {
      setError("请先完成人机验证");
      return;
    }
    setSubmitting(true);
    try {
      const session =
        mode === "login"
          ? await api.login({
              email: email.trim(),
              password,
              turnstileToken: turnstileToken || undefined,
            })
          : await api.register({
              email: email.trim(),
              password,
              displayName: displayName.trim() || undefined,
              turnstileToken: turnstileToken || undefined,
            });
      await signIn(session);
      navigate(from, { replace: true });
    } catch (err) {
      setError(formatApiError(err));
      resetTurnstile();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      component="main"
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        px: 2,
        py: 4,
        background: (t) =>
          t.palette.mode === "dark"
            ? "radial-gradient(900px 500px at 50% -10%, rgba(61,220,151,0.10), transparent), #0b1117"
            : "linear-gradient(180deg, #eef2f5, #f7f9fa)",
      }}
    >
      <Paper variant="outlined" sx={{ width: "100%", maxWidth: 420, p: { xs: 2.5, sm: 3.5 } }}>
        <Stack spacing={0.75} sx={{ mb: 2.5 }}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: 1.5,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                bgcolor: "primary.main",
                color: "primary.contrastText",
              }}
            >
              <LockOutlinedIcon fontSize="small" />
            </Box>
            <Typography variant="h1">EndProtocol Cloud</Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            森空岛签到凭据云端托管 · 每日 08:00 定时签到 · 失败 16:00 重试
          </Typography>
        </Stack>

        <Tabs
          value={mode}
          onChange={(_, value: AuthMode) => {
            setMode(value);
            setError(null);
            resetTurnstile();
          }}
          sx={{ mb: 2, minHeight: 36 }}
          aria-label="登录或注册"
        >
          <Tab label="登录" value="login" sx={{ minHeight: 36 }} />
          <Tab label="注册账户" value="register" sx={{ minHeight: 36 }} />
        </Tabs>

        <Box component="form" onSubmit={handleSubmit} noValidate>
          <Stack spacing={1.75}>
            {error ? <Alert severity="error">{error}</Alert> : null}
            <TextField
              label="邮箱"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              fullWidth
              required
              autoFocus
            />
            {mode === "register" ? (
              <TextField
                label="显示名称（可选）"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                fullWidth
                slotProps={{ htmlInput: { maxLength: 40 } }}
              />
            ) : null}
            <TextField
              label="密码"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              fullWidth
              required
              helperText={mode === "register" ? "至少 8 位，建议使用独立强密码" : undefined}
            />
            {mode === "register" ? (
              <TextField
                label="确认密码"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                fullWidth
                required
              />
            ) : null}
            {turnstileEnabled && turnstile?.siteKey ? (
              <Stack spacing={0.75} alignItems="flex-start">
                <Typography variant="caption" color="text.secondary">
                  安全验证（Cloudflare Turnstile）
                </Typography>
                <TurnstileWidget
                  key={`${mode}-${turnstileKey}`}
                  siteKey={turnstile.siteKey}
                  action={mode}
                  onToken={setTurnstileToken}
                  onError={() => setTurnstileToken("")}
                />
              </Stack>
            ) : null}
            <Button
              type="submit"
              variant="contained"
              size="medium"
              disabled={submitting}
              startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
              fullWidth
            >
              {submitting ? "请稍候…" : mode === "login" ? "登录" : "注册并登录"}
            </Button>
          </Stack>
        </Box>

        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
          网站仅用于查看云端状态、管理签到开关与触发签到。账号绑定、同意托管与数据上传必须在 EndProtocol 客户端中完成。
        </Typography>

        {health ? (
          <Stack
            direction="row"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: "divider" }}
          >
            <Chip size="small" variant="outlined" color="success" label={`API ${health.version}`} />
            <Chip
              size="small"
              variant="outlined"
              label={`定时 ${health.schedule.primaryClock} / 重试 ${health.schedule.retryClock} (UTC+8)`}
            />
          </Stack>
        ) : null}
      </Paper>
    </Box>
  );
}

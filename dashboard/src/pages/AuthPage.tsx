import { Button, Input, Tab, Tabs } from "@heroui/react";
import {
  AlertCircle,
  CalendarClock,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { BrandMark } from "../components/ui";
import { TurnstileWidget } from "../components/TurnstileWidget";
import type { HealthResponse } from "../types";

type AuthMode = "login" | "register";

const FEATURES: Array<{ icon: typeof ShieldCheck; title: string; text: string }> = [
  {
    icon: ShieldCheck,
    title: "凭据仅由客户端上传",
    text: "网页端不提供上传入口，也不回显任何 token；凭据文件只保存在私有对象存储中。",
  },
  {
    icon: CalendarClock,
    title: "每日自动签到与重试",
    text: "UTC+8 08:00 为主签到，16:00 仅对失败角色重试一次；逐角色结果与耗时全程留痕。",
  },
  {
    icon: Sparkles,
    title: "完整的可视化控制台",
    text: "角色开关、签到趋势、耗时分布与失败原因，一屏掌握两个游戏的云端签到状态。",
  },
];

function PasswordInput({
  label,
  value,
  onValueChange,
  autoComplete,
  description,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  autoComplete: string;
  description?: ReactNode;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <Input
      label={label}
      type={visible ? "text" : "password"}
      value={value}
      onValueChange={onValueChange}
      autoComplete={autoComplete}
      isRequired
      variant="bordered"
      labelPlacement="outside"
      placeholder=" "
      description={description}
      startContent={<LockKeyhole size={15} className="text-default-400" />}
      endContent={
        <button
          type="button"
          tabIndex={-1}
          aria-label={visible ? "隐藏密码" : "显示密码"}
          onClick={() => setVisible((current) => !current)}
          className="text-default-400 transition hover:text-foreground"
        >
          {visible ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      }
      classNames={{
        base: "field-outside",
        inputWrapper: "h-11 min-h-11 border-default-200/80 bg-default-500/[0.04] hover:border-primary/40 group-data-[focus=true]:border-primary",
        label: "pb-1 text-xs font-medium text-default-600 dark:text-default-300",
        description: "text-[11px] text-default-400",
      }}
    />
  );
}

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
  const registrationEnabled = health?.registration?.enabled !== false;

  useEffect(() => {
    if (health && health.registration?.enabled === false && mode === "register") {
      setMode("login");
    }
  }, [health, mode]);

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
    <div className="app-shell relative min-h-screen overflow-hidden">
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1320px] items-center px-4 py-6 sm:px-6 lg:px-10">
        <div className="grid w-full items-center gap-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-14">
          {/* 左侧品牌展示 */}
          <section className="relative hidden lg:block">
            <div className="glass-card relative overflow-hidden rounded-[28px] border p-9">
              <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-indigo-500/25 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-28 -left-16 h-72 w-72 rounded-full bg-rose-500/20 blur-3xl" />
              <div className="pointer-events-none absolute right-10 top-10 h-40 w-40 rounded-full border border-white/20 float-slow" />
              <div className="pointer-events-none absolute right-24 top-24 h-24 w-24 rounded-full border border-white/15 float-slow [animation-delay:1.2s]" />

              <div className="relative">
                <div className="flex items-center gap-3">
                  <BrandMark size={48} />
                  <div>
                    <div className="text-[15px] font-semibold tracking-tight">EndProtocol</div>
                    <div className="text-[11px] font-medium uppercase tracking-[0.2em] text-default-400">
                      Cloud Console
                    </div>
                  </div>
                  <span className="ml-auto rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-[11px] font-medium text-primary">
                    自托管 · Cloudflare
                  </span>
                </div>

                <h1 className="mt-10 max-w-[520px] text-[2.35rem] font-semibold leading-[1.18] tracking-tight text-foreground">
                  把每日签到，
                  <br />
                  <span className="brand-text">交给云端稳稳完成。</span>
                </h1>
                <p className="mt-4 max-w-[480px] text-sm leading-6 text-default-500">
                  森空岛账号凭据托管、终末地与明日方舟角色签到索引、定时任务与历史记录。
                  在客户端完成授权上传，在这里查看一切。
                </p>

                <div className="mt-8 space-y-3.5">
                  {FEATURES.map((feature) => {
                    const Icon = feature.icon;
                    return (
                      <div key={feature.title} className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                          <Icon size={17} />
                        </span>
                        <div>
                          <div className="text-sm font-semibold text-foreground">{feature.title}</div>
                          <div className="mt-0.5 max-w-[440px] text-xs leading-5 text-default-500">
                            {feature.text}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-9 flex flex-wrap items-center gap-2 border-t hairline pt-6">
                  {health ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        API {health.version} 在线
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-default-500/10 px-3 py-1.5 text-[11px] font-medium text-default-600 dark:text-default-300">
                        <CalendarClock size={12} />
                        定时 {health.schedule.primaryClock} · 重试 {health.schedule.retryClock}（UTC+8）
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] text-default-400">正在探测服务状态…</span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 右侧登录卡片 */}
          <section className="mx-auto w-full max-w-[460px]">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <BrandMark size={44} />
              <div>
                <div className="text-base font-semibold tracking-tight">EndProtocol Cloud</div>
                <div className="text-xs text-default-500">森空岛签到凭据云端托管</div>
              </div>
            </div>

            <div className="glass-card rounded-[26px] border p-6 sm:p-8">
              <div className="mb-5">
                <h2 className="text-xl font-semibold tracking-tight text-foreground">
                  {mode === "login" ? "欢迎回来" : "创建云端账户"}
                </h2>
                <p className="mt-1 text-sm text-default-500">
                  {mode === "login"
                    ? "登录后查看云端签到状态、角色开关与历史记录。"
                    : "注册后请在 EndProtocol 客户端登录并同意托管、上传数据。"}
                </p>
              </div>

              <Tabs
                aria-label="登录或注册"
                selectedKey={mode}
                onSelectionChange={(key) => {
                  setMode(String(key) as AuthMode);
                  setError(null);
                  resetTurnstile();
                }}
                variant="solid"
                color="primary"
                fullWidth
                classNames={{
                  base: "mb-5",
                  tabList: "h-10 w-full rounded-xl bg-default-500/10 p-1",
                  tab: "h-8 text-sm font-medium",
                  cursor: "rounded-lg",
                  panel: "hidden",
                }}
              >
                <Tab key="login" title="登录" />
                {registrationEnabled ? <Tab key="register" title="注册账户" /> : null}
              </Tabs>

              {!registrationEnabled ? (
                <div className="-mt-2 mb-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2 text-[11px] leading-5 text-amber-700 dark:text-amber-300">
                  当前已停止新账号注册，仅支持已有账号登录。如需注册请联系管理员。
                </div>
              ) : null}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {error ? (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2.5 text-xs leading-5 text-rose-700 dark:text-rose-300">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" />
                    <span className="break-words">{error}</span>
                  </div>
                ) : null}

                <Input
                  label="邮箱"
                  type="email"
                  value={email}
                  onValueChange={setEmail}
                  autoComplete="email"
                  isRequired
                  autoFocus
                  variant="bordered"
                  labelPlacement="outside"
                  placeholder="you@example.com"
                  startContent={<Mail size={15} className="text-default-400" />}
                  classNames={{
                    base: "field-outside",
                    inputWrapper: "h-11 min-h-11 border-default-200/80 bg-default-500/[0.04] hover:border-primary/40 group-data-[focus=true]:border-primary",
                    label: "pb-1 text-xs font-medium text-default-600 dark:text-default-300",
                  }}
                />

                {mode === "register" ? (
                  <Input
                    label="显示名称（可选）"
                    value={displayName}
                    onValueChange={setDisplayName}
                    autoComplete="nickname"
                    variant="bordered"
                    labelPlacement="outside"
                    placeholder="最多 40 个字符"
                    maxLength={40}
                    startContent={<UserRound size={15} className="text-default-400" />}
                    classNames={{
                      base: "field-outside",
                      inputWrapper: "h-11 min-h-11 border-default-200/80 bg-default-500/[0.04] hover:border-primary/40 group-data-[focus=true]:border-primary",
                      label: "pb-1 text-xs font-medium text-default-600 dark:text-default-300",
                    }}
                  />
                ) : null}

                <PasswordInput
                  label="密码"
                  value={password}
                  onValueChange={setPassword}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  description={mode === "register" ? "至少 8 位，建议使用独立强密码" : undefined}
                />

                {mode === "register" ? (
                  <PasswordInput
                    label="确认密码"
                    value={confirmPassword}
                    onValueChange={setConfirmPassword}
                    autoComplete="new-password"
                  />
                ) : null}

                {turnstileEnabled && turnstile?.siteKey ? (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-default-600 dark:text-default-300">
                      安全验证（Cloudflare Turnstile）
                    </div>
                    <TurnstileWidget
                      key={`${mode}-${turnstileKey}`}
                      siteKey={turnstile.siteKey}
                      action={mode}
                      onToken={setTurnstileToken}
                      onError={() => setTurnstileToken("")}
                    />
                  </div>
                ) : null}

                <Button
                  type="submit"
                  color="primary"
                  size="lg"
                  fullWidth
                  isLoading={submitting}
                  className="mt-1 h-11 font-semibold shadow-lg shadow-primary/20"
                >
                  {submitting ? "请稍候…" : mode === "login" ? "登录控制台" : "注册并登录"}
                </Button>
              </form>

              <p className="mt-5 text-center text-[11px] leading-5 text-default-400">
                网站仅用于查看云端状态、管理签到开关与查看历史。
                <br />
                账号绑定、同意托管与数据上传必须在 EndProtocol 客户端中完成。
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 lg:hidden">
              {health ? (
                <>
                  <span className="rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    API {health.version}
                  </span>
                  <span className="rounded-full bg-default-500/10 px-2.5 py-1 text-[11px] text-default-500">
                    定时 {health.schedule.primaryClock} / 重试 {health.schedule.retryClock}
                  </span>
                </>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

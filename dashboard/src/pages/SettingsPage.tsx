import {
  addToast,
  Button,
  Input,
  Switch,
} from "@heroui/react";
import {
  AlertCircle,
  CalendarClock,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Moon,
  Save,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { TurnstileWidget } from "../components/TurnstileWidget";
import { AccountAvatar, PageHeader, SectionCard } from "../components/ui";
import { formatDateTime } from "../format";
import { resizeAvatarImage } from "../lib/avatarImage";
import { useThemeMode, type ThemeMode } from "../ThemeModeContext";

const FIELD_CLASSES = {
  base: "field-outside",
  inputWrapper:
    "h-11 min-h-11 border-default-200/80 bg-default-500/[0.04] hover:border-primary/40 group-data-[focus=true]:border-primary data-[disabled=true]:opacity-70",
  label: "pb-1 text-xs font-medium text-default-600 dark:text-default-300",
  description: "text-[11px] text-default-400",
};

function PasswordField({
  label,
  value,
  onValueChange,
  autoComplete,
  description,
  isDisabled,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  autoComplete: string;
  description?: ReactNode;
  isDisabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <Input
      label={label}
      type={visible ? "text" : "password"}
      value={value}
      onValueChange={onValueChange}
      autoComplete={autoComplete}
      isDisabled={isDisabled}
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
      classNames={FIELD_CLASSES}
    />
  );
}

function ThemePreview({
  mode,
  active,
  onSelect,
}: {
  mode: ThemeMode;
  active: boolean;
  onSelect: () => void;
}) {
  const dark = mode === "dark";
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group rounded-2xl border p-2.5 text-left transition-all ${
        active
          ? "border-primary/60 bg-primary/[0.06] shadow-[0_0_0_3px_rgba(99,102,241,0.12)]"
          : "hairline bg-default-500/[0.03] hover:border-primary/30"
      }`}
    >
      <div
        className={`relative h-[86px] overflow-hidden rounded-xl border p-2.5 ${
          dark ? "border-white/10 bg-[#0b0e18]" : "border-black/5 bg-[#f2f4fa]"
        }`}
      >
        <div
          className={`absolute -right-6 -top-8 h-20 w-20 rounded-full blur-2xl ${
            dark ? "bg-indigo-500/40" : "bg-indigo-400/30"
          }`}
        />
        <div className="relative flex gap-2">
          <div className={`h-full w-8 space-y-1 rounded-lg p-1 ${dark ? "bg-white/[0.06]" : "bg-white"}`}>
            <div className="h-1.5 w-4 rounded-full bg-gradient-to-r from-rose-500 to-indigo-500" />
            <div className={`h-1 w-full rounded-full ${dark ? "bg-white/20" : "bg-slate-300"}`} />
            <div className={`h-1 w-3/4 rounded-full ${dark ? "bg-white/10" : "bg-slate-200"}`} />
            <div className={`h-1 w-full rounded-full ${dark ? "bg-white/10" : "bg-slate-200"}`} />
          </div>
          <div className="flex-1 space-y-1.5">
            <div className={`h-2 w-12 rounded-full ${dark ? "bg-white/25" : "bg-slate-400"}`} />
            <div className="flex gap-1.5">
              <div className={`h-6 flex-1 rounded-md ${dark ? "bg-white/[0.08]" : "bg-white"}`} />
              <div className={`h-6 flex-1 rounded-md ${dark ? "bg-white/[0.08]" : "bg-white"}`} />
              <div className={`h-6 flex-1 rounded-md ${dark ? "bg-white/[0.08]" : "bg-white"}`} />
            </div>
            <div className={`h-5 rounded-md ${dark ? "bg-indigo-500/30" : "bg-indigo-200/70"}`} />
          </div>
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between px-1">
        <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          {dark ? <Moon size={13} /> : <Sun size={13} />}
          {dark ? "深色主题" : "浅色主题"}
        </span>
        {active ? (
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check size={10} />
          </span>
        ) : null}
      </div>
    </button>
  );
}

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, setUser, clearSession } = useAuth();
  const { mode, setMode } = useThemeMode();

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

  const notify = useCallback(
    (title: string, color: "success" | "danger" | "warning" | "primary", description?: string) => {
      addToast({ title, description, color });
    },
    [],
  );

  // ---- 自定义头像（仅用于 Cloud 服务展示；上传前验证 Turnstile）----
  const [turnstile, setTurnstile] = useState<{ enabled: boolean; siteKey: string } | null>(null);
  const [avatarBlob, setAvatarBlob] = useState<Blob | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarTurnstileToken, setAvatarTurnstileToken] = useState("");
  const [avatarTurnstileKey, setAvatarTurnstileKey] = useState(0);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarRemoving, setAvatarRemoving] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void api
      .health()
      .then((result) => {
        if (!cancelled) setTurnstile(result.turnstile ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  if (!user) return null;

  const hasData = Boolean(user.consentGranted && user.dataUploadedAt);
  const trimmedName = displayName.trim();
  const nameChanged = (user.displayName ?? "") !== trimmedName;

  const turnstileEnabled = Boolean(turnstile?.enabled && turnstile.siteKey);

  const clearAvatarSelection = () => {
    setAvatarBlob(null);
    setAvatarPreview(null);
    setAvatarTurnstileToken("");
    setAvatarTurnstileKey((value) => value + 1);
    setAvatarError(null);
  };

  const handleAvatarFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAvatarError(null);
    try {
      const blob = await resizeAvatarImage(file);
      setAvatarBlob(blob);
      setAvatarPreview(URL.createObjectURL(blob));
      setAvatarTurnstileToken("");
      setAvatarTurnstileKey((value) => value + 1);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "图片处理失败");
    }
  };

  const handleUploadAvatar = async () => {
    if (!avatarBlob) return;
    if (turnstileEnabled && !avatarTurnstileToken) {
      setAvatarError("请先完成安全验证再保存头像");
      return;
    }
    setAvatarUploading(true);
    setAvatarError(null);
    try {
      const result = await api.uploadAvatar(avatarBlob, avatarTurnstileToken || undefined);
      setUser(result.user);
      setAvatarBlob(null);
      setAvatarPreview(null);
      setAvatarTurnstileToken("");
      setAvatarTurnstileKey((value) => value + 1);
      notify("头像已更新", "success");
    } catch (err) {
      setAvatarTurnstileToken("");
      setAvatarTurnstileKey((value) => value + 1);
      notify("头像上传失败", "danger", formatApiError(err));
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarRemoving(true);
    setAvatarError(null);
    try {
      const result = await api.deleteAvatar();
      setUser(result.user);
      notify("头像已移除", "success");
    } catch (err) {
      notify("移除头像失败", "danger", formatApiError(err));
    } finally {
      setAvatarRemoving(false);
    }
  };

  const handleSaveProfile = async () => {
    setProfileBusy(true);
    try {
      const result = await api.updateMe({ displayName: trimmedName || null });
      setUser(result.user);
      setDisplayName(result.user.displayName ?? "");
      notify("个人资料已保存", "success");
    } catch (err) {
      notify("保存失败", "danger", formatApiError(err));
    } finally {
      setProfileBusy(false);
    }
  };

  const handleCloudToggle = async (cloudEnabled: boolean) => {
    setCloudBusy(true);
    try {
      const result = await api.updateMe({ cloudEnabled });
      setUser(result.user);
      notify(
        cloudEnabled ? "已开启每日云端定时签到" : "已关闭每日云端定时签到",
        "success",
        cloudEnabled ? "每日 08:00 自动签到，失败角色 16:00 重试。" : "已启用角色将不再自动签到。",
      );
    } catch (err) {
      notify("操作失败", "danger", formatApiError(err));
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
      notify("密码已更新", "success", "其他设备上的会话已失效。");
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
    <div className="space-y-5">
      <PageHeader
        eyebrow="Settings"
        title="设置"
        description="个人资料、密码安全、外观与账户删除"
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <SectionCard
          className="xl:col-span-7"
          title="个人资料"
          subtitle="显示名称与每日云端定时签到开关"
          icon={UserRound}
        >
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border hairline bg-default-500/[0.03] p-3">
              <div className="flex flex-wrap items-center gap-4">
                <AccountAvatar
                  name={user.displayName || user.email || "U"}
                  src={avatarPreview ?? user.avatarUrl}
                  size="xl"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-foreground">自定义头像</div>
                  <p className="mt-0.5 max-w-md text-[11px] leading-4 text-default-500">
                    仅用于 Cloud 服务展示，与游戏数据获取无关；支持 JPG / PNG / WebP，会自动裁剪为
                    256×256，上传前需完成人机验证。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(event) => void handleAvatarFile(event)}
                  />
                  <Button
                    size="sm"
                    variant="flat"
                    startContent={<Upload size={14} />}
                    isDisabled={avatarUploading || avatarRemoving}
                    onPress={() => avatarInputRef.current?.click()}
                  >
                    选择图片
                  </Button>
                  {avatarBlob ? (
                    <>
                      <Button
                        size="sm"
                        color="primary"
                        startContent={<Save size={14} />}
                        isLoading={avatarUploading}
                        isDisabled={avatarUploading || avatarRemoving}
                        onPress={() => void handleUploadAvatar()}
                      >
                        保存头像
                      </Button>
                      <Button
                        size="sm"
                        variant="light"
                        isDisabled={avatarUploading}
                        onPress={clearAvatarSelection}
                      >
                        取消
                      </Button>
                    </>
                  ) : null}
                  {user.avatarUrl ? (
                    <Button
                      size="sm"
                      variant="light"
                      color="danger"
                      startContent={<Trash2 size={14} />}
                      isLoading={avatarRemoving}
                      isDisabled={avatarUploading || avatarRemoving}
                      onPress={() => void handleRemoveAvatar()}
                    >
                      移除
                    </Button>
                  ) : null}
                </div>
              </div>
              {avatarBlob && turnstileEnabled && turnstile ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-default-500">
                    安全验证（Cloudflare Turnstile），完成后点击「保存头像」
                  </div>
                  <TurnstileWidget
                    key={`avatar-${avatarTurnstileKey}`}
                    siteKey={turnstile.siteKey}
                    action="avatar"
                    onToken={setAvatarTurnstileToken}
                    onError={() => setAvatarTurnstileToken("")}
                  />
                </div>
              ) : null}
              {avatarError ? (
                <p className="flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-300">
                  <AlertCircle size={13} /> {avatarError}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="邮箱"
                value={user.email}
                isDisabled
                variant="bordered"
                labelPlacement="outside"
                startContent={<Mail size={15} className="text-default-400" />}
                classNames={FIELD_CLASSES}
              />
              <Input
                label="显示名称"
                value={displayName}
                onValueChange={setDisplayName}
                maxLength={40}
                variant="bordered"
                labelPlacement="outside"
                placeholder="留空则显示邮箱"
                description="最多 40 个字符，留空则显示邮箱"
                startContent={<UserRound size={15} className="text-default-400" />}
                classNames={FIELD_CLASSES}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                color="primary"
                size="sm"
                startContent={<Save size={14} />}
                isLoading={profileBusy}
                isDisabled={profileBusy || !nameChanged}
                onPress={() => void handleSaveProfile()}
              >
                保存资料
              </Button>
              <span className="text-[11px] text-default-400">
                账户创建于 {formatDateTime(user.createdAt)} · 最近更新 {formatDateTime(user.updatedAt)}
              </span>
            </div>

            <div className="border-t hairline pt-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                    <CalendarClock size={16} />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-foreground">每日云端定时签到</div>
                    <p className="mt-0.5 max-w-md text-xs leading-5 text-default-500">
                      每日 08:00（UTC+8）为已启用角色签到，失败账号在 16:00 重试一次。
                      {!hasData ? " 需要先在 EndProtocol 客户端中同意托管并上传数据后才会生效。" : ""}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`text-xs font-medium ${user.cloudEnabled ? "text-primary" : "text-default-400"}`}>
                    {user.cloudEnabled ? "已开启" : "已关闭"}
                  </span>
                  <Switch
                    size="sm"
                    color="primary"
                    isSelected={user.cloudEnabled}
                    isDisabled={cloudBusy}
                    onValueChange={(checked) => void handleCloudToggle(checked)}
                    aria-label="每日云端定时签到"
                  />
                </div>
              </div>
            </div>
          </div>
        </SectionCard>

        <section className="glass-card relative overflow-hidden rounded-2xl border p-5 sm:p-6 xl:col-span-5">
          <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-primary/20 blur-3xl" />
          <div className="relative flex items-center gap-4">
            <AccountAvatar
              name={user.displayName || user.email || "U"}
              src={avatarPreview ?? user.avatarUrl}
              size="xl"
            />
            <div className="min-w-0">
              <div className="truncate text-base font-semibold tracking-tight text-foreground">
                {user.displayName || "未设置显示名称"}
              </div>
              <div className="mt-0.5 truncate text-xs text-default-500">{user.email}</div>
            </div>
          </div>

          <div className="relative mt-4 flex flex-wrap gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                user.consentGranted
                  ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-500/14 text-amber-700 dark:text-amber-300"
              }`}
            >
              <ShieldCheck size={12} />
              {user.consentGranted ? `已同意托管（${user.consentVersion ?? "—"}）` : "未同意托管"}
            </span>
            <span className="rounded-full bg-default-500/10 px-2.5 py-1 text-[11px] font-medium text-default-500">
              {user.dataUploadedAt ? `云端数据 v${user.dataRevision}` : "尚无云端数据"}
            </span>
          </div>

          <div className="relative mt-5 space-y-1">
            {[
              { label: "用户 ID", value: user.id },
              { label: "托管账号", value: String(user.accountCount) },
              { label: "托管角色", value: String(user.roleCount) },
              { label: "最近上传", value: formatDateTime(user.dataUploadedAt) },
              { label: "最近更新", value: formatDateTime(user.updatedAt) },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 border-b hairline py-2.5 text-xs last:border-b-0"
              >
                <span className="shrink-0 text-default-400">{item.label}</span>
                <span className="num truncate text-right font-medium text-foreground" title={item.value}>
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <SectionCard
          className="xl:col-span-7"
          title="修改密码"
          subtitle="更新后其他设备上的会话会立即失效"
          icon={LockKeyhole}
        >
          <form onSubmit={handleChangePassword} noValidate className="space-y-4">
            {passwordError ? (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2.5 text-xs leading-5 text-rose-700 dark:text-rose-300">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span className="break-words">{passwordError}</span>
              </div>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-3">
              <PasswordField
                label="当前密码"
                value={currentPassword}
                onValueChange={setCurrentPassword}
                autoComplete="current-password"
              />
              <PasswordField
                label="新密码"
                value={newPassword}
                onValueChange={setNewPassword}
                autoComplete="new-password"
                description="至少 8 位，不能与当前密码相同"
              />
              <PasswordField
                label="确认新密码"
                value={confirmPassword}
                onValueChange={setConfirmPassword}
                autoComplete="new-password"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                color="primary"
                size="sm"
                startContent={<LockKeyhole size={14} />}
                isLoading={passwordBusy}
              >
                更新密码
              </Button>
              <span className="text-[11px] text-default-400">
                密码更新后，除当前会话外的其他登录会话会被立即注销。
              </span>
            </div>
          </form>
        </SectionCard>

        <SectionCard
          className="xl:col-span-5"
          title="外观"
          subtitle="主题偏好仅保存在此浏览器本地"
          icon={Sun}
        >
          <div className="grid grid-cols-2 gap-3">
            <ThemePreview mode="light" active={mode === "light"} onSelect={() => setMode("light")} />
            <ThemePreview mode="dark" active={mode === "dark"} onSelect={() => setMode("dark")} />
          </div>
        </SectionCard>
      </div>

      <section className="glass-card rounded-2xl border border-rose-500/25 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-600 dark:text-rose-400">
              <Trash2 size={18} />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-rose-600 dark:text-rose-400">
                删除账户
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-5 text-default-500">
                永久删除您的登录账户、全部云端数据（R2 配置与签到记录）、角色索引、签到任务记录与审计日志，并注销所有会话。此操作不可恢复。
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="flat"
            color="danger"
            startContent={<Trash2 size={14} />}
            onPress={openDeleteDialog}
          >
            删除账户
          </Button>
        </div>
      </section>

      <ConfirmDialog
        isOpen={deleteOpen}
        title="永久删除账户？"
        description={
          <span>
            将永久删除账户 <span className="font-semibold text-foreground">{user.email}</span>{" "}
            及全部云端数据，无法恢复。请输入当前密码以确认。
          </span>
        }
        confirmLabel="永久删除账户"
        tone="danger"
        loading={deleteBusy}
        onConfirm={() => void handleDeleteAccount()}
        onClose={() => setDeleteOpen(false)}
      >
        <div className="space-y-3">
          {deleteError ? (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2.5 text-xs leading-5 text-rose-700 dark:text-rose-300">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              <span className="break-words">{deleteError}</span>
            </div>
          ) : null}
          <PasswordField
            label="当前密码"
            value={deletePassword}
            onValueChange={setDeletePassword}
            autoComplete="current-password"
            isDisabled={deleteBusy}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}

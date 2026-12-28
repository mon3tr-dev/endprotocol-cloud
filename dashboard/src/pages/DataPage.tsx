import {
  Accordion,
  AccordionItem,
  addToast,
  Button,
} from "@heroui/react";
import {
  ArrowRight,
  Check,
  CloudOff,
  CloudUpload,
  Database,
  FileCheck2,
  HardDrive,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, formatApiError } from "../api";
import { useAuth } from "../AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  EmptyState,
  ErrorState,
  GameBadge,
  LoadingBlock,
  MiniBar,
  PageHeader,
  SectionCard,
} from "../components/ui";
import { formatDateTime } from "../format";
import type { DataAccountSummary, DataResponse } from "../types";

const CONSENT_TEXT = `云端数据托管说明：
1. 仅在您在 EndProtocol 客户端中明确同意后，客户端才会将森空岛账号凭据（cred、token、hytoken）以及角色信息上传并保存到 Cloudflare R2 私有存储；D1 数据库仅保存账户、会话、角色索引、签到任务与审计日志等元数据。
2. 云端签到使用这些凭据代替您调用森空岛签到接口。每日 08:00（UTC+8）为启用定时签到的角色执行签到，失败的账号在 16:00（UTC+8）自动重试一次。
3. 您可以在“角色”页面随时开启或关闭单个角色的定时签到，在总览页关闭每日定时签到，或在本页撤回同意并删除全部云端数据。如需更新数据，请在 EndProtocol 客户端中重新上传。
4. 网站不支持上传或粘贴凭据，请不要在公共设备上导出或上传凭据。重新上传会覆盖云端配置文件并重建角色索引，历史签到记录保留但角色最近状态会重置。`;

function credentialMeta(status: string): { label: string; className: string; dot: string } {
  if (status === "ready") {
    return {
      label: "凭据就绪",
      className: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
      dot: "bg-emerald-500",
    };
  }
  if (status === "refreshable") {
    return {
      label: "可自动刷新",
      className: "bg-amber-500/14 text-amber-700 dark:text-amber-300",
      dot: "bg-amber-500",
    };
  }
  return {
    label: "凭据缺失",
    className: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
    dot: "bg-rose-500",
  };
}

function AccountRow({ account, onOpen }: { account: DataAccountSummary; onOpen: () => void }) {
  const meta = credentialMeta(account.credentialStatus);
  const total = Math.max(1, account.roleCount);
  return (
    <article className="glass-soft rounded-2xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-indigo-500 text-sm font-semibold text-white shadow-sm">
            {(account.nickname || account.userId || "A").slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-foreground">
              {account.nickname || "未命名账号"}
            </div>
            <div className="num mt-0.5 truncate text-[11px] text-default-400">
              userId：{account.userId}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${meta.className}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                {meta.label}
              </span>
              <span className="rounded-full bg-default-500/10 px-2.5 py-0.5 text-[11px] text-default-500">
                共 {account.roleCount} 个角色
              </span>
            </div>
          </div>
        </div>
        <Button
          size="sm"
          variant="flat"
          color="primary"
          endContent={<ArrowRight size={13} />}
          onPress={onOpen}
        >
          查看角色
        </Button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {(
          [
            { game: "endfield" as const, count: account.games.endfield, tone: "primary" as const },
            { game: "arknights" as const, count: account.games.arknights, tone: "info" as const },
          ]
        ).map((item) => (
          <div key={item.game} className="rounded-xl bg-default-500/[0.055] px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <GameBadge game={item.game} />
              <span className="num text-sm font-semibold text-foreground">{item.count}</span>
            </div>
            <MiniBar value={(item.count / total) * 100} tone={item.tone} className="mt-2" />
          </div>
        ))}
      </div>
    </article>
  );
}

export function DataPage() {
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const [data, setData] = useState<DataResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);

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
      addToast({
        title: "已撤回同意并删除全部云端数据",
        description: "登录账户保留，可随时在 EndProtocol 客户端中重新上传。",
        color: "success",
      });
      await load(false);
    } catch (err) {
      setRevokeOpen(false);
      addToast({ title: "删除云端数据失败", description: formatApiError(err), color: "danger" });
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

  const canRevoke = Boolean(data && (data.uploaded || data.consent.granted || data.accountCount > 0));
  const hasData = Boolean(data?.uploaded && data?.consent.granted);

  const confirmDescription = (
    <div className="space-y-3">
      <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] p-3 text-xs leading-5 text-rose-700 dark:text-rose-300">
        <ShieldAlert size={15} className="mt-0.5 shrink-0" />
        <span>
          撤回同意将永久删除云端保存的账号凭据、角色索引和全部签到记录，此操作不可恢复。您的登录账户本身不会被删除。
        </span>
      </div>
      <p className="text-xs leading-5 text-default-500">
        如果只想暂停自动签到，可以关闭总览页的“云端定时签到”开关，无需删除数据。
      </p>
    </div>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Cloud Data"
        title="云端数据"
        description="查看托管状态与账号摘要，或撤回同意并删除云端数据"
        updatedAt={updatedAt}
        actions={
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
        }
      />

      <div className="flex items-start gap-3 rounded-2xl border border-sky-500/20 bg-sky-500/[0.06] p-4">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-300">
          <ShieldCheck size={16} />
        </span>
        <div className="text-xs leading-5 text-sky-900/80 dark:text-sky-100/80">
          出于凭据安全考虑，本网站不支持上传、粘贴或编辑云端数据。请在 EndProtocol 客户端的「云端签到」页面中登录云服务、阅读并同意托管条款后完成首次上传或更新；上传完成后，数据会自动同步到这里。
        </div>
      </div>

      {loading && !data ? (
        <div className="glass-card rounded-2xl border p-5">
          <LoadingBlock rows={6} />
        </div>
      ) : null}

      {error ? (
        <div className="space-y-3">
          <ErrorState
            error={error}
            title={data ? "刷新云端数据状态失败" : "加载云端数据状态失败"}
            onRetry={() => void load()}
          />
          {!data ? (
            <div className="glass-card flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs leading-5 text-default-500">
                如果云端数据文件已损坏导致无法读取，可以直接清除云端数据，然后在 EndProtocol 客户端中重新上传。
              </div>
              <Button
                size="sm"
                variant="flat"
                color="danger"
                startContent={<Trash2 size={14} />}
                onPress={() => setRevokeOpen(true)}
              >
                清除云端数据
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {data ? (
        <>
          {/* 托管状态主卡 */}
          <section className="glass-card relative overflow-hidden rounded-2xl border p-5 sm:p-6">
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-primary/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-rose-500/15 blur-3xl" />
            <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex min-w-0 items-start gap-4">
                <span
                  className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${
                    hasData
                      ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                      : "bg-amber-500/14 text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {hasData ? <CloudUpload size={26} /> : <CloudOff size={26} />}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-semibold tracking-tight text-foreground">
                      {data.uploaded ? "已上传云端数据" : "尚未上传云端数据"}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        data.uploaded
                          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                          : "bg-default-500/10 text-default-500"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${data.uploaded ? "bg-emerald-500" : "bg-default-400"}`} />
                      {data.uploaded ? "云端已就绪" : "等待客户端上传"}
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-2xl text-xs leading-5 text-default-500">
                    {hasData
                      ? "凭据文件已保存在私有对象存储中，角色索引与签到任务已同步；网页端仅展示脱敏摘要，不回显任何 token。"
                      : "请在 EndProtocol 客户端中登录云服务、同意托管条款并上传账号数据。上传后即可在此查看账号摘要与角色状态。"}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        data.consent.granted
                          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                          : "bg-amber-500/14 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {data.consent.granted ? <Check size={12} /> : <ShieldAlert size={12} />}
                      {data.consent.granted ? "已同意托管" : "未同意托管"}
                    </span>
                    {user?.cloudEnabled && data.uploaded ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/12 px-2.5 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                        定时签到已开启
                      </span>
                    ) : null}
                    <span className="num rounded-full bg-default-500/10 px-2.5 py-1 text-[11px] font-medium text-default-500">
                      {data.uploaded ? `数据版本 v${data.revision}` : "尚无数据版本"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-4 lg:w-[430px]">
                {[
                  { label: "账号数量", value: String(data.accountCount), icon: UserRound },
                  { label: "角色数量", value: String(data.roleCount), icon: Database },
                  { label: "数据版本", value: data.uploaded ? `v${data.revision}` : "—", icon: FileCheck2 },
                  { label: "最近上传", value: data.uploadedAt ? formatDateTime(data.uploadedAt).slice(5, 10) : "—", icon: HardDrive },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="glass-soft rounded-2xl px-3 py-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-default-400">
                        <Icon size={12} />
                        {item.label}
                      </div>
                      <div className="num mt-1.5 truncate text-lg font-semibold leading-6 text-foreground" title={item.value}>
                        {item.value}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {consentVersionMismatch ? (
              <div className="relative mt-4 flex flex-col gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-xs leading-5 text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:text-amber-200">
                <span>
                  当前同意的条款版本为 {data.consent.version}，最新要求版本为 {requiredVersion}。请在 EndProtocol 客户端中重新上传数据并同意最新条款。
                </span>
                <Button size="sm" variant="flat" color="warning" onPress={() => navigate("/")}>
                  前往总览
                </Button>
              </div>
            ) : null}
            {!data.consent.granted ? (
              <div className="relative mt-4 flex items-start gap-2 rounded-xl border border-sky-500/20 bg-sky-500/[0.06] px-4 py-3 text-xs leading-5 text-sky-900/80 dark:text-sky-100/80">
                <ShieldAlert size={14} className="mt-0.5 shrink-0" />
                尚未同意云端数据托管。请在 EndProtocol 客户端中完成登录与授权上传后，再开启云端定时签到。
              </div>
            ) : null}
          </section>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <SectionCard
              className="xl:col-span-8"
              title="已托管账号摘要"
              subtitle="接口仅返回账号摘要，不会回显 cred、token 或 hytoken"
              icon={UserRound}
              action={
                <span className="rounded-full bg-default-500/10 px-2.5 py-1 text-[11px] text-default-500">
                  {data.accounts.length} 个账号
                </span>
              }
            >
              {data.accounts.length > 0 ? (
                <div className="space-y-3">
                  {data.accounts.map((account) => (
                    <AccountRow
                      key={account.userId}
                      account={account}
                      onOpen={() => navigate(`/roles?search=${encodeURIComponent(account.userId)}`)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={CloudUpload}
                  title="还没有已托管的账号数据"
                  description="请打开 EndProtocol 客户端，在「云端签到」页面登录并完成上传；上传成功后这里会显示账号与角色摘要。"
                />
              )}
            </SectionCard>

            <SectionCard
              className="xl:col-span-4"
              title="托管信息"
              subtitle="条款版本、同意时间与存储位置"
              icon={KeyRound}
            >
              <div className="space-y-1">
                {[
                  { label: "数据版本", value: data.uploaded ? `v${data.revision}` : "—" },
                  { label: "当前同意条款", value: data.consent.version ?? "—" },
                  { label: "最新要求条款", value: requiredVersion ?? "—" },
                  { label: "同意时间", value: formatDateTime(data.consent.grantedAt) },
                  { label: "撤回时间", value: formatDateTime(data.consent.revokedAt) },
                  { label: "最近上传时间", value: formatDateTime(data.uploadedAt) },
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

              <div className="mt-4 rounded-2xl border hairline bg-default-500/[0.04] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <ShieldCheck size={14} className="text-emerald-500" />
                  存储与安全
                </div>
                <div className="mt-2.5 space-y-2 text-[11px] leading-4 text-default-500">
                  <div className="flex items-start justify-between gap-3">
                    <span>凭据文件</span>
                    <span className="text-right font-medium text-foreground">Cloudflare R2 私有桶</span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>索引与任务</span>
                    <span className="text-right font-medium text-foreground">Cloudflare D1</span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>网页端上传</span>
                    <span className="text-right font-medium text-foreground">已禁用（仅客户端）</span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>凭据明文回显</span>
                    <span className="text-right font-medium text-foreground">不提供</span>
                  </div>
                </div>
              </div>
            </SectionCard>
          </div>

          <SectionCard
            title="在客户端中上传或更新数据"
            subtitle="网页端只读展示与开关控制，上传必须由 EndProtocol 客户端完成"
            icon={CloudUpload}
          >
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {
                  step: "01",
                  title: "打开「云端签到」",
                  text: "在 EndProtocol 侧边栏进入云端签到页，确认服务地址（默认托管服务，自托管时改为自己的 URL）。",
                },
                {
                  step: "02",
                  title: "登录并完成人机验证",
                  text: "使用本网站注册的邮箱和密码登录，并按提示完成 Cloudflare Turnstile 验证。",
                },
                {
                  step: "03",
                  title: "同意条款并上传",
                  text: "阅读并勾选云端托管说明后点击「上传到云端」，客户端会读取本地账号凭据与角色并加密传输。",
                },
                {
                  step: "04",
                  title: "返回控制台查看",
                  text: "上传成功后返回本网站，即可查看托管状态、调整角色签到开关、查看历史与数据分析。",
                },
              ].map((item) => (
                <div key={item.step} className="glass-soft relative overflow-hidden rounded-2xl p-4">
                  <div className="num text-[11px] font-semibold tracking-widest text-primary">{item.step}</div>
                  <div className="mt-1.5 text-sm font-semibold text-foreground">{item.title}</div>
                  <p className="mt-1.5 text-[11px] leading-5 text-default-500">{item.text}</p>
                </div>
              ))}
            </div>

            <div className="mt-4">
              <Accordion
                variant="splitted"
                selectionMode="multiple"
                className="gap-2 px-0"
                itemClasses={{
                  base: "glass-soft rounded-2xl border hairline shadow-none px-1",
                  title: "text-sm font-semibold",
                  subtitle: "text-[11px] text-default-400",
                  trigger: "py-3.5",
                  content: "pb-4 pt-0",
                }}
              >
                <AccordionItem
                  key="consent"
                  aria-label="查看云端数据托管说明"
                  title="查看云端数据托管说明"
                  subtitle="上传前请在客户端阅读并同意以下条款"
                >
                  <div className="whitespace-pre-line text-xs leading-6 text-default-600 dark:text-default-300">
                    {CONSENT_TEXT}
                  </div>
                  <div className="mt-3 rounded-xl bg-default-500/[0.06] px-3.5 py-2.5 text-[11px] leading-5 text-default-500">
                    API 文档中的上传端点同样要求请求头{" "}
                    <code className="rounded bg-default-500/10 px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                      X-EndProtocol-Client: endprotocol
                    </code>
                    ，浏览器页面无法设置该自定义头并被服务端拒绝（403 CLIENT_UPLOAD_REQUIRED）。
                  </div>
                </AccordionItem>
              </Accordion>
            </div>
          </SectionCard>

          <section className="glass-card rounded-2xl border border-rose-500/25 p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-600 dark:text-rose-400">
                  <Trash2 size={18} />
                </span>
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-rose-600 dark:text-rose-400">
                    撤回同意并删除云端数据
                  </h2>
                  <p className="mt-1 max-w-2xl text-xs leading-5 text-default-500">
                    删除云端保存的账号凭据、角色索引和全部签到历史，同时撤回托管同意并关闭基于数据的云端签到。登录账户保留，可随时在 EndProtocol 客户端中重新上传数据。
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="flat"
                color="danger"
                startContent={<Trash2 size={14} />}
                isDisabled={revoking || !canRevoke}
                onPress={() => setRevokeOpen(true)}
              >
                撤回同意并删除云端数据
              </Button>
            </div>
          </section>
        </>
      ) : null}

      <ConfirmDialog
        isOpen={revokeOpen}
        title="撤回同意并删除全部云端数据？"
        description={confirmDescription}
        confirmLabel="删除云端数据"
        tone="danger"
        loading={revoking}
        onConfirm={() => void handleRevoke()}
        onClose={() => setRevokeOpen(false)}
      />
    </div>
  );
}

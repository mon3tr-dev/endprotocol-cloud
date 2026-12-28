import { Skeleton } from "@heroui/react";
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Circle,
  Loader2,
  RefreshCw,
  SkipForward,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { formatApiError } from "../api";
import { gameLabels } from "../format";
import type { CheckinStatus, Game, RunKind, RunStatus } from "../types";

/* ------------------------------------------------------------------ */
/* 品牌标识                                                            */
/* ------------------------------------------------------------------ */

export function BrandMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-2xl border border-black/5 bg-white/90 p-1.5 shadow-sm dark:border-white/10 dark:bg-white/[0.06] ${className}`}
      style={{ width: size, height: size }}
    >
      <img src="/app-icon.png" alt="EndProtocol" className="h-full w-full object-contain" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 页面标题                                                            */
/* ------------------------------------------------------------------ */

export function PageHeader({
  title,
  description,
  eyebrow,
  updatedAt,
  actions,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  updatedAt?: Date | null;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
            {eyebrow}
          </div>
        ) : null}
        <h1 className="text-[1.7rem] font-semibold leading-tight tracking-tight text-foreground sm:text-[2rem]">
          {title}
        </h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-default-500">
          {description ? <span>{description}</span> : null}
          {updatedAt !== undefined ? <LastUpdated at={updatedAt ?? null} /> : null}
        </div>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function LastUpdated({ label = "最后更新", at }: { label?: string; at: Date | null }) {
  return (
    <span className="num inline-flex items-center gap-1 text-xs text-default-400">
      <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500/80" />
      {label}：
      {at
        ? new Intl.DateTimeFormat("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
          }).format(at)
        : "—"}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* 卡片容器                                                            */
/* ------------------------------------------------------------------ */

export function SectionCard({
  title,
  subtitle,
  icon: Icon,
  action,
  children,
  className = "",
  bodyClassName = "",
  padded = true,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  padded?: boolean;
}) {
  return (
    <section className={`glass-card rounded-2xl border ${className}`}>
      {title || action ? (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="flex min-w-0 items-start gap-3">
            {Icon ? (
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon size={16} />
              </span>
            ) : null}
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold leading-6 tracking-tight text-foreground">
                {title}
              </h2>
              {subtitle ? (
                <div className="mt-0.5 text-xs leading-5 text-default-500">{subtitle}</div>
              ) : null}
            </div>
          </div>
          {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
        </header>
      ) : null}
      <div className={`${padded ? "px-5 pb-5 sm:px-6 sm:pb-6" : ""} ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 统计卡片                                                            */
/* ------------------------------------------------------------------ */

export type StatTone = "default" | "primary" | "success" | "info" | "warning" | "danger";

const STAT_TONES: Record<StatTone, { icon: string; bar: string; value: string; glow: string }> = {
  default: {
    icon: "bg-default-500/10 text-default-600 dark:text-default-300",
    bar: "from-slate-400/70 to-slate-500/40",
    value: "text-foreground",
    glow: "from-slate-400/10",
  },
  primary: {
    icon: "bg-primary/12 text-primary",
    bar: "from-indigo-500 to-violet-500",
    value: "text-foreground",
    glow: "from-indigo-500/15",
  },
  success: {
    icon: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
    bar: "from-emerald-500 to-teal-400",
    value: "text-emerald-600 dark:text-emerald-400",
    glow: "from-emerald-500/15",
  },
  info: {
    icon: "bg-sky-500/12 text-sky-600 dark:text-sky-400",
    bar: "from-sky-500 to-cyan-400",
    value: "text-sky-600 dark:text-sky-400",
    glow: "from-sky-500/15",
  },
  warning: {
    icon: "bg-amber-500/14 text-amber-600 dark:text-amber-400",
    bar: "from-amber-500 to-orange-400",
    value: "text-amber-600 dark:text-amber-400",
    glow: "from-amber-500/15",
  },
  danger: {
    icon: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
    bar: "from-rose-500 to-pink-500",
    value: "text-rose-600 dark:text-rose-400",
    glow: "from-rose-500/15",
  },
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  mutedValue = false,
  onClick,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: StatTone;
  mutedValue?: boolean;
  onClick?: () => void;
}) {
  const palette = STAT_TONES[tone];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`glass-card group relative overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 ${
        onClick ? "cursor-pointer hover:-translate-y-0.5 hover:border-primary/30" : ""
      }`}
    >
      <div
        className={`pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-gradient-to-br ${palette.glow} to-transparent blur-2xl`}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-xs font-medium text-default-500">{label}</div>
          <div
            className={`num mt-1.5 text-[1.7rem] font-semibold leading-none tracking-tight ${
              mutedValue ? "text-default-400 dark:text-default-500" : palette.value
            }`}
          >
            {value}
          </div>
        </div>
        {Icon ? (
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${palette.icon}`}>
            <Icon size={17} />
          </span>
        ) : null}
      </div>
      {hint ? <div className="relative mt-2.5 text-[11px] leading-4 text-default-400">{hint}</div> : null}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r ${palette.bar} opacity-60`}
      />
    </Tag>
  );
}

/* ------------------------------------------------------------------ */
/* 徽标                                                                */
/* ------------------------------------------------------------------ */

type StatusValue = CheckinStatus | RunStatus | "never" | null | undefined;

export function StatusChip({
  status,
  size = "sm",
}: {
  status: StatusValue;
  size?: "sm" | "md";
}) {
  let color: "default" | "primary" | "success" | "warning" | "danger" = "default";
  let label = "未签到";
  let Icon: LucideIcon = Circle;
  let spin = false;

  switch (status) {
    case "success":
      color = "success";
      label = "成功";
      Icon = CheckCircle2;
      break;
    case "completed":
      color = "success";
      label = "已完成";
      Icon = CheckCircle2;
      break;
    case "already_signed":
      color = "primary";
      label = "已签到";
      Icon = CheckCheck;
      break;
    case "failed":
      color = "danger";
      label = "失败";
      Icon = XCircle;
      break;
    case "running":
      color = "primary";
      label = "运行中";
      Icon = Loader2;
      spin = true;
      break;
    case "skipped":
      color = "warning";
      label = "已跳过";
      Icon = SkipForward;
      break;
    default:
      break;
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full font-medium ${
        size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]"
      } ${STATUS_CLASS[color]}`}
    >
      <Icon size={size === "md" ? 14 : 12} className={spin ? "animate-spin" : ""} />
      {label}
    </span>
  );
}

const STATUS_CLASS: Record<string, string> = {
  success: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  primary: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300",
  warning: "bg-amber-500/14 text-amber-700 dark:text-amber-300",
  danger: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
  default: "bg-default-500/10 text-default-500",
};

export function GameBadge({ game, className = "" }: { game: Game; className?: string }) {
  const isEndfield = game === "endfield";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
        isEndfield
          ? "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300"
          : "bg-sky-500/12 text-sky-700 dark:text-sky-300"
      } ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${isEndfield ? "bg-indigo-500" : "bg-sky-500"}`}
      />
      {gameLabels[game]}
    </span>
  );
}

export function KindBadge({ kind }: { kind: RunKind }) {
  const map: Record<RunKind, string> = {
    schedule: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300",
    retry: "bg-amber-500/14 text-amber-700 dark:text-amber-300",
    manual: "bg-slate-500/12 text-slate-700 dark:text-slate-300",
  };
  const label: Record<RunKind, string> = { schedule: "定时", retry: "重试", manual: "手动" };
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${map[kind]}`}
    >
      {label[kind]}
    </span>
  );
}

export function RoleAvatar({
  name,
  game,
  size = "md",
}: {
  name: string;
  game: Game;
  size?: "sm" | "md" | "lg";
}) {
  const initial = (name || "?").trim().slice(0, 1).toUpperCase();
  const dimension = size === "lg" ? "h-12 w-12 text-base" : size === "sm" ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm";
  const palette =
    game === "endfield"
      ? "from-indigo-500/85 to-violet-500/85"
      : "from-sky-500/85 to-cyan-500/85";
  return (
    <span
      className={`flex ${dimension} shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${palette} font-semibold text-white shadow-sm`}
    >
      {initial}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* 状态视图                                                            */
/* ------------------------------------------------------------------ */

export function ErrorState({
  error,
  title = "加载失败",
  onRetry,
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-500/12 text-rose-500">
          <AlertTriangle size={16} />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-rose-700 dark:text-rose-300">{title}</div>
          <div className="mt-0.5 break-words text-xs leading-5 text-default-500">
            {formatApiError(error)}
          </div>
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-500/10 sm:self-auto dark:text-rose-300"
        >
          <RefreshCw size={13} />
          重试
        </button>
      ) : null}
    </div>
  );
}

export function LoadingBlock({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <div className={`space-y-3 ${className}`} aria-label="加载中" aria-busy="true">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-10 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
      {Icon ? (
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-default-500/10 text-default-400">
          <Icon size={22} />
        </span>
      ) : null}
      <div className="text-sm font-semibold text-foreground">{title}</div>
      {description ? (
        <p className="mt-1.5 max-w-md text-xs leading-5 text-default-500">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 小进度条                                                            */
/* ------------------------------------------------------------------ */

export function MiniBar({
  value,
  tone = "primary",
  className = "",
}: {
  value: number;
  tone?: "primary" | "success" | "warning" | "danger" | "info";
  className?: string;
}) {
  const colors: Record<string, string> = {
    primary: "from-indigo-500 to-violet-500",
    success: "from-emerald-500 to-teal-400",
    warning: "from-amber-500 to-orange-400",
    danger: "from-rose-500 to-pink-500",
    info: "from-sky-500 to-cyan-400",
  };
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-default-500/12 ${className}`}>
      <div
        className={`h-full rounded-full bg-gradient-to-r ${colors[tone]} transition-all duration-500`}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

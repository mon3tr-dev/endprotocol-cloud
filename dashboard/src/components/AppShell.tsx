import { Button, Drawer, DrawerBody, DrawerContent, Tooltip } from "@heroui/react";
import {
  Activity,
  ChartNoAxesCombined,
  CloudUpload,
  Gamepad2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { useThemeMode } from "../ThemeModeContext";
import { formatTime, shanghaiDateKey } from "../format";
import { BrandMark } from "./ui";

interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: "总览", path: "/", icon: LayoutDashboard, description: "今日签到与定时任务" },
  { label: "角色", path: "/roles", icon: UsersRound, description: "角色列表与签到开关" },
  { label: "游戏数据", path: "/gamedata", icon: Gamepad2, description: "角色、基建、帝江号与地区数据" },
  { label: "签到记录", path: "/runs", icon: History, description: "任务历史与逐角色结果" },
  { label: "数据分析", path: "/analytics", icon: ChartNoAxesCombined, description: "趋势、分布与耗时" },
  { label: "云端数据", path: "/data", icon: CloudUpload, description: "托管状态与账号摘要" },
  { label: "设置", path: "/settings", icon: Settings, description: "资料、安全与外观" },
  { label: "管理后台", path: "/admin", icon: ShieldCheck, description: "用户、注册开关与全站数据监管", adminOnly: true },
];

function useNavItems(): NavItem[] {
  const { user } = useAuth();
  return NAV_ITEMS.filter((item) => !item.adminOnly || Boolean(user?.isAdmin));
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const location = useLocation();
  const items = useNavItems();
  return (
    <nav className="flex flex-col gap-1" aria-label="主导航">
      {items.map((item) => {
        const active =
          item.path === "/" ? location.pathname === "/" : location.pathname.startsWith(item.path);
        const Icon = item.icon;
        return (
          <NavLink
            key={item.path}
            to={item.path}
            onClick={onNavigate}
            className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200 ${
              active
                ? "bg-primary/10 font-semibold text-primary shadow-[inset_0_0_0_1px_rgba(99,102,241,0.16)]"
                : "font-medium text-default-600 hover:bg-default-500/10 hover:text-foreground"
            }`}
          >
            {active ? (
              <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-primary" />
            ) : null}
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-default-500/10 text-default-500 group-hover:text-foreground"
              }`}
            >
              <Icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block leading-5">{item.label}</span>
            </span>
            {active ? <span className="h-1.5 w-1.5 rounded-full bg-primary" /> : null}
          </NavLink>
        );
      })}
    </nav>
  );
}

function CloudStatusCard() {
  const { user } = useAuth();
  const hasData = Boolean(user?.consentGranted && user?.dataUploadedAt);
  return (
    <div className="glass-soft rounded-2xl p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-default-400">
          云端数据
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
            hasData
              ? user?.cloudEnabled
                ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
                : "bg-sky-500/12 text-sky-600 dark:text-sky-300"
              : "bg-amber-500/14 text-amber-600 dark:text-amber-300"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              hasData ? (user?.cloudEnabled ? "bg-emerald-500" : "bg-sky-500") : "bg-amber-500"
            }`}
          />
          {hasData ? (user?.cloudEnabled ? "定时签到中" : "已暂停") : "尚未上传"}
        </span>
      </div>
      {user ? (
        <div className="mt-2.5 flex items-center gap-2">
          <div className="num rounded-lg bg-default-500/10 px-2 py-1 text-xs font-semibold text-foreground">
            {user.accountCount} <span className="font-normal text-default-500">账号</span>
          </div>
          <div className="num rounded-lg bg-default-500/10 px-2 py-1 text-xs font-semibold text-foreground">
            {user.roleCount} <span className="font-normal text-default-500">角色</span>
          </div>
          {hasData ? (
            <div className="num rounded-lg bg-default-500/10 px-2 py-1 text-xs font-semibold text-foreground">
              v{user.dataRevision}
            </div>
          ) : null}
        </div>
      ) : null}
      <p className="mt-2.5 text-[11px] leading-4 text-default-500 dark:text-default-400">
        {hasData
          ? "每日 08:00 自动签到，16:00 仅重试失败角色。"
          : "请在 EndProtocol 客户端完成授权与上传。"}
      </p>
    </div>
  );
}

function SidebarInner({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 pb-5 pt-5">
        <BrandMark size={42} />
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold leading-5 tracking-tight">
            EndProtocol
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-default-400">
              Cloud
            </span>
            <span className="codename-accent-text text-[13px] font-semibold">wafarin</span>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-default-400">
          工作台
        </div>
        <NavList onNavigate={onNavigate} />

        <div className="mt-6 px-1">
          <div className="rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/[0.08] via-transparent to-rose-500/[0.06] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <Activity size={14} className="text-primary" />
              签到节奏
            </div>
            <div className="mt-2.5 space-y-2 text-[11px] leading-4 text-default-500">
              <div className="flex items-center justify-between gap-2">
                <span>主签到</span>
                <span className="num font-semibold text-foreground">08:00</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>失败重试</span>
                <span className="num font-semibold text-foreground">16:00</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>时区</span>
                <span className="font-semibold text-foreground">Asia/Shanghai</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t hairline px-4 py-4">
        <CloudStatusCard />
        <p className="px-1 text-center text-[10px] leading-4 text-default-400">
          EndProtocol Cloud · 自托管云端签到
        </p>
      </div>
    </div>
  );
}

function Topbar({ onOpenMobile }: { onOpenMobile: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { mode, toggleMode } = useThemeMode();
  const [clock, setClock] = useState(() => formatTime(Date.now()));

  useEffect(() => {
    const timer = window.setInterval(() => setClock(formatTime(Date.now())), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const current = NAV_ITEMS.find((item) =>
    item.path === "/" ? location.pathname === "/" : location.pathname.startsWith(item.path),
  );
  return (
    <header className="topbar-glass sticky top-0 z-30 border-b hairline">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Button
          isIconOnly
          size="sm"
          variant="light"
          className="text-default-600 lg:hidden"
          aria-label="打开导航"
          onPress={onOpenMobile}
        >
          <Menu size={19} />
        </Button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-default-400">
            <span className="hidden sm:inline">控制台</span>
            <span className="hidden text-default-300 sm:inline">/</span>
            <span className="truncate font-medium text-default-600 dark:text-default-300">
              {current?.label ?? "总览"}
            </span>
          </div>
          <div className="mt-0.5 hidden truncate text-[11px] text-default-400 sm:block">
            {current?.description}
          </div>
        </div>

        <div className="hidden items-center gap-1.5 rounded-full border hairline bg-default-500/[0.06] px-3 py-1.5 text-[11px] text-default-500 md:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 pulse-dot" />
          <span className="num font-medium text-foreground">{shanghaiDateKey()}</span>
          <span className="num">{clock}</span>
          <span className="text-default-400">UTC+8</span>
        </div>

        <Tooltip content={mode === "dark" ? "切换浅色主题" : "切换深色主题"} placement="bottom">
          <Button
            isIconOnly
            size="sm"
            variant="flat"
            color="default"
            aria-label="切换主题"
            onPress={toggleMode}
          >
            {mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </Button>
        </Tooltip>

        {user ? (
          <div className="hidden items-center gap-2 rounded-full border hairline bg-default-500/[0.06] py-1 pl-1 pr-3 sm:flex">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-indigo-500 text-xs font-semibold text-white">
              {(user.displayName || user.email || "U").slice(0, 1).toUpperCase()}
            </span>
            <span className="max-w-[160px] truncate text-xs font-medium text-default-600 dark:text-default-300">
              {user.displayName || user.email}
            </span>
          </div>
        ) : null}

        <Tooltip content="退出登录" placement="bottom">
          <Button
            isIconOnly
            size="sm"
            variant="flat"
            color="danger"
            aria-label="退出登录"
            onPress={() => {
              void signOut().then(() => navigate("/login", { replace: true }));
            }}
          >
            <LogOut size={16} />
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="app-shell relative min-h-screen text-foreground">
      <div className="relative z-10 flex min-h-screen">
        <aside className="sidebar-glass sticky top-0 hidden h-screen w-[264px] shrink-0 border-r hairline lg:block">
          <SidebarInner />
        </aside>

        <Drawer
          isOpen={mobileOpen}
          onOpenChange={setMobileOpen}
          placement="left"
          size="xs"
          classNames={{
            base: "bg-background/95 backdrop-blur-xl",
            body: "p-0",
          }}
        >
          <DrawerContent>
            {() => (
              <DrawerBody className="p-0">
                <SidebarInner onNavigate={() => setMobileOpen(false)} />
              </DrawerBody>
            )}
          </DrawerContent>
        </Drawer>

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar onOpenMobile={() => setMobileOpen(true)} />
          <main className="flex-1">
            <div className="mx-auto w-full max-w-[1480px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}

export function ShellLink({
  to,
  children,
  className = "",
}: {
  to: string;
  children: ReactNode;
  className?: string;
}) {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(to)} className={className}>
      {children}
    </button>
  );
}

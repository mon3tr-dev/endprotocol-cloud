import { Button, Drawer, DrawerBody, DrawerContent, Tooltip } from "@heroui/react";
import {
  Activity,
  ChartNoAxesCombined,
  CloudUpload,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { GAME_ORDER, useActiveGame } from "../GameContext";
import { gamePagePath, gamePagesFor } from "../game-pages";
import { useThemeMode } from "../ThemeModeContext";
import { formatTime, gameLabels, shanghaiDateKey } from "../format";
import { AccountAvatar, BrandMark } from "./ui";

interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
  adminOnly?: boolean;
  exact?: boolean;
}

/** 与游戏无关的栏目：仪表盘 / 签到记录 / 数据分析 / 云端数据（服务状态）。 */
const WORKSPACE_NAV: NavItem[] = [
  { label: "仪表盘", path: "/", icon: LayoutDashboard, description: "今日签到与定时任务", exact: true },
  { label: "签到记录", path: "/runs", icon: History, description: "任务历史与逐角色结果" },
  { label: "数据分析", path: "/analytics", icon: ChartNoAxesCombined, description: "趋势、分布与耗时" },
  { label: "服务状态", path: "/data", icon: CloudUpload, description: "托管状态与服务信息" },
];

function isItemActive(location: ReturnType<typeof useLocation>, item: NavItem): boolean {
  const pathname = location.pathname;
  if (item.path === "/") return pathname === "/";
  if (item.exact) return pathname === item.path || pathname === `${item.path}/`;
  return pathname === item.path || pathname.startsWith(`${item.path}/`);
}

function NavRow({
  item,
  onNavigate,
}: {
  item: NavItem;
  onNavigate?: () => void;
}) {
  const location = useLocation();
  const active = isItemActive(location, item);
  const Icon = item.icon;
  return (
    <NavLink
      to={item.path}
      onClick={onNavigate}
      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200 ${
        active
          ? "bg-primary/10 font-semibold text-primary shadow-[inset_0_0_0_1px_rgba(99,102,241,0.16)]"
          : "font-medium text-foreground/80 hover:bg-default-500/10 hover:text-foreground"
      }`}
    >
      <Icon
        size={19}
        className={
          active
            ? "shrink-0 text-primary"
            : "shrink-0 text-default-500 transition-transform duration-200 group-hover:scale-110"
        }
      />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {active ? <span className="h-1.5 w-1.5 rounded-full bg-primary" /> : null}
    </NavLink>
  );
}

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5" aria-label="主导航">
      {items.map((item) => (
        <NavRow key={item.path} item={item} onNavigate={onNavigate} />
      ))}
    </nav>
  );
}

function GameSwitch({ onNavigate }: { onNavigate?: () => void }) {
  const { activeGame, setActiveGame } = useActiveGame();
  return (
    <div className="mb-4 px-0.5">
      <div className="mb-1.5 flex items-center justify-between px-2">
        <span className="text-[11px] font-semibold text-default-500">当前游戏</span>
        <span className="text-[10px] text-default-400">仅影响角色与游戏数据</span>
      </div>
      <div
        className="grid grid-cols-2 gap-1 rounded-xl border hairline bg-default-500/[0.06] p-1"
        role="tablist"
        aria-label="切换游戏"
      >
        {GAME_ORDER.map((game) => {
          const active = game === activeGame;
          return (
            <button
              key={game}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveGame(game);
                onNavigate?.();
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-all duration-200 ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-default-500 hover:bg-default-500/10 hover:text-foreground"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  game === "endfield" ? "bg-indigo-400" : "bg-sky-400"
                } ${active ? "ring-2 ring-white/30" : ""}`}
              />
              {gameLabels[game]}
            </button>
          );
        })}
      </div>
    </div>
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

function UserCard({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const hasData = Boolean(user?.consentGranted && user?.dataUploadedAt);
  if (!user) return null;
  return (
    <div className="px-3 pb-3">
      <button
        type="button"
        onClick={() => {
          navigate("/settings");
          onNavigate?.();
        }}
        className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-default-500/[0.07]"
      >
        <AccountAvatar name={user.displayName || user.email || "U"} src={user.avatarUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">
            {user.displayName || user.email}
          </div>
          <div className="truncate text-[11px] text-default-500">
            {user.isAdmin ? "管理员 · " : ""}
            {hasData ? `云端已托管 v${user.dataRevision}` : "尚未上传云端数据"}
          </div>
        </div>
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${
            hasData ? (user.cloudEnabled ? "bg-emerald-500" : "bg-sky-500") : "bg-amber-500"
          }`}
        />
      </button>
    </div>
  );
}

function SidebarInner({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const { activeGame } = useActiveGame();
  const { mode, toggleMode } = useThemeMode();
  const navigate = useNavigate();

  const gameNav = useMemo<NavItem[]>(() => {
    const pages = gamePagesFor(activeGame);
    return [
      {
        label: "角色",
        path: "/roles",
        icon: Activity,
        description: "角色列表与云端签到开关",
      },
      {
        label: "抽卡记录",
        path: "/gacha",
        icon: Sparkles,
        description: "浏览器端同步与云端抽卡记录",
      },
      ...pages.map((page) => ({
        label: page.label,
        path: gamePagePath(page),
        icon: page.icon,
        description: page.description,
        exact: page.path === "",
      })),
    ];
  }, [activeGame]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 pb-3 pt-5">
        <BrandMark size={40} />
        <div className="min-w-0 flex-1">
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

      <UserCard onNavigate={onNavigate} />

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-default-400">
          工作台
        </div>
        <NavList items={WORKSPACE_NAV} onNavigate={onNavigate} />

        <div className="mt-5">
          <GameSwitch onNavigate={onNavigate} />
          <div className="mb-1.5 flex items-center justify-between px-3">
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-default-400">
              {gameLabels[activeGame]}
            </span>
            <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
              游戏视图
            </span>
          </div>
          <NavList items={gameNav} onNavigate={onNavigate} />
        </div>
      </div>

      <div className="space-y-3 border-t hairline px-4 py-4">
        <CloudStatusCard />
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              navigate("/settings");
              onNavigate?.();
            }}
            className="flex items-center justify-center gap-2 rounded-xl border hairline bg-default-500/[0.04] px-2 py-2 text-xs font-medium text-foreground/80 transition hover:bg-default-500/10 hover:text-foreground"
          >
            <Settings size={15} />
            设置
          </button>
          {user?.isAdmin ? (
            <button
              type="button"
              onClick={() => {
                navigate("/admin");
                onNavigate?.();
              }}
              className="flex items-center justify-center gap-2 rounded-xl border hairline bg-default-500/[0.04] px-2 py-2 text-xs font-medium text-foreground/80 transition hover:bg-default-500/10 hover:text-foreground"
            >
              <ShieldCheck size={15} />
              管理后台
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleMode}
              className="flex items-center justify-center gap-2 rounded-xl border hairline bg-default-500/[0.04] px-2 py-2 text-xs font-medium text-foreground/80 transition hover:bg-default-500/10 hover:text-foreground"
            >
              {mode === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              {mode === "dark" ? "浅色" : "深色"}
            </button>
          )}
        </div>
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
  const { activeGame } = useActiveGame();
  const { mode, toggleMode } = useThemeMode();
  const [clock, setClock] = useState(() => formatTime(Date.now()));

  useEffect(() => {
    const timer = window.setInterval(() => setClock(formatTime(Date.now())), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const current = useMemo(() => {
    const workspace = WORKSPACE_NAV.find((item) => isItemActive(location, item));
    if (workspace) return workspace;
    if (location.pathname.startsWith("/roles")) {
      return { label: "角色", description: "角色列表与云端签到开关" };
    }
    if (location.pathname.startsWith("/gacha")) {
      return { label: "抽卡记录", description: "浏览器端同步与云端抽卡记录" };
    }
    const page = gamePagesFor(activeGame).find((item) => {
      const path = gamePagePath(item);
      return item.path === "" ? location.pathname === "/game-data" : location.pathname === path;
    });
    if (page) return { label: page.label, description: page.description };
    if (location.pathname.startsWith("/settings")) {
      return { label: "设置", description: "资料、安全与外观" };
    }
    return null;
  }, [activeGame, location]);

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
              {current?.label ?? "仪表盘"}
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
            <AccountAvatar name={user.displayName || user.email || "U"} src={user.avatarUrl} size="md" />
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
        <aside className="sidebar-glass sticky top-0 hidden h-screen w-72 shrink-0 border-r hairline lg:block">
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

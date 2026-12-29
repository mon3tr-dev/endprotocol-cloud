import { Button, Drawer, DrawerBody, DrawerContent, Tooltip } from "@heroui/react";
import {
  Activity,
  ArrowLeft,
  Database,
  History,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../AuthContext";
import { useThemeMode } from "../../ThemeModeContext";
import { AccountAvatar, BrandMark } from "../../components/ui";

interface AdminNavItem {
  label: string;
  path: string;
  description: string;
  icon: LucideIcon;
  exact?: boolean;
}

const ADMIN_NAV: AdminNavItem[] = [
  { label: "总览", path: "/admin", description: "用户、角色与任务概况", icon: Activity, exact: true },
  { label: "用户管理", path: "/admin/users", description: "封禁、解封与删除账号", icon: UsersRound },
  { label: "角色监管", path: "/admin/roles", description: "跨用户查看全部角色与凭据状态", icon: Database },
  { label: "签到记录", path: "/admin/runs", description: "全站签到任务与逐角色结果", icon: History },
  { label: "审计日志", path: "/admin/audit", description: "管理员操作留痕", icon: ShieldCheck },
];

function isActive(location: ReturnType<typeof useLocation>, item: AdminNavItem): boolean {
  if (item.exact) return location.pathname === item.path || location.pathname === `${item.path}/`;
  return location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
}

function AdminNavRow({ item, onNavigate }: { item: AdminNavItem; onNavigate?: () => void }) {
  const location = useLocation();
  const active = isActive(location, item);
  const Icon = item.icon;
  return (
    <NavLink
      to={item.path}
      end={item.exact}
      onClick={onNavigate}
      className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200 ${
        active
          ? "bg-indigo-500/20 font-semibold text-white shadow-[inset_0_0_0_1px_rgba(129,140,248,0.35)]"
          : "font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
      }`}
    >
      <Icon
        size={19}
        className={active ? "shrink-0 text-indigo-300" : "shrink-0 text-zinc-500 group-hover:text-zinc-300"}
      />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {active ? <span className="h-1.5 w-1.5 rounded-full bg-indigo-300" /> : null}
    </NavLink>
  );
}

function AdminSidebarInner({ onNavigate }: { onNavigate?: () => void }) {
  const { user, signOut } = useAuth();
  const { mode, toggleMode } = useThemeMode();
  const navigate = useNavigate();

  return (
    <div className="flex h-full flex-col bg-zinc-950 text-zinc-100">
      <div className="flex items-center gap-3 px-5 pb-3 pt-5">
        <BrandMark size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold leading-5 tracking-tight">
            EndProtocol
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-indigo-300">
              <ShieldCheck size={11} />
              Admin
            </span>
            <span className="text-[11px] font-medium text-zinc-500">管理控制台</span>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          navigate("/");
          onNavigate?.();
        }}
        className="mx-3 mb-3 flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
      >
        <ArrowLeft size={15} />
        返回用户面板
      </button>

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
          管理员面板
        </div>
        <nav className="flex flex-col gap-0.5" aria-label="管理后台导航">
          {ADMIN_NAV.map((item) => (
            <AdminNavRow key={item.path} item={item} onNavigate={onNavigate} />
          ))}
        </nav>
      </div>

      <div className="space-y-3 border-t border-white/10 px-4 py-4">
        {user ? (
          <div className="flex items-center gap-3 px-1">
            <AccountAvatar name={user.displayName || user.email || "A"} src={user.avatarUrl} size="md" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-zinc-100">
                {user.displayName || user.email}
              </div>
              <div className="truncate text-[11px] text-zinc-500">
                {user.email} · 管理员
              </div>
            </div>
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={toggleMode}
            className="flex items-center justify-center gap-2 rounded-xl border border-white/10 px-2 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
          >
            {mode === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            {mode === "dark" ? "浅色" : "深色"}
          </button>
          <button
            type="button"
            onClick={() => {
              void signOut().then(() => navigate("/login", { replace: true }));
            }}
            className="flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 px-2 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/10"
          >
            <LogOut size={15} />
            退出登录
          </button>
        </div>
        <p className="px-1 text-center text-[10px] leading-4 text-zinc-600">
          管理员同时保留普通用户面板
        </p>
      </div>
    </div>
  );
}

function AdminTopbar({ onOpenMobile }: { onOpenMobile: () => void }) {
  const location = useLocation();
  const { mode, toggleMode } = useThemeMode();
  const { user } = useAuth();
  const current = ADMIN_NAV.find((item) => isActive(location, item));

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-zinc-950/90 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Button
          isIconOnly
          size="sm"
          variant="light"
          className="text-zinc-400 lg:hidden"
          aria-label="打开管理导航"
          onPress={onOpenMobile}
        >
          <Menu size={19} />
        </Button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1 font-medium text-indigo-300">
              <ShieldCheck size={13} />
              管理员面板
            </span>
            <span className="text-zinc-600">/</span>
            <span className="truncate font-medium text-zinc-200">
              {current?.label ?? "总览"}
            </span>
          </div>
          <div className="mt-0.5 hidden truncate text-[11px] text-zinc-500 sm:block">
            {current?.description}
          </div>
        </div>

        {user ? (
          <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pl-1 pr-3 sm:flex">
            <AccountAvatar name={user.displayName || user.email || "A"} src={user.avatarUrl} size="md" />
            <span className="max-w-[140px] truncate text-xs font-medium text-zinc-200">
              {user.displayName || user.email}
            </span>
          </div>
        ) : null}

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
      </div>
    </header>
  );
}

/**
 * 管理员面板独立壳层：与普通用户面板（`AppShell`）完全分开，不渲染游戏切换与个人数据导航。
 * 管理员仍是普通用户，可通过「返回用户面板」回到 `/` 使用自己的仪表盘与游戏数据。
 */
export function AdminLayout() {
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!user?.isAdmin) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="relative min-h-screen bg-[#f6f7f9] text-foreground dark:bg-[#08080a]">
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-white/10 lg:block">
          <AdminSidebarInner />
        </aside>

        <Drawer
          isOpen={mobileOpen}
          onOpenChange={setMobileOpen}
          placement="left"
          size="xs"
          classNames={{ base: "bg-zinc-950", body: "p-0" }}
        >
          <DrawerContent>
            {() => (
              <DrawerBody className="p-0">
                <AdminSidebarInner onNavigate={() => setMobileOpen(false)} />
              </DrawerBody>
            )}
          </DrawerContent>
        </Drawer>

        <div className="flex min-w-0 flex-1 flex-col">
          <AdminTopbar onOpenMobile={() => setMobileOpen(true)} />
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

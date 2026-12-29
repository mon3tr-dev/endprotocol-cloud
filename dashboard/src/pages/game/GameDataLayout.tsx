import { Button, Select, SelectItem } from "@heroui/react";
import { Gamepad2, RefreshCw, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
  useSearchParams,
} from "react-router-dom";
import { api } from "../../api";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
} from "../../components/ui";
import { gameLabels } from "../../format";
import { useActiveGame } from "../../GameContext";
import { findGamePage } from "../../game-pages";
import { fetchGameData } from "../../lib/sklandClient";
import type { GameDataResponse, GameDataRoleItem } from "../../types";

const SELECT_CLASSES = {
  trigger:
    "h-10 min-h-10 border-default-200/80 bg-default-500/[0.04] data-[hover=true]:border-primary/40",
  value: "text-sm",
  popoverContent: "glass-card border",
};

export interface GameDataOutletContext {
  data: GameDataResponse;
  nowMs: number;
}

export function useGameDataOutlet(): GameDataOutletContext {
  return useOutletContext<GameDataOutletContext>();
}

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function GameDataLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeGame } = useActiveGame();
  const nowMs = useNow(1000);

  const pageDef = findGamePage(activeGame, location.pathname);

  const [roles, setRoles] = useState<GameDataRoleItem[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesError, setRolesError] = useState<unknown>(null);
  const [hasProfile, setHasProfile] = useState(true);

  const [selectedKey, setSelectedKey] = useState("");
  const [data, setData] = useState<GameDataResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const gameRoles = useMemo(
    () => roles.filter((role) => role.game === activeGame),
    [roles, activeGame],
  );

  const loadRoles = useCallback(async () => {
    setRolesLoading(true);
    try {
      const result = await api.getGameDataRoles();
      setRoles(result.data);
      setHasProfile(result.meta.hasProfile);
      setRolesError(null);
    } catch (err) {
      setRolesError(err);
    } finally {
      setRolesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  // 选中角色始终落在当前游戏内；切换游戏/URL 角色参数变化时重新对齐。
  useEffect(() => {
    if (gameRoles.length === 0) {
      setSelectedKey("");
      return;
    }
    const fromUrl = searchParams.get("role") ?? "";
    const valid = (key: string) => gameRoles.some((role) => role.key === key);
    setSelectedKey((current) => {
      if (current && valid(current)) return current;
      if (fromUrl && valid(fromUrl)) return fromUrl;
      return gameRoles[0]?.key ?? "";
    });
  }, [gameRoles, searchParams]);

  const loadData = useCallback(async (key: string, forceRefresh = false) => {
    if (!key) return;
    setLoading(true);
    try {
      // 数据由浏览器直连森空岛拉取（5 分钟本地缓存），Worker 仅下发会话凭据。
      const result = await fetchGameData(key, forceRefresh);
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
    if (!selectedKey) {
      setData(null);
      return;
    }
    setData((current) => (current && current.role.key === selectedKey ? current : null));
    setError(null);
    void loadData(selectedKey, false);
  }, [selectedKey, loadData]);

  const handleSelectRole = (key: string) => {
    setSelectedKey(key);
    const next = new URLSearchParams(searchParams);
    if (key) next.set("role", key);
    else next.delete("role");
    setSearchParams(next, { replace: true });
  };

  if (!pageDef) {
    return <Navigate to="/game-data" replace />;
  }

  const ready = Boolean(data && data.role.key === selectedKey);
  const showRolesEmpty = !rolesLoading && gameRoles.length === 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title={pageDef.label}
        description={`${pageDef.description} · 数据由浏览器端直连森空岛拉取`}
        updatedAt={updatedAt}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="选择角色"
              size="sm"
              variant="bordered"
              className="w-[230px]"
              classNames={SELECT_CLASSES}
              items={gameRoles}
              selectedKeys={selectedKey ? [selectedKey] : []}
              onSelectionChange={(keys) => {
                const key = Array.from(keys as Set<string>)[0] ?? "";
                if (key) handleSelectRole(key);
              }}
              isDisabled={gameRoles.length === 0}
            >
              {(role) => (
                <SelectItem key={role.key} textValue={role.nickname || role.roleId}>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium">
                      {role.nickname || role.roleId}
                    </span>
                    <span className="text-[10px] text-default-400">
                      {gameLabels[role.game]} · Lv.{role.level ?? "—"}
                    </span>
                  </div>
                </SelectItem>
              )}
            </Select>
            <Button
              size="sm"
              variant="bordered"
              className="border-default-200/80 bg-default-500/[0.04] font-medium"
              startContent={<RefreshCw size={14} className={loading ? "animate-spin" : ""} />}
              isDisabled={!selectedKey || loading}
              onPress={() => void loadData(selectedKey, true)}
            >
              刷新数据
            </Button>
          </div>
        }
      />

      {rolesError && roles.length === 0 ? (
        <ErrorState error={rolesError} title="加载角色列表失败" onRetry={() => void loadRoles()} />
      ) : null}

      {rolesLoading && roles.length === 0 ? (
        <div className="glass-card rounded-2xl border p-5">
          <LoadingBlock rows={6} />
        </div>
      ) : null}

      {showRolesEmpty && !rolesError ? (
        <section className="glass-card rounded-2xl border">
          <EmptyState
            icon={Gamepad2}
            title={`当前没有${gameLabels[activeGame]}角色`}
            description={
              hasProfile
                ? "云端账号数据中还没有该游戏的角色，可在 EndProtocol 客户端重新上传，或切换左上角的当前游戏。"
                : "尚未上传云端账号数据，请先在 EndProtocol 客户端完成上传。"
            }
            action={
              <Button size="sm" color="primary" onPress={() => navigate("/data")}>
                查看托管状态
              </Button>
            }
          />
        </section>
      ) : null}

      {selectedKey && loading && !ready ? (
        <div className="glass-card rounded-2xl border p-5">
          <LoadingBlock rows={6} />
        </div>
      ) : null}

      {selectedKey && error && !ready ? (
        <ErrorState
          error={error}
          title={data ? "刷新游戏数据失败" : "拉取游戏数据失败"}
          onRetry={() => void loadData(selectedKey, true)}
        />
      ) : null}

      {selectedKey && !loading && !error && !ready && !showRolesEmpty && !rolesLoading ? (
        <section className="glass-card rounded-2xl border">
          <EmptyState
            icon={ShieldAlert}
            title="上游未返回可展示的数据"
            description="森空岛接口没有返回该角色的详情数据，可稍后点击右上角「刷新数据」重试。"
            action={
              <Button size="sm" variant="flat" color="primary" onPress={() => void loadData(selectedKey, true)}>
                重新拉取
              </Button>
            }
          />
        </section>
      ) : null}

      {ready && data ? (
        <>
          {error ? (
            <ErrorState
              error={error}
              title="刷新游戏数据失败（仍显示上次结果）"
              onRetry={() => void loadData(selectedKey, true)}
            />
          ) : null}
          <Outlet context={{ data, nowMs } satisfies GameDataOutletContext} />
        </>
      ) : null}
    </div>
  );
}

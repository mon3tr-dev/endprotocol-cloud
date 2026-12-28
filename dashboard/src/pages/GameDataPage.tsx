import { Button, Select, SelectItem } from "@heroui/react";
import {
  Gamepad2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../api";
import { ArknightsView } from "../components/game/ArknightsView";
import { EndfieldView } from "../components/game/EndfieldView";
import {
  EmptyState,
  ErrorState,
  GameBadge,
  LoadingBlock,
  PageHeader,
} from "../components/ui";
import { formatDateTime, gameLabels } from "../format";
import type {
  ArknightsPlayerInfo,
  EndfieldDetail,
} from "../game-types";
import type { GameDataResponse, GameDataRoleItem } from "../types";

const SELECT_CLASSES = {
  trigger:
    "h-10 min-h-10 border-default-200/80 bg-default-500/[0.04] data-[hover=true]:border-primary/40",
  value: "text-sm",
  popoverContent: "glass-card border",
};

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function credentialLabel(status: GameDataRoleItem["credentialStatus"]): string {
  if (status === "ready") return "凭据就绪";
  if (status === "refreshable") return "可自动刷新";
  return "凭据缺失";
}

export function GameDataPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const nowMs = useNow(1000);

  const [roles, setRoles] = useState<GameDataRoleItem[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesError, setRolesError] = useState<unknown>(null);
  const [hasProfile, setHasProfile] = useState(true);

  const roleFromUrl = searchParams.get("role") ?? "";
  const [selectedKey, setSelectedKey] = useState(roleFromUrl);

  const [data, setData] = useState<GameDataResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const loadRoles = useCallback(async () => {
    setRolesLoading(true);
    try {
      const result = await api.getGameDataRoles();
      setRoles(result.data);
      setHasProfile(result.meta.hasProfile);
      setRolesError(null);
      setSelectedKey((current) => {
        if (current && result.data.some((item) => item.key === current)) return current;
        const fromUrl = result.data.find((item) => item.key === roleFromUrl);
        return fromUrl?.key ?? result.data[0]?.key ?? "";
      });
    } catch (err) {
      setRolesError(err);
    } finally {
      setRolesLoading(false);
    }
  }, [roleFromUrl]);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const selectedRole = useMemo(
    () => roles.find((item) => item.key === selectedKey) ?? null,
    [roles, selectedKey],
  );

  const loadData = useCallback(
    async (key: string, forceRefresh = false, showLoading = true) => {
      if (!key) return;
      if (showLoading) setLoading(true);
      try {
        const result = await api.getGameData(key, forceRefresh);
        setData(result);
        setUpdatedAt(new Date());
        setError(null);
      } catch (err) {
        setError(err);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!selectedKey) {
      setData(null);
      return;
    }
    setData(null);
    setError(null);
    void loadData(selectedKey, false, true);
  }, [selectedKey, loadData]);

  const handleSelect = (key: string) => {
    setSelectedKey(key);
    const next = new URLSearchParams(searchParams);
    if (key) next.set("role", key);
    else next.delete("role");
    setSearchParams(next, { replace: true });
  };

  const endfieldDetail = useMemo(() => {
    if (!data || data.role.game !== "endfield") return null;
    const detail = (data.data as { detail?: EndfieldDetail }).detail;
    return detail ?? null;
  }, [data]);

  const arknightsInfo = useMemo(() => {
    if (!data || data.role.game !== "arknights") return null;
    return data.data as unknown as ArknightsPlayerInfo;
  }, [data]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Game Data"
        title="游戏数据"
        description="通过云端凭据实时拉取并展示终末地、明日方舟的角色、基建、帝江号与地区数据"
        updatedAt={updatedAt}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="选择角色"
              size="sm"
              variant="bordered"
              className="w-[230px]"
              classNames={SELECT_CLASSES}
              items={roles}
              selectedKeys={selectedKey ? [selectedKey] : []}
              onSelectionChange={(keys) => {
                const key = Array.from(keys as Set<string>)[0] ?? "";
                if (key) handleSelect(key);
              }}
              isDisabled={roles.length === 0}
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
              onPress={() => void loadData(selectedKey, true, true)}
            >
              刷新数据
            </Button>
          </div>
        }
      />

      {rolesLoading && roles.length === 0 ? (
        <div className="glass-card rounded-2xl border p-5">
          <LoadingBlock rows={6} />
        </div>
      ) : null}

      {rolesError ? (
        <ErrorState error={rolesError} title="加载角色列表失败" onRetry={() => void loadRoles()} />
      ) : null}

      {!rolesLoading && !rolesError && roles.length === 0 ? (
        <div className="glass-card rounded-2xl border p-5">
          <EmptyState
            icon={Gamepad2}
            title="还没有可查看的角色"
            description={
              hasProfile
                ? "云端数据中没有游戏角色，请在 EndProtocol 客户端中重新上传包含角色的数据。"
                : "尚未上传云端数据。请先在 EndProtocol 客户端中登录并上传账号数据，才能拉取游戏数据。"
            }
            action={
              <Button size="sm" color="primary" onPress={() => navigate("/data")}>
                查看云端数据
              </Button>
            }
          />
        </div>
      ) : null}

      {selectedRole ? (
        <section className="glass-card flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <GameBadge game={selectedRole.game} />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-foreground">
                {selectedRole.nickname || selectedRole.roleId}
              </div>
              <div className="num mt-0.5 truncate text-[11px] text-default-400">
                ID {selectedRole.roleId}
                {selectedRole.serverId ? ` · 服务器 ${selectedRole.serverId}` : ""} · 账号{" "}
                {selectedRole.accountUserId}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={`rounded-full px-2.5 py-1 font-medium ${
                selectedRole.credentialStatus === "ready"
                  ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : selectedRole.credentialStatus === "refreshable"
                    ? "bg-amber-500/14 text-amber-600 dark:text-amber-400"
                    : "bg-rose-500/12 text-rose-600 dark:text-rose-400"
              }`}
            >
              {credentialLabel(selectedRole.credentialStatus)}
            </span>
            {data ? (
              <>
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 text-default-500">
                  拉取于 {formatDateTime(data.fetchedAt)}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 font-medium ${
                    data.cached
                      ? "bg-sky-500/12 text-sky-600 dark:text-sky-300"
                      : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
                  }`}
                >
                  {data.cached ? "缓存数据（5 分钟内）" : "实时拉取"}
                </span>
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {loading && !data ? (
        <div className="glass-card rounded-2xl border p-5">
          <LoadingBlock rows={8} />
        </div>
      ) : null}

      {error ? (
        <div className="space-y-3">
          <ErrorState
            error={error}
            title={data ? "刷新游戏数据失败" : "拉取游戏数据失败"}
            onRetry={() => void loadData(selectedKey, true, true)}
          />
          <div className="glass-card flex items-start gap-3 rounded-2xl border p-4 text-xs leading-5 text-default-500">
            <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-500" />
            <div>
              <div className="font-medium text-foreground">拉取失败？</div>
              <div className="mt-1">
                {formatApiError(error)}。如果凭据已过期，请在 EndProtocol 客户端中重新登录并上传最新云端数据。
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {data && !loading && !error && data.role.game === "endfield" && endfieldDetail ? (
        <EndfieldView detail={endfieldDetail} nowMs={nowMs} />
      ) : null}

      {data && !loading && !error && data.role.game === "endfield" && !endfieldDetail ? (
        <div className="glass-card rounded-2xl border p-5">
          <EmptyState
            icon={Sparkles}
            title="上游返回的数据结构异常"
            description="未找到 detail 字段，请稍后重试刷新。"
          />
        </div>
      ) : null}

      {data && !loading && !error && data.role.game === "arknights" && arknightsInfo ? (
        <ArknightsView info={arknightsInfo} nowMs={nowMs} />
      ) : null}
    </div>
  );
}

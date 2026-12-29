import { Button, Select, SelectItem } from "@heroui/react";
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  SectionCard,
} from "../components/ui";
import GachaAnalysis from "../components/gacha/GachaAnalysis";
import { formatDateTime, gameLabels } from "../format";
import { useActiveGame } from "../GameContext";
import { describeSyncError, syncGachaFromBrowser } from "../lib/gachaClient";
import { poolKindOf } from "../lib/gachaCategories";
import type {
  GameDataRoleItem,
  GachaCategory,
  GachaMergeResult,
  GachaRecord,
  GachaRoleResponse,
} from "../types";

const SELECT_CLASSES = {
  trigger:
    "h-10 min-h-10 border-default-200/80 bg-default-500/[0.04] data-[hover=true]:border-primary/40",
  value: "text-sm",
  popoverContent: "glass-card border",
};

function textOf(record: GachaRecord, key: string): string {
  const value = record[key];
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}

function numberOf(record: GachaRecord, key: string): number | null {
  const value = record[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

function rarityClass(rarity: number | null): string {
  if (rarity === null) return "text-default-400";
  if (rarity >= 6) return "text-orange-500 dark:text-orange-400";
  if (rarity === 5) return "text-amber-500 dark:text-amber-400";
  if (rarity === 4) return "text-violet-500 dark:text-violet-400";
  if (rarity === 3) return "text-sky-500 dark:text-sky-400";
  return "text-default-400";
}

function rarityStars(rarity: number | null): string {
  if (rarity === null) return "";
  return "★".repeat(Math.max(1, Math.min(6, rarity)));
}

function RecordRow({ record, game }: { record: GachaRecord; game: "endfield" | "arknights" }) {
  const name = textOf(record, "nameText") || textOf(record, "charName") || textOf(record, "weaponName") || "未知";
  const poolName = textOf(record, "poolName");
  const rarity = numberOf(record, "rarity");
  const gachaTs = numberOf(record, "gachaTs");
  const isNew = record.isNew === true;
  const kind = textOf(record, "kind");
  return (
    <div className="flex items-center gap-3 rounded-xl border border-separator/70 bg-default-500/[0.02] px-3 py-2">
      <span
        className={`w-[4.5rem] shrink-0 text-right font-mono text-[11px] tracking-tight ${rarityClass(rarity)}`}
        title={rarity === null ? "" : `${rarity} 星`}
      >
        {rarityStars(rarity)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">{name}</span>
          {isNew ? (
            <span className="shrink-0 rounded-full bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
              新
            </span>
          ) : null}
          {kind && kind !== "draw" ? (
            <span className="shrink-0 rounded-full bg-default-500/10 px-1.5 py-0.5 text-[10px] text-default-500">
              {kind}
            </span>
          ) : null}
        </div>
        <div className="mt-0.5 truncate text-[11px] text-default-400">
          {poolName || "未知卡池"}
          {game === "arknights" && textOf(record, "charId") ? ` · ${textOf(record, "charId")}` : ""}
        </div>
      </div>
      <span className="num shrink-0 text-[11px] text-default-400">
        {gachaTs !== null ? formatDateTime(gachaTs) : "—"}
      </span>
    </div>
  );
}

export function GachaPage() {
  const { activeGame } = useActiveGame();

  const [roles, setRoles] = useState<GameDataRoleItem[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesError, setRolesError] = useState<unknown>(null);
  const [hasProfile, setHasProfile] = useState(true);
  const [selectedKey, setSelectedKey] = useState("");

  const [payload, setPayload] = useState<GachaRoleResponse | null>(null);
  const [loadingRole, setLoadingRole] = useState(false);
  const [roleError, setRoleError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState("");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<{
    merge: GachaMergeResult;
    fetchedRecords: number;
    fetchedWeaponRecords: number;
  } | null>(null);

  const [category, setCategory] = useState<GachaCategory>("all");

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
    } catch (error) {
      setRolesError(error);
    } finally {
      setRolesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  useEffect(() => {
    if (gameRoles.length === 0) {
      setSelectedKey("");
      return;
    }
    setSelectedKey((current) =>
      current && gameRoles.some((role) => role.key === current)
        ? current
        : gameRoles[0]?.key ?? "",
    );
  }, [gameRoles]);

  useEffect(() => {
    setSyncResult(null);
    setSyncError(null);
    setProgress("");
    setCategory("all");
  }, [activeGame]);

  const loadRole = useCallback(async (key: string) => {
    if (!key) {
      setPayload(null);
      return;
    }
    setLoadingRole(true);
    try {
      const result = await api.getGachaRole(key);
      setPayload(result);
      setUpdatedAt(new Date());
      setRoleError(null);
    } catch (error) {
      setRoleError(error);
      setPayload(null);
    } finally {
      setLoadingRole(false);
    }
  }, []);

  useEffect(() => {
    setSyncResult(null);
    setSyncError(null);
    setCategory("all");
    void loadRole(selectedKey);
  }, [selectedKey, loadRole]);

  const handleSync = useCallback(async () => {
    if (!selectedKey || syncing) return;
    setSyncing(true);
    setSyncError(null);
    setSyncResult(null);
    setProgress("准备同步…");
    try {
      const result = await syncGachaFromBrowser(selectedKey, {
        game: activeGame,
        onProgress: (message) => setProgress(message),
      });
      setPayload(result.response);
      setUpdatedAt(new Date());
      setRoleError(null);
      setSyncResult({
        merge: result.response.merge,
        fetchedRecords: result.fetchedRecords,
        fetchedWeaponRecords: result.fetchedWeaponRecords,
      });
      setProgress("");
    } catch (error) {
      setSyncError(describeSyncError(error));
      setProgress("");
    } finally {
      setSyncing(false);
    }
  }, [activeGame, selectedKey, syncing]);

  const dataset = payload?.dataset ?? null;
  const detailRecords = useMemo(() => {
    if (!dataset) return [];
    if (category === "weapon") return dataset.weaponRecords;
    return dataset.records.filter(
      (record) =>
        record.kind === "draw" &&
        (category === "all" || poolKindOf(record, dataset.pools) === category),
    );
  }, [dataset, category]);

  const ready = Boolean(payload && selectedKey && payload.role.key === selectedKey);
  const showEmptyRoles = !rolesLoading && gameRoles.length === 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="抽卡记录"
        description={
          payload
            ? `${gameLabels[activeGame]} · 云端 v${payload.summary.revision}${
                payload.summary.updatedBy
                  ? ` · ${payload.summary.updatedBy === "client" ? "客户端上传" : "网页同步"}`
                  : ""
              }${
                payload.summary.lastSyncTime
                  ? ` · 最近同步 ${formatDateTime(payload.summary.lastSyncTime)}`
                  : ""
              }`
            : `${gameLabels[activeGame]} · 浏览器逐页拉取抽卡记录并保存到云端，重复记录按 seqId 自动合并`
        }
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
                if (key) setSelectedKey(key);
              }}
              isDisabled={gameRoles.length === 0 || syncing}
            >
              {(role) => (
                <SelectItem key={role.key} textValue={role.nickname || role.roleId}>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium">{role.nickname || role.roleId}</span>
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
              startContent={<RefreshCw size={14} className={loadingRole ? "animate-spin" : ""} />}
              isDisabled={!selectedKey || loadingRole || syncing}
              onPress={() => void loadRole(selectedKey)}
            >
              刷新
            </Button>
            <Button
              size="sm"
              color="primary"
              className="font-medium"
              startContent={<Sparkles size={14} />}
              isLoading={syncing}
              isDisabled={!selectedKey || loadingRole}
              onPress={() => void handleSync()}
            >
              {syncing ? "同步中…" : "从游戏同步"}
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

      {showEmptyRoles && !rolesError ? (
        <section className="glass-card rounded-2xl border">
          <EmptyState
            icon={Sparkles}
            title={`当前没有${gameLabels[activeGame]}角色`}
            description={
              hasProfile
                ? "云端账号数据中还没有该游戏的角色，可在 EndProtocol 客户端重新上传，或切换左上角的当前游戏。"
                : "尚未上传云端账号数据，请先在 EndProtocol 客户端完成上传。"
            }
          />
        </section>
      ) : null}

      {syncing ? (
        <div className="flex items-start gap-2 rounded-2xl border border-primary/25 bg-primary/[0.06] px-4 py-3 text-xs leading-5 text-primary">
          <RefreshCw size={14} className="mt-0.5 shrink-0 animate-spin" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">正在从游戏逐页同步抽卡记录（浏览器端拉取，完成前请勿关闭页面）</p>
            <p className="mt-0.5 break-words text-primary/80">{progress || "正在准备…"}</p>
          </div>
        </div>
      ) : null}

      {syncError ? (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] px-4 py-3 text-xs leading-5 text-rose-700 dark:text-rose-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">同步失败</p>
            <p className="mt-0.5 break-words">{syncError}</p>
          </div>
        </div>
      ) : null}

      {syncResult ? (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs leading-5 ${
            syncResult.merge.conflictCount > 0
              ? "border-amber-500/30 bg-amber-500/[0.07] text-amber-800 dark:text-amber-200"
              : "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <div className="flex items-start gap-2">
            {syncResult.merge.conflictCount > 0 ? (
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            ) : (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-medium">
                {syncResult.merge.changed
                  ? "同步完成，已写入云端"
                  : "同步完成，云端已是最新（没有新增记录）"}
              </p>
              <p className="break-words">
                本次浏览器拉取 角色 {syncResult.fetchedRecords} 条
                {activeGame === "endfield" ? ` / 武器 ${syncResult.fetchedWeaponRecords} 条` : ""}
                ；云端新增 角色 {syncResult.merge.addedRecords} 条
                {activeGame === "endfield"
                  ? ` / 武器 ${syncResult.merge.addedWeaponRecords} 条`
                  : ""}
                ，更新 {syncResult.merge.updatedRecords + syncResult.merge.updatedWeaponRecords} 条
                {syncResult.merge.conflictCount > 0
                  ? `，发现并处理冲突 ${syncResult.merge.conflictCount} 处`
                  : ""}
                。
              </p>
              {syncResult.merge.retainedExistingRecords +
                syncResult.merge.retainedExistingWeaponRecords >
              0 ? (
                <p>
                  传入记录中缺少云端已有的 角色{" "}
                  {syncResult.merge.retainedExistingRecords} 条 / 武器{" "}
                  {syncResult.merge.retainedExistingWeaponRecords} 条，已保留云端记录（抽卡记录默认只增不减）。
                </p>
              ) : null}
              {syncResult.merge.conflicts.length > 0 ? (
                <ul className="mt-1 space-y-0.5 font-mono text-[11px]">
                  {syncResult.merge.conflicts.slice(0, 12).map((conflict) => (
                    <li key={`${conflict.kind}:${conflict.seqId}`} className="break-all">
                      [{conflict.kind === "weapon" ? "武器" : "角色"}] {conflict.seqId} ·{" "}
                      {conflict.resolution === "existing"
                        ? "保留云端旧值"
                        : conflict.resolution === "incoming"
                          ? "采用传入值"
                          : "补齐缺失字段"}
                      {conflict.fields?.length ? `（${conflict.fields.join(", ")}）` : ""}
                    </li>
                  ))}
                  {syncResult.merge.conflictsTruncated ? (
                    <li>……仅展示前 {syncResult.merge.conflicts.length} 条冲突</li>
                  ) : null}
                </ul>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {loadingRole && !ready ? (
        <div className="glass-card rounded-2xl border p-5">
          <LoadingBlock rows={5} />
        </div>
      ) : null}

      {roleError && !loadingRole ? (
        <ErrorState
          error={roleError}
          title="加载云端抽卡记录失败"
          onRetry={() => void loadRole(selectedKey)}
        />
      ) : null}

      {ready && selectedKey && !roleError ? (
        <>
          {!dataset ? (
            <section className="glass-card rounded-2xl border">
              <EmptyState
                icon={Sparkles}
                title="云端还没有该角色的抽卡记录"
                description="点击「从游戏同步」由浏览器拉取完整记录并保存到云端；也可以在 EndProtocol 客户端上传本地已有的抽卡记录。"
                action={
                  <Button
                    size="sm"
                    color="primary"
                    startContent={<Sparkles size={14} />}
                    onPress={() => void handleSync()}
                  >
                    从游戏同步
                  </Button>
                }
              />
            </section>
          ) : (
            <>
              <GachaAnalysis
                roleKey={selectedKey}
                game={activeGame}
                dataset={dataset}
                category={category}
                onCategoryChange={setCategory}
              />

              <SectionCard
                title="记录明细"
                subtitle="按时间从新到旧排序"
                action={
                  <span className="text-xs text-default-400">共 {detailRecords.length} 条</span>
                }
              >
                {detailRecords.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted">
                    该分类下暂无记录
                  </p>
                ) : (
                  <>
                    <div className="max-h-[560px] space-y-1.5 overflow-y-auto pr-1">
                      {detailRecords.slice(0, 300).map((record, index) => (
                        <RecordRow
                          key={String(record.seqId ?? index)}
                          record={record}
                          game={activeGame}
                        />
                      ))}
                    </div>
                    {detailRecords.length > 300 ? (
                      <p className="mt-3 text-center text-[11px] text-default-400">
                        仅展示最新 300 条，云端共保存 {detailRecords.length} 条
                      </p>
                    ) : null}
                  </>
                )}
              </SectionCard>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

import {
  Button,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  Select,
  SelectItem,
} from "@heroui/react";
import {
  Award,
  Building2,
  Crosshair,
  Flame,
  Gauge,
  MapPin,
  Rocket,
  Search,
  Shield,
  Sparkles,
  Swords,
  UsersRound,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { SectionCard, SmartImage } from "../ui";
import type {
  EndfieldChar,
  EndfieldDetail,
  EndfieldDomain,
  EndfieldEquip,
  EndfieldMedal,
  EndfieldRoom,
} from "../../game-types";
import {
  DOMAIN_MONEY_NAMES,
  DOMAIN_NAMES,
  ROOM_META,
  TRUST_LABELS,
  endfieldRarity,
  endfieldRarityColor,
  formatCountdown,
  formatMoney,
  formatUnixSeconds,
  moodPercent,
  moodTone,
  sortSpaceshipRooms,
  trustLevel,
  trustPercent,
} from "../../game-utils";

const SELECT_CLASSES = {
  trigger:
    "h-9 min-h-9 border-default-200/80 bg-default-500/[0.04] data-[hover=true]:border-primary/40",
  value: "text-xs",
  popoverContent: "glass-card border",
};

function hideBrokenImage(event: { currentTarget: HTMLImageElement }): void {
  event.currentTarget.style.display = "none";
}

function cleanGameText(text?: string): string {
  if (!text) return "";
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/\{([^}:]+)(?::[^}]*)?\}/g, "$1")
    .trim();
}

function ProgressBar({
  value,
  className = "",
  barClassName = "bg-primary",
}: {
  value: number;
  className?: string;
  barClassName?: string;
}) {
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-default-500/12 ${className}`}>
      <div
        className={`h-full rounded-full transition-all duration-500 ${barClassName}`}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

function CharCard({ char, onOpen }: { char: EndfieldChar; onOpen: () => void }) {
  const rarity = endfieldRarity(char);
  const color = endfieldRarityColor(rarity);
  const data = char.charData;
  const image = data?.illustrationUrl || data?.avatarRtUrl || data?.avatarSqUrl || "";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative overflow-hidden rounded-2xl border hairline bg-default-500/[0.04] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-gradient-to-br from-default-500/15 to-default-500/5">
        <div className="absolute inset-0 flex items-center justify-center text-default-400/60">
          <UsersRound size={30} />
        </div>
        {image ? (
          <SmartImage
            src={image}
            alt={data?.name ?? "干员"}
            loading="lazy"
            onError={hideBrokenImage}
            className="relative h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : null}
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
        <div className="absolute left-2 top-2 flex flex-col gap-1">
          <span className="num rounded-lg bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
            Lv.{char.level ?? "—"}
          </span>
          {char.evolvePhase ? (
            <span className="rounded-lg bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur">
              精化 {char.evolvePhase}
            </span>
          ) : null}
        </div>
        {char.potentialLevel ? (
          <span className="num absolute right-2 top-2 rounded-lg bg-amber-500/85 px-2 py-0.5 text-[10px] font-semibold text-white">
            潜能 {char.potentialLevel}
          </span>
        ) : null}
        <div className="absolute inset-x-0 bottom-0 p-2.5">
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-white">{data?.name ?? "未知干员"}</div>
              <div className="mt-0.5 truncate text-[11px] text-white/75">
                {[data?.profession?.value, data?.property?.value].filter(Boolean).join(" · ") || "—"}
              </div>
            </div>
            <span className="num shrink-0 text-[13px] font-bold" style={{ color }}>
              {"★".repeat(Math.min(6, rarity))}
            </span>
          </div>
        </div>
      </div>
      <div className="h-[3px] w-full" style={{ backgroundColor: color }} />
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] text-default-500">
        <span className="truncate">{char.weapon?.weaponData?.name ?? "未装备武器"}</span>
        <span className="num shrink-0 text-default-400">
          {char.weapon?.level ? `Lv.${char.weapon.level}` : "—"}
        </span>
      </div>
    </button>
  );
}

function EquipSlot({ label, equip }: { label: string; equip?: EndfieldEquip }) {
  const data = equip?.equipData;
  if (!data) return null;
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-default-500/[0.05] px-2.5 py-2">
      {data.iconUrl ? (
        <SmartImage
          src={data.iconUrl}
          alt={data.name ?? label}
          onError={hideBrokenImage}
          className="h-9 w-9 shrink-0 rounded-lg object-cover"
        />
      ) : (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-default-500/10 text-default-400">
          <Shield size={15} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium text-foreground">{data.name ?? label}</div>
        <div className="mt-0.5 truncate text-[10px] text-default-400">
          {label} · {data.type?.value ?? "装备"} · Lv.{data.level?.value ?? "—"}
        </div>
      </div>
      <span className="shrink-0 rounded-md bg-default-500/10 px-1.5 py-0.5 text-[10px] text-default-500">
        {data.rarity?.value ?? "—"}
      </span>
    </div>
  );
}

function CharDetailModal({
  char,
  onClose,
}: {
  char: EndfieldChar | null;
  onClose: () => void;
}) {
  const data = char?.charData;
  const rarity = char ? endfieldRarity(char) : 4;
  const color = endfieldRarityColor(rarity);
  const skills = data?.skills ?? [];
  const talents = [
    ...(data?.abilityTalents ?? []),
    ...(data?.combatTalents ?? []),
    ...(data?.cultivationTalents ?? []),
  ];
  const [tab, setTab] = useState<"skills" | "talents" | "equip">("skills");

  return (
    <Modal
      isOpen={Boolean(char)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="4xl"
      scrollBehavior="inside"
      backdrop="blur"
      classNames={{ base: "glass-card border", header: "px-5 pb-2 pt-4", body: "px-5 py-3" }}
    >
      <ModalContent>
        {() =>
          char && data ? (
            <>
              <ModalHeader className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <SmartImage
                    src={data.avatarRtUrl || data.avatarSqUrl || data.illustrationUrl || ""}
                    alt={data.name ?? ""}
                    onError={hideBrokenImage}
                    className="h-12 w-12 rounded-xl object-cover"
                    style={{ boxShadow: `0 0 0 2px ${color}` }}
                  />
                  <div>
                    <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
                      {data.name ?? "未知干员"}
                      <span className="num text-sm" style={{ color }}>
                        {"★".repeat(Math.min(6, rarity))}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-normal text-default-500">
                      {[
                        data.profession?.value,
                        data.property?.value,
                        data.weaponType?.value,
                        `Lv.${char.level ?? "—"}`,
                        char.evolvePhase ? `精化 ${char.evolvePhase}` : null,
                        char.potentialLevel ? `潜能 ${char.potentialLevel}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      ["skills", "技能"],
                      ["talents", "天赋"],
                      ["equip", "武器与装备"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTab(key)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        tab === key
                          ? "bg-primary text-primary-foreground"
                          : "bg-default-500/10 text-default-500 hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </ModalHeader>
              <ModalBody>
                <div className="grid gap-4 md:grid-cols-[220px_1fr]">
                  <div className="space-y-3">
                    <div className="overflow-hidden rounded-2xl border hairline bg-default-500/[0.05]">
                      {data.illustrationUrl || data.avatarRtUrl ? (
                        <SmartImage
                          src={data.illustrationUrl || data.avatarRtUrl}
                          alt={data.name ?? ""}
                          onError={hideBrokenImage}
                          className="max-h-[320px] w-full object-cover"
                        />
                      ) : null}
                    </div>
                    {(data.tags ?? []).length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {(data.tags ?? []).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <div className="space-y-1.5 rounded-2xl bg-default-500/[0.05] p-3 text-[11px] text-default-500">
                      <div className="flex justify-between gap-2">
                        <span>武器</span>
                        <span className="truncate font-medium text-foreground">
                          {char.weapon?.weaponData?.name ?? "—"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>武器等级</span>
                        <span className="num font-medium text-foreground">
                          Lv.{char.weapon?.level ?? "—"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>突破</span>
                        <span className="num font-medium text-foreground">
                          {char.weapon?.breakthroughLevel ?? 0}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>获得时间</span>
                        <span className="num font-medium text-foreground">
                          {formatUnixSeconds(char.ownTs)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0">
                    {tab === "skills" ? (
                      <div className="space-y-2.5">
                        {skills.length === 0 ? (
                          <div className="rounded-xl bg-default-500/[0.05] p-4 text-xs text-default-500">
                            暂无技能数据
                          </div>
                        ) : null}
                        {skills.map((skill) => {
                          const owned = skill.id ? char.userSkills?.[skill.id] : undefined;
                          return (
                            <div key={skill.id ?? skill.name} className="rounded-2xl bg-default-500/[0.05] p-3">
                              <div className="flex items-center gap-2.5">
                                {skill.iconUrl ? (
                                  <SmartImage
                                    src={skill.iconUrl}
                                    alt={skill.name ?? ""}
                                    onError={hideBrokenImage}
                                    className="h-9 w-9 rounded-lg object-cover"
                                  />
                                ) : (
                                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <Sparkles size={15} />
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="truncate text-sm font-semibold text-foreground">
                                      {skill.name ?? "技能"}
                                    </span>
                                    <span className="rounded-md bg-default-500/10 px-1.5 py-0.5 text-[10px] text-default-500">
                                      {skill.type?.value ?? "技能"}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-default-400">
                                    {skill.property?.value ?? ""}
                                  </div>
                                </div>
                                {owned ? (
                                  <span className="num shrink-0 rounded-lg bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary">
                                    Lv.{owned.level ?? "—"}/{owned.maxLevel ?? "—"}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-2 whitespace-pre-line text-[11px] leading-5 text-default-600 dark:text-default-300">
                                {cleanGameText(skill.desc)}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}

                    {tab === "talents" ? (
                      <div className="space-y-2.5">
                        {talents.length === 0 ? (
                          <div className="rounded-xl bg-default-500/[0.05] p-4 text-xs text-default-500">
                            暂无天赋数据
                          </div>
                        ) : null}
                        {talents.map((talent) => (
                          <div key={talent.id ?? talent.name} className="rounded-2xl bg-default-500/[0.05] p-3">
                            <div className="flex items-center gap-2.5">
                              {talent.iconUrl ? (
                                <SmartImage
                                  src={talent.iconUrl}
                                  alt={talent.name ?? ""}
                                  onError={hideBrokenImage}
                                  className="h-8 w-8 rounded-lg object-cover"
                                />
                              ) : (
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                  <Swords size={14} />
                                </span>
                              )}
                              <span className="text-sm font-semibold text-foreground">
                                {talent.name ?? "天赋"}
                              </span>
                            </div>
                            <p className="mt-2 whitespace-pre-line text-[11px] leading-5 text-default-600 dark:text-default-300">
                              {cleanGameText(talent.desc)}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {tab === "equip" ? (
                      <div className="space-y-3">
                        <div className="rounded-2xl bg-default-500/[0.05] p-3">
                          <div className="flex items-center gap-2.5">
                            {char.weapon?.weaponData?.iconUrl ? (
                              <SmartImage
                                src={char.weapon.weaponData.iconUrl}
                                alt={char.weapon.weaponData.name ?? ""}
                                onError={hideBrokenImage}
                                className="h-12 w-12 rounded-xl object-cover"
                              />
                            ) : (
                              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                <Crosshair size={18} />
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-semibold text-foreground">
                                  {char.weapon?.weaponData?.name ?? "未装备武器"}
                                </span>
                                <span className="rounded-md bg-default-500/10 px-1.5 py-0.5 text-[10px] text-default-500">
                                  {char.weapon?.weaponData?.type?.value ?? "武器"}
                                </span>
                              </div>
                              <div className="num mt-0.5 text-[11px] text-default-400">
                                Lv.{char.weapon?.level ?? "—"} · 突破 {char.weapon?.breakthroughLevel ?? 0}
                              </div>
                            </div>
                            <span className="num text-sm font-bold text-amber-500">
                              {"★".repeat(Math.min(6, Number(char.weapon?.weaponData?.rarity?.value ?? 4) || 4))}
                            </span>
                          </div>
                          {char.weapon?.weaponData?.description ? (
                            <p className="mt-2 text-[11px] leading-5 text-default-500">
                              {char.weapon.weaponData.description}
                            </p>
                          ) : null}
                          {(char.weapon?.weaponData?.skills ?? []).length > 0 ? (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {(char.weapon?.weaponData?.skills ?? []).map((skill) => (
                                <span
                                  key={skill.key ?? skill.value}
                                  className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
                                >
                                  {skill.value}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <EquipSlot label="护甲" equip={char.bodyEquip} />
                          <EquipSlot label="护手" equip={char.armEquip} />
                          <EquipSlot label="配件一" equip={char.firstAccessory} />
                          <EquipSlot label="配件二" equip={char.secondAccessory} />
                          <EquipSlot label="战术物品" equip={char.tacticalItem} />
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              </ModalBody>
            </>
          ) : null
        }
      </ModalContent>
    </Modal>
  );
}

function RoomCard({ room, index }: { room: EndfieldRoom; index: number }) {
  const meta = ROOM_META[room.type ?? -1];
  const chars = room.chars ?? [];
  return (
    <article className="glass-soft rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {room.type === 0 ? <Rocket size={15} /> : <Building2 size={15} />}
          </span>
          <div>
            <div className="text-sm font-semibold text-foreground">
              {meta?.label ?? "舱室"}
              {room.type !== 0 ? (
                <span className="num ml-1.5 text-[11px] font-normal text-default-400">#{index}</span>
              ) : null}
            </div>
            <div className="num text-[11px] text-default-400">等级 {room.level ?? "—"}</div>
          </div>
        </div>
        <span className="rounded-full bg-default-500/10 px-2.5 py-0.5 text-[11px] text-default-500">
          {chars.length} 人
        </span>
      </div>
      <div className="mt-3 space-y-2.5">
        {chars.length === 0 ? (
          <div className="rounded-xl bg-default-500/[0.05] px-3 py-3 text-center text-[11px] text-default-400">
            暂无派驻干员
          </div>
        ) : null}
        {chars.map((char, charIndex) => {
          const mood = moodPercent(char.physicalStrength);
          const trust = trustPercent(char.favorability);
          const level = trustLevel(char.favorability);
          const tone = moodTone(mood);
          return (
            <div key={`${char.charId ?? "c"}-${charIndex}`} className="flex items-center gap-2.5">
              {char.avatarUrl ? (
                <SmartImage
                  src={char.avatarUrl}
                  alt={char.charId ?? ""}
                  onError={hideBrokenImage}
                  className="h-9 w-9 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-default-500/10 text-default-400">
                  <UsersRound size={14} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="num truncate text-[11px] font-medium text-foreground">
                    {char.charId ?? "干员"}
                  </span>
                  <span className={`num text-[10px] font-semibold ${tone.text}`}>心情 {mood}%</span>
                </div>
                <ProgressBar value={mood} className="mt-1" barClassName={tone.bar} />
                <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-default-400">
                  <span>
                    {TRUST_LABELS[level]} · 信赖 {Math.round(trust / 2)}%
                  </span>
                  <span className="num">好感 {char.favorability ?? 0}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function DomainCard({ domain }: { domain: EndfieldDomain }) {
  const domainId = domain.domainId ?? "";
  const title = domain.name || DOMAIN_NAMES[domainId] || domainId || "地区";
  const moneyName = DOMAIN_MONEY_NAMES[domainId] ?? "调度券";
  const total = Number(domain.moneyMgr?.total ?? 0);
  const count = Number(domain.moneyMgr?.count ?? 0);
  const moneyPercent = total > 0 ? Math.min(100, (count / total) * 100) : 0;
  return (
    <article className="glass-soft rounded-2xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <MapPin size={16} />
          </span>
          <div>
            <div className="text-sm font-semibold text-foreground">{title}</div>
            <div className="num text-[11px] text-default-400">地区建设等级 Lv.{domain.level ?? "—"}</div>
          </div>
        </div>
        <div className="min-w-[180px] flex-1 sm:max-w-[260px]">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-default-400">{moneyName}</span>
            <span className="num font-semibold text-foreground">
              {formatMoney(count)} / {formatMoney(total)}
            </span>
          </div>
          <ProgressBar
            value={moneyPercent}
            className="mt-1.5"
            barClassName="bg-gradient-to-r from-emerald-500 to-teal-400"
          />
        </div>
      </div>

      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {(domain.settlements ?? []).map((settlement) => {
          const remain = Number(settlement.remainMoney ?? 0);
          const max = Number(settlement.moneyMax ?? 0);
          const moneyPct = max > 0 ? Math.min(100, (remain / max) * 100) : 0;
          return (
            <div key={settlement.id ?? settlement.name} className="rounded-xl bg-default-500/[0.05] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-foreground">
                    {settlement.name ?? settlement.id ?? "据点"}
                  </div>
                  <div className="num mt-0.5 text-[10px] text-default-400">
                    Lv.{settlement.level ?? "—"}
                    {settlement.isFinalMaxLevel ? " · 已满级" : ""}
                  </div>
                </div>
                {settlement.officerCharAvatar ? (
                  <SmartImage
                    src={settlement.officerCharAvatar}
                    alt="驻守干员"
                    onError={hideBrokenImage}
                    className="h-8 w-8 shrink-0 rounded-lg object-cover"
                  />
                ) : null}
              </div>
              <div className="mt-2">
                <div className="flex items-center justify-between gap-2 text-[10px] text-default-400">
                  <span>库存</span>
                  <span className="num font-medium text-foreground">
                    {formatMoney(remain)} / {formatMoney(max)}
                  </span>
                </div>
                <ProgressBar value={moneyPct} className="mt-1" barClassName="bg-amber-500" />
              </div>
              <div className="num mt-2 text-[10px] text-default-400">
                上次结算 {formatUnixSeconds(settlement.lastTickTime)}
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function MedalGrid({ medals }: { medals: EndfieldMedal[] }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? medals : medals.slice(0, 12);
  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const medal of medals) {
      const name = medal.achievementData?.cateName || "其他";
      map.set(name, (map.get(name) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [medals]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {categories.slice(0, 8).map(([name, count]) => (
          <span key={name} className="rounded-full bg-default-500/10 px-2.5 py-0.5 text-[11px] text-default-500">
            {name} <span className="num font-semibold text-foreground">{count}</span>
          </span>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {shown.map((medal) => (
          <div
            key={medal.achievementData?.id ?? medal.achievementData?.name}
            className="flex items-center gap-2.5 rounded-xl bg-default-500/[0.05] p-2.5"
          >
            {medal.achievementData?.initIcon ? (
              <SmartImage
                src={medal.achievementData.initIcon}
                alt={medal.achievementData.name ?? ""}
                onError={hideBrokenImage}
                className="h-10 w-10 shrink-0 rounded-lg object-cover"
              />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-500">
                <Award size={16} />
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-[11px] font-semibold text-foreground" title={medal.achievementData?.name}>
                {medal.achievementData?.name ?? "奖章"}
              </div>
              <div className="truncate text-[10px] text-default-400">
                {medal.achievementData?.cateName ?? "成就"} · Lv.{medal.level ?? 1}
              </div>
            </div>
          </div>
        ))}
      </div>
      {medals.length > 12 ? (
        <div className="mt-3 flex justify-center">
          <Button size="sm" variant="flat" color="primary" onPress={() => setExpanded((v) => !v)}>
            {expanded ? "收起" : `展开全部 ${medals.length} 枚奖章`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export type EndfieldSection = "all" | "overview" | "characters" | "spaceship" | "domain" | "medals";

export function EndfieldView({
  detail,
  nowMs,
  section = "all",
}: {
  detail: EndfieldDetail;
  nowMs: number;
  section?: EndfieldSection;
}) {
  const show = (key: EndfieldSection) => section === "all" || section === key;
  const base = detail.base;
  const chars = useMemo(() => detail.chars ?? [], [detail.chars]);
  const [search, setSearch] = useState("");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [professionFilter, setProfessionFilter] = useState("all");
  const [propertyFilter, setPropertyFilter] = useState("all");
  const [sortBy, setSortBy] = useState("level");
  const [selectedChar, setSelectedChar] = useState<EndfieldChar | null>(null);

  const professions = useMemo(() => {
    const set = new Set<string>();
    for (const char of chars) {
      const value = char.charData?.profession?.value;
      if (value) set.add(value);
    }
    return Array.from(set);
  }, [chars]);

  const properties = useMemo(() => {
    const set = new Set<string>();
    for (const char of chars) {
      const value = char.charData?.property?.value;
      if (value) set.add(value);
    }
    return Array.from(set);
  }, [chars]);

  const professionOptions = useMemo(
    () => [
      { key: "all", label: "全部职业" },
      ...professions.map((item) => ({ key: item, label: item })),
    ],
    [professions],
  );

  const propertyOptions = useMemo(
    () => [
      { key: "all", label: "全部属性" },
      ...properties.map((item) => ({ key: item, label: item })),
    ],
    [properties],
  );

  const filteredChars = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    const list = chars.filter((char) => {
      const data = char.charData;
      if (rarityFilter !== "all" && String(endfieldRarity(char)) !== rarityFilter) return false;
      if (professionFilter !== "all" && data?.profession?.value !== professionFilter) return false;
      if (propertyFilter !== "all" && data?.property?.value !== propertyFilter) return false;
      if (keyword) {
        const haystack = `${data?.name ?? ""} ${data?.profession?.value ?? ""} ${
          data?.property?.value ?? ""
        } ${(data?.tags ?? []).join(" ")}`.toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (sortBy === "rarity") {
        return endfieldRarity(b) - endfieldRarity(a) || (b.level ?? 0) - (a.level ?? 0);
      }
      if (sortBy === "name") {
        return (a.charData?.name ?? "").localeCompare(b.charData?.name ?? "", "zh-CN");
      }
      return (b.level ?? 0) - (a.level ?? 0) || endfieldRarity(b) - endfieldRarity(a);
    });
  }, [chars, search, rarityFilter, professionFilter, propertyFilter, sortBy]);

  const dungeon = detail.dungeon;
  const stamina = Number(dungeon?.curStamina ?? 0);
  const maxStamina = Number(dungeon?.maxStamina ?? 0);
  const staminaRecoverMs = dungeon?.maxTs ? Number(dungeon.maxTs) * 1000 - nowMs : 0;
  const dailyActivation = detail.dailyMission?.dailyActivation ?? 0;
  const maxActivation = detail.dailyMission?.maxDailyActivation ?? 0;
  const weeklyScore = detail.weeklyMission?.score ?? 0;
  const weeklyTotal = detail.weeklyMission?.total ?? 0;
  const bpLevel = detail.bpSystem?.curLevel ?? 0;
  const bpMax = detail.bpSystem?.maxLevel ?? 0;

  const rooms = sortSpaceshipRooms(detail.spaceShip?.rooms ?? []);
  const domains = detail.domain ?? [];
  const medals = detail.achieve?.achieveMedals ?? [];

  return (
    <div className="space-y-4">
      {/* 玩家信息 */}
      {show("overview") ? (
      <section className="glass-card relative overflow-hidden rounded-2xl border p-5">
        <div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-primary/15 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            {base?.avatarUrl ? (
              <SmartImage
                src={base.avatarUrl}
                alt={base.name ?? "管理员"}
                onError={hideBrokenImage}
                className="h-16 w-16 shrink-0 rounded-2xl border border-white/20 object-cover shadow-md"
              />
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                <UsersRound size={26} />
              </span>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold tracking-tight text-foreground">
                  {base?.name ?? "未知管理员"}
                </h2>
                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                  终末地 · {base?.serverName || "服务器"}
                </span>
              </div>
              <div className="num mt-1 text-[11px] text-default-400">
                角色 ID {base?.roleId ?? "—"} · 主任务：{base?.mainMission?.description || "—"}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 font-medium text-foreground">
                  Lv.{base?.level ?? "—"}
                </span>
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 text-default-500">
                  世界等级 {base?.worldLevel ?? "—"}
                </span>
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 text-default-500">
                  干员 {base?.charNum ?? chars.length}
                </span>
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 text-default-500">
                  武器 {base?.weaponNum ?? "—"}
                </span>
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 text-default-500">
                  档案 {base?.docNum ?? "—"}
                </span>
              </div>
            </div>
          </div>

          <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-4 lg:w-[520px]">
            <div className="glass-soft rounded-2xl px-3 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-default-400">
                <Gauge size={12} /> 通行证
              </div>
              <div className="num mt-1.5 text-lg font-semibold leading-6 text-foreground">
                {bpLevel}
                <span className="text-xs font-normal text-default-400"> / {bpMax || "—"}</span>
              </div>
              <ProgressBar value={bpMax > 0 ? (bpLevel / bpMax) * 100 : 0} className="mt-2" barClassName="bg-indigo-500" />
            </div>
            <div className="glass-soft rounded-2xl px-3 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-default-400">
                <Flame size={12} /> 日常活跃
              </div>
              <div className="num mt-1.5 text-lg font-semibold leading-6 text-foreground">
                {dailyActivation}
                <span className="text-xs font-normal text-default-400"> / {maxActivation || "—"}</span>
              </div>
              <ProgressBar
                value={maxActivation > 0 ? (dailyActivation / maxActivation) * 100 : 0}
                className="mt-2"
                barClassName="bg-emerald-500"
              />
            </div>
            <div className="glass-soft rounded-2xl px-3 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-default-400">
                <Award size={12} /> 周常任务
              </div>
              <div className="num mt-1.5 text-lg font-semibold leading-6 text-foreground">
                {weeklyScore}
                <span className="text-xs font-normal text-default-400"> / {weeklyTotal || "—"}</span>
              </div>
              <ProgressBar
                value={weeklyTotal > 0 ? (weeklyScore / weeklyTotal) * 100 : 0}
                className="mt-2"
                barClassName="bg-amber-500"
              />
            </div>
            <div className="glass-soft rounded-2xl px-3 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-default-400">
                <Sparkles size={12} /> 理智 / 体力
              </div>
              <div className="num mt-1.5 text-lg font-semibold leading-6 text-foreground">
                {stamina}
                <span className="text-xs font-normal text-default-400"> / {maxStamina || "—"}</span>
              </div>
              <ProgressBar
                value={maxStamina > 0 ? (stamina / maxStamina) * 100 : 0}
                className="mt-2"
                barClassName="bg-sky-500"
              />
              <div className="num mt-1.5 truncate text-[10px] text-default-400">
                {stamina >= maxStamina
                  ? "已回满"
                  : staminaRecoverMs > 0
                    ? `回满还需 ${formatCountdown(staminaRecoverMs)}`
                    : "即将回满"}
              </div>
            </div>
          </div>
        </div>
        <div className="num relative mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-default-400">
          <span>创建 {formatUnixSeconds(base?.createTime)}</span>
          <span>最近登录 {formatUnixSeconds(base?.lastLoginTime)}</span>
          <span>数据保存 {formatUnixSeconds(base?.saveTime)}</span>
        </div>
      </section>
      ) : null}

      {/* 干员 */}
      {show("characters") ? (
      <SectionCard
        title="干员"
        subtitle={`共 ${chars.length} 名干员，点击卡片查看技能、天赋与装备`}
        icon={UsersRound}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="搜索干员"
              size="sm"
              variant="bordered"
              placeholder="搜索干员 / 标签"
              value={search}
              onValueChange={setSearch}
              startContent={<Search size={14} className="text-default-400" />}
              endContent={
                search ? (
                  <button type="button" aria-label="清空搜索" onClick={() => setSearch("")} className="text-default-400 hover:text-foreground">
                    <X size={13} />
                  </button>
                ) : null
              }
              classNames={{
                base: "w-[180px]",
                inputWrapper: "h-9 min-h-9 border-default-200/80 bg-default-500/[0.04]",
                input: "text-xs",
              }}
            />
            <Select
              aria-label="稀有度筛选"
              size="sm"
              variant="bordered"
              className="w-[104px]"
              classNames={SELECT_CLASSES}
              selectedKeys={[rarityFilter]}
              onSelectionChange={(keys) => setRarityFilter(Array.from(keys as Set<string>)[0] ?? "all")}
            >
              <SelectItem key="all">全部星级</SelectItem>
              <SelectItem key="6">6 星</SelectItem>
              <SelectItem key="5">5 星</SelectItem>
              <SelectItem key="4">4 星</SelectItem>
            </Select>
            <Select
              aria-label="职业筛选"
              size="sm"
              variant="bordered"
              className="w-[112px]"
              classNames={SELECT_CLASSES}
              items={professionOptions}
              selectedKeys={[professionFilter]}
              onSelectionChange={(keys) => setProfessionFilter(Array.from(keys as Set<string>)[0] ?? "all")}
            >
              {(item) => <SelectItem key={item.key}>{item.label}</SelectItem>}
            </Select>
            <Select
              aria-label="属性筛选"
              size="sm"
              variant="bordered"
              className="w-[112px]"
              classNames={SELECT_CLASSES}
              items={propertyOptions}
              selectedKeys={[propertyFilter]}
              onSelectionChange={(keys) => setPropertyFilter(Array.from(keys as Set<string>)[0] ?? "all")}
            >
              {(item) => <SelectItem key={item.key}>{item.label}</SelectItem>}
            </Select>
            <Select
              aria-label="排序方式"
              size="sm"
              variant="bordered"
              className="w-[118px]"
              classNames={SELECT_CLASSES}
              selectedKeys={[sortBy]}
              onSelectionChange={(keys) => setSortBy(Array.from(keys as Set<string>)[0] ?? "level")}
            >
              <SelectItem key="level">等级降序</SelectItem>
              <SelectItem key="rarity">稀有度降序</SelectItem>
              <SelectItem key="name">名称排序</SelectItem>
            </Select>
          </div>
        }
      >
        {filteredChars.length === 0 ? (
          <div className="rounded-xl bg-default-500/[0.05] p-6 text-center text-xs text-default-500">
            没有符合筛选条件的干员
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {filteredChars.map((char) => (
              <CharCard
                key={char.id ?? char.charData?.id ?? char.charData?.name}
                char={char}
                onOpen={() => setSelectedChar(char)}
              />
            ))}
          </div>
        )}
      </SectionCard>
      ) : null}

      {/* 帝江号 */}
      {show("spaceship") ? (
      <SectionCard
        title="帝江号"
        subtitle="舱室等级与派驻干员的心情、信赖状态"
        icon={Rocket}
        action={
          <span className="rounded-full bg-default-500/10 px-2.5 py-1 text-[11px] text-default-500">
            {rooms.length} 个舱室
          </span>
        }
      >
        {rooms.length === 0 ? (
          <div className="rounded-xl bg-default-500/[0.05] p-6 text-center text-xs text-default-500">
            暂无帝江号舱室数据
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rooms.map((room, index) => (
              <RoomCard key={`${room.type}-${index}`} room={room} index={index} />
            ))}
          </div>
        )}
      </SectionCard>
      ) : null}

      {/* 地区建设 */}
      {show("domain") ? (
      <SectionCard
        title="地区建设"
        subtitle="据点等级、调度券库存与驻守干员"
        icon={MapPin}
      >
        {domains.length === 0 ? (
          <div className="rounded-xl bg-default-500/[0.05] p-6 text-center text-xs text-default-500">
            暂无地区建设数据
          </div>
        ) : (
          <div className="space-y-3">
            {domains.map((domain) => (
              <DomainCard key={domain.domainId ?? domain.name} domain={domain} />
            ))}
          </div>
        )}
      </SectionCard>
      ) : null}

      {/* 奖章 */}
      {show("medals") ? (
      <SectionCard
        title="成就奖章"
        subtitle={`已获得 ${medals.length} 枚奖章`}
        icon={Award}
      >
        {medals.length === 0 ? (
          <div className="rounded-xl bg-default-500/[0.05] p-6 text-center text-xs text-default-500">
            暂无成就奖章
          </div>
        ) : (
          <MedalGrid medals={medals} />
        )}
      </SectionCard>
      ) : null}

      {show("characters") ? (
        <CharDetailModal char={selectedChar} onClose={() => setSelectedChar(null)} />
      ) : null}
    </div>
  );
}

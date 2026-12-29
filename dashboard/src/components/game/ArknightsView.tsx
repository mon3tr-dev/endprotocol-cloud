import {
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  Select,
  SelectItem,
} from "@heroui/react";
import {
  Activity,
  BatteryCharging,
  BedDouble,
  Bell,
  Boxes,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CircleDot,
  Factory,
  GraduationCap,
  Search,
  Shield,
  Swords,
  UsersRound,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { SectionCard, SmartImage } from "../ui";
import type {
  ArknightsBuilding,
  ArknightsChar,
  ArknightsCharInfo,
  ArknightsPlayerInfo,
  ArknightsRoomChar,
  ArknightsRoomSegment,
} from "../../game-types";
import {
  RECRUIT_STATE_LABELS,
  arknightsAvatarUrl,
  arknightsMoodOf,
  arknightsMoodPercent,
  arknightsProfessionLabel,
  arknightsRarityColor,
  arknightsStars,
  dormRestSummary,
  formatCountdown,
  formatUnixSeconds,
  hireRefreshState,
  laborPercent,
  laborRemainingMs,
  manufactureState,
  moodTone,
  tradingSummary,
} from "../../game-utils";

const SELECT_CLASSES = {
  trigger:
    "h-9 min-h-9 border-default-200/80 bg-default-500/[0.04] data-[hover=true]:border-primary/40",
  value: "text-xs",
  popoverContent: "glass-card border",
};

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

function CharAvatar({
  charId,
  size = 36,
  className = "",
}: {
  charId?: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = arknightsAvatarUrl(charId);
  if (!url || failed) {
    return (
      <span
        className={`flex shrink-0 items-center justify-center rounded-xl bg-default-500/10 text-default-400 ${className}`}
        style={{ width: size, height: size }}
      >
        <UsersRound size={Math.max(12, size * 0.42)} />
      </span>
    );
  }
  return (
    <SmartImage
      src={url}
      alt={charId ?? "干员"}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-xl bg-default-500/10 object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

function RoomChars({ chars }: { chars?: ArknightsRoomChar[] }) {
  if (!chars || chars.length === 0) {
    return <div className="mt-2 text-[11px] text-default-400">暂无派驻干员</div>;
  }
  return (
    <div className="mt-2.5 space-y-1.5">
      {chars.map((char, index) => {
        const mood = arknightsMoodPercent(char.ap);
        const tone = moodTone(mood);
        return (
          <div key={`${char.charId ?? "c"}-${index}`} className="flex items-center gap-2">
            <CharAvatar charId={char.charId} size={26} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="num truncate text-[10px] font-medium text-foreground">
                  {char.charId ?? "干员"}
                </span>
                <span className={`num text-[10px] font-semibold ${tone.text}`}>
                  {arknightsMoodOf(char.ap).toFixed(1)}/24
                </span>
              </div>
              <ProgressBar value={mood} className="mt-1 h-1" barClassName={tone.bar} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FacilityCard({
  title,
  level,
  icon: Icon,
  badge,
  children,
  slotId,
}: {
  title: string;
  level?: number;
  icon: typeof Building2;
  badge?: string;
  children?: ReactNode;
  slotId?: string;
}) {
  return (
    <article className="glass-soft rounded-2xl p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon size={15} />
          </span>
          <div>
            <div className="text-xs font-semibold text-foreground">{title}</div>
            <div className="num text-[10px] text-default-400">
              Lv.{level ?? "—"}
              {slotId ? ` · ${slotId}` : ""}
            </div>
          </div>
        </div>
        {badge ? (
          <span className="rounded-full bg-default-500/10 px-2 py-0.5 text-[10px] font-medium text-default-500">
            {badge}
          </span>
        ) : null}
      </div>
      {children}
    </article>
  );
}

function SegmentStatus({
  segment,
  kind,
  nowMs,
}: {
  segment: ArknightsRoomSegment;
  kind: "trading" | "manufacture" | "power" | "dorm";
  nowMs: number;
}) {
  if (kind === "manufacture") {
    const state = manufactureState(segment, nowMs);
    if (state.kind === "done") {
      return (
        <div className="mt-2 rounded-lg bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
          待收取 · 已完成 {segment.complete ?? 0} 批
        </div>
      );
    }
    if (state.kind === "producing") {
      return (
        <div className="mt-2">
          <div className="flex items-center justify-between gap-2 text-[10px] text-default-400">
            <span>生产中</span>
            <span className="num">{Math.round(state.percent)}%</span>
          </div>
          <ProgressBar value={state.percent} className="mt-1 h-1" barClassName="bg-sky-500" />
          <div className="num mt-1 text-[10px] text-default-400">
            完成倒计时 {formatCountdown(state.completeAtTs * 1000 - nowMs)}
          </div>
        </div>
      );
    }
    return <div className="mt-2 text-[10px] text-default-400">空闲</div>;
  }
  if (kind === "trading") {
    const summary = tradingSummary(segment);
    const completeMs = (segment.completeWorkTime ?? 0) * 1000 - nowMs;
    return (
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
        <span
          className={`rounded-full px-2 py-0.5 font-medium ${
            summary.isGold
              ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
              : "bg-sky-500/12 text-sky-600 dark:text-sky-400"
          }`}
        >
          {summary.isGold ? "赤金订单" : "龙门币订单"}
        </span>
        <span className="num rounded-full bg-default-500/10 px-2 py-0.5 text-default-500">
          库存 {summary.count}/{summary.limit}
        </span>
        {segment.completeWorkTime && segment.completeWorkTime > 0 ? (
          <span className="num rounded-full bg-default-500/10 px-2 py-0.5 text-default-500">
            {completeMs > 0 ? `完成 ${formatCountdown(completeMs)}` : "订单已完成"}
          </span>
        ) : null}
      </div>
    );
  }
  if (kind === "power") {
    return (
      <div className="num mt-2 text-[10px] text-default-400">
        无人机 {segment.chars?.length ?? 0} 人值守
      </div>
    );
  }
  const comfort = segment.comfort;
  return comfort !== undefined ? (
    <div className="num mt-2 text-[10px] text-default-400">舒适度 {comfort}</div>
  ) : null;
}

function OperatorCard({
  char,
  info,
  onOpen,
}: {
  char: ArknightsChar;
  info?: ArknightsCharInfo;
  onOpen: () => void;
}) {
  const stars = arknightsStars(info?.rarity);
  const color = arknightsRarityColor(stars);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative flex flex-col overflow-hidden rounded-2xl border hairline bg-default-500/[0.04] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg"
    >
      <div className="flex items-start gap-3 p-3">
        <div className="relative shrink-0">
          <CharAvatar charId={char.charId} size={52} className="rounded-2xl" />
          <span className="num absolute -bottom-1 -right-1 rounded-lg bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            Lv.{char.level ?? "—"}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">
            {info?.name ?? char.charId ?? "未知干员"}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-default-400">
            <span>{arknightsProfessionLabel(info?.profession)}</span>
            <span>·</span>
            <span className="truncate">{info?.subProfessionName ?? "—"}</span>
          </div>
          <div className="num mt-1 text-[11px] font-bold" style={{ color }}>
            {"★".repeat(stars)}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] text-default-500">
            <span className="rounded-md bg-default-500/10 px-1.5 py-0.5">
              {char.evolvePhase === 2 ? "精英二" : char.evolvePhase === 1 ? "精英一" : "未精英"}
            </span>
            <span className="num rounded-md bg-default-500/10 px-1.5 py-0.5">
              潜能 {char.potentialRank ?? 0}
            </span>
            <span className="num rounded-md bg-default-500/10 px-1.5 py-0.5">
              技能 {char.mainSkillLvl ?? "—"}
            </span>
          </div>
        </div>
      </div>
      <div className="mt-auto px-3 pb-2.5">
        <div className="flex items-center justify-between gap-2 text-[10px] text-default-400">
          <span>信赖</span>
          <span className="num font-medium text-foreground">{char.favorPercent ?? 0}%</span>
        </div>
        <ProgressBar
          value={char.favorPercent ?? 0}
          className="mt-1 h-1"
          barClassName="bg-gradient-to-r from-rose-500 to-pink-400"
        />
      </div>
      <div className="h-[3px] w-full" style={{ backgroundColor: color }} />
    </button>
  );
}

function OperatorModal({
  char,
  info,
  onClose,
}: {
  char: ArknightsChar | null;
  info?: ArknightsCharInfo;
  onClose: () => void;
}) {
  return (
    <Modal
      isOpen={Boolean(char)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="2xl"
      scrollBehavior="inside"
      backdrop="blur"
      classNames={{ base: "glass-card border", header: "px-5 pb-2 pt-4", body: "px-5 py-3" }}
    >
      <ModalContent>
        {() =>
          char ? (
            <>
              <ModalHeader className="flex items-center gap-3">
                <CharAvatar charId={char.charId} size={56} className="rounded-2xl" />
                <div>
                  <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
                    {info?.name ?? char.charId ?? "未知干员"}
                    <span
                      className="num text-sm"
                      style={{ color: arknightsRarityColor(arknightsStars(info?.rarity)) }}
                    >
                      {"★".repeat(arknightsStars(info?.rarity))}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-normal text-default-500">
                    {[
                      arknightsProfessionLabel(info?.profession),
                      info?.subProfessionName,
                      info?.appellation ? `英文名 ${info.appellation}` : null,
                      info?.displayNumber,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
              </ModalHeader>
              <ModalBody>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { label: "等级", value: `Lv.${char.level ?? "—"}` },
                    { label: "精英化", value: char.evolvePhase === 2 ? "精英二" : char.evolvePhase === 1 ? "精英一" : "未精英" },
                    { label: "潜能", value: String(char.potentialRank ?? 0) },
                    { label: "信赖", value: `${char.favorPercent ?? 0}%` },
                    { label: "主技能等级", value: String(char.mainSkillLvl ?? "—") },
                    { label: "稀有度", value: `${arknightsStars(info?.rarity)} 星` },
                    { label: "获得时间", value: formatUnixSeconds(char.gainTime) },
                    { label: "默认皮肤", value: char.skinId ?? "—" },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl bg-default-500/[0.05] px-3 py-2.5">
                      <div className="text-[10px] text-default-400">{item.label}</div>
                      <div className="num mt-1 truncate text-xs font-semibold text-foreground" title={item.value}>
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4">
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Swords size={14} className="text-primary" />
                    技能
                  </div>
                  {(char.skills ?? []).length === 0 ? (
                    <div className="rounded-xl bg-default-500/[0.05] p-3 text-[11px] text-default-500">
                      暂无技能数据
                    </div>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(char.skills ?? []).map((skill) => (
                        <div
                          key={skill.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-default-500/[0.05] px-3 py-2.5"
                        >
                          <span className="num truncate text-[11px] font-medium text-foreground">
                            {skill.id}
                          </span>
                          <span className="num shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            专精 {skill.specializeLevel ?? 0}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Shield size={14} className="text-primary" />
                    模组
                  </div>
                  {(char.equip ?? []).length === 0 ? (
                    <div className="rounded-xl bg-default-500/[0.05] p-3 text-[11px] text-default-500">
                      暂未装备模组
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(char.equip ?? []).map((item) => (
                        <span
                          key={item.id}
                          className="num rounded-lg bg-default-500/[0.06] px-2.5 py-1.5 text-[11px] text-default-600 dark:text-default-300"
                        >
                          {item.id} · Lv.{item.level ?? 1}
                          {item.locked ? " · 未解锁" : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </ModalBody>
            </>
          ) : null
        }
      </ModalContent>
    </Modal>
  );
}

function BuildingSection({
  building,
  nowMs,
}: {
  building: ArknightsBuilding;
  nowMs: number;
}) {
  const labor = building.labor;
  const laborPct = laborPercent(labor);
  const laborMs = laborRemainingMs(labor, nowMs);
  const dormSummary = dormRestSummary(building);
  const hire = hireRefreshState(building.hire, nowMs);
  const training = building.training;
  const meeting = building.meeting;
  const control = building.control;

  return (
    <SectionCard
      title="基建"
      subtitle="无人机、设施排班、干员心情与待办状态"
      icon={Building2}
      action={
        <span className="rounded-full bg-default-500/10 px-2.5 py-1 text-[11px] text-default-500">
          {(building.tiredChars ?? []).length} 人疲劳
        </span>
      }
    >
      {/* 顶部汇总 */}
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="glass-soft rounded-2xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] text-default-400">
              <Zap size={12} /> 无人机
            </span>
            <span className="num text-sm font-semibold text-foreground">
              {labor?.value ?? 0}
              <span className="text-[11px] font-normal text-default-400"> / {labor?.maxValue ?? "—"}</span>
            </span>
          </div>
          <ProgressBar value={laborPct} className="mt-2" barClassName="bg-amber-500" />
          <div className="num mt-1.5 text-[10px] text-default-400">
            {laborPct >= 100 ? "已充满" : laborMs > 0 ? `回满还需 ${formatCountdown(laborMs)}` : "即将回满"}
          </div>
        </div>
        <div className="glass-soft rounded-2xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] text-default-400">
              <BedDouble size={12} /> 宿舍休息
            </span>
            <span className="num text-sm font-semibold text-foreground">
              {dormSummary.restingCount}
              <span className="text-[11px] font-normal text-default-400"> / {dormSummary.charCount} 恢复中</span>
            </span>
          </div>
          <ProgressBar value={dormSummary.percent} className="mt-2" barClassName="bg-sky-500" />
          <div className="num mt-1.5 text-[10px] text-default-400">
            平均心情 {dormSummary.percent.toFixed(1)}%
          </div>
        </div>
        <div className="glass-soft rounded-2xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] text-default-400">
              <BriefcaseBusiness size={12} /> 办公室联络
            </span>
            <span className="num text-sm font-semibold text-foreground">
              {hire.used}
              <span className="text-[11px] font-normal text-default-400"> / {hire.total}</span>
            </span>
          </div>
          <ProgressBar
            value={(hire.used / hire.total) * 100}
            className="mt-2"
            barClassName={hire.ready ? "bg-emerald-500" : "bg-indigo-500"}
          />
          <div className="num mt-1.5 text-[10px] text-default-400">
            {hire.ready
              ? "联络次数已满"
              : hire.remainMs > 0
                ? `下次恢复 ${formatCountdown(hire.remainMs)}`
                : "可立即恢复"}
          </div>
        </div>
        <div className="glass-soft rounded-2xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] text-default-400">
              <BatteryCharging size={12} /> 会客室线索
            </span>
            <span className="num text-sm font-semibold text-foreground">
              {meeting?.clue?.own ?? 0}
              <span className="text-[11px] font-normal text-default-400"> / 7 持有</span>
            </span>
          </div>
          <ProgressBar
            value={((meeting?.clue?.own ?? 0) / 7) * 100}
            className="mt-2"
            barClassName="bg-violet-500"
          />
          <div className="num mt-1.5 text-[10px] text-default-400">
            已接收 {meeting?.clue?.received ?? 0} · 待领取 {meeting?.clue?.needReceive ?? 0}
          </div>
        </div>
      </div>

      {/* 设施 */}
      <div className="mt-4 space-y-4">
        {control ? (
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-default-400">
              <CircleDot size={12} /> 控制中枢
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              <FacilityCard title="控制中枢" level={control.level} icon={Building2} slotId={control.slotId}>
                <RoomChars chars={control.chars} />
              </FacilityCard>
            </div>
          </div>
        ) : null}

        {(building.powers ?? []).length > 0 ? (
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-default-400">
              <Zap size={12} /> 发电站
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {(building.powers ?? []).map((segment, index) => (
                <FacilityCard
                  key={segment.slotId ?? `power-${index}`}
                  title={`发电站 ${index + 1}`}
                  level={segment.level}
                  icon={Zap}
                  slotId={segment.slotId}
                >
                  <RoomChars chars={segment.chars} />
                </FacilityCard>
              ))}
            </div>
          </div>
        ) : null}

        {(building.tradings ?? []).length > 0 ? (
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-default-400">
              <Boxes size={12} /> 贸易站
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {(building.tradings ?? []).map((segment, index) => (
                <FacilityCard
                  key={segment.slotId ?? `trading-${index}`}
                  title={`贸易站 ${index + 1}`}
                  level={segment.level}
                  icon={Boxes}
                  slotId={segment.slotId}
                >
                  <SegmentStatus segment={segment} kind="trading" nowMs={nowMs} />
                  <RoomChars chars={segment.chars} />
                </FacilityCard>
              ))}
            </div>
          </div>
        ) : null}

        {(building.manufactures ?? []).length > 0 ? (
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-default-400">
              <Factory size={12} /> 制造站
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {(building.manufactures ?? []).map((segment, index) => (
                <FacilityCard
                  key={segment.slotId ?? `manufacture-${index}`}
                  title={`制造站 ${index + 1}`}
                  level={segment.level}
                  icon={Factory}
                  slotId={segment.slotId}
                >
                  <SegmentStatus segment={segment} kind="manufacture" nowMs={nowMs} />
                  <RoomChars chars={segment.chars} />
                </FacilityCard>
              ))}
            </div>
          </div>
        ) : null}

        {(building.dormitories ?? []).length > 0 ? (
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-default-400">
              <BedDouble size={12} /> 宿舍
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {(building.dormitories ?? []).map((segment, index) => (
                <FacilityCard
                  key={segment.slotId ?? `dorm-${index}`}
                  title={`宿舍 ${index + 1}`}
                  level={segment.level}
                  icon={BedDouble}
                  slotId={segment.slotId}
                >
                  <SegmentStatus segment={segment} kind="dorm" nowMs={nowMs} />
                  <RoomChars chars={segment.chars} />
                </FacilityCard>
              ))}
            </div>
          </div>
        ) : null}

        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {meeting ? (
            <FacilityCard
              title="会客室"
              level={meeting.level}
              icon={Bell}
              slotId={meeting.slotId}
              badge={meeting.clue?.dailyReward ? "今日已领取" : "今日未领取"}
            >
              {(meeting.clue?.board ?? []).length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {(meeting.clue?.board ?? []).map((clue) => (
                    <span
                      key={clue}
                      className="rounded-md bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-600 dark:text-violet-300"
                    >
                      {clue}
                    </span>
                  ))}
                </div>
              ) : null}
              <RoomChars chars={meeting.chars} />
            </FacilityCard>
          ) : null}
          {building.hire ? (
            <FacilityCard
              title="办公室"
              level={building.hire.level}
              icon={BriefcaseBusiness}
              slotId={building.hire.slotId}
              badge={`联络 ${hire.used}/${hire.total}`}
            >
              <RoomChars chars={building.hire.chars} />
            </FacilityCard>
          ) : null}
          {training ? (
            <FacilityCard
              title="训练室"
              level={training.level}
              icon={GraduationCap}
              slotId={training.slotId}
              badge={training.trainee?.targetSkill !== undefined && training.trainee.targetSkill >= 0 ? "专精中" : "待命"}
            >
              <div className="mt-2.5 space-y-1.5 text-[10px] text-default-500">
                <div className="flex items-center justify-between gap-2">
                  <span>受训干员</span>
                  <span className="num font-medium text-foreground">
                    {training.trainee?.charId ?? "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>训练员</span>
                  <span className="num font-medium text-foreground">
                    {training.trainer?.charId ?? "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>剩余时间</span>
                  <span className="num font-medium text-foreground">
                    {training.remainSecs && training.remainSecs > 0
                      ? formatCountdown(training.remainSecs * 1000)
                      : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>剩余点数</span>
                  <span className="num font-medium text-foreground">
                    {training.remainPoint !== undefined ? training.remainPoint.toFixed(2) : "—"}
                  </span>
                </div>
              </div>
            </FacilityCard>
          ) : null}
        </div>

        {(building.tiredChars ?? []).length > 0 ? (
          <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.05] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <Activity size={14} /> 疲劳干员（{building.tiredChars?.length ?? 0}）
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(building.tiredChars ?? []).map((char, index) => (
                <span
                  key={`${char.charId ?? "tired"}-${index}`}
                  className="flex items-center gap-1.5 rounded-xl bg-default-500/[0.06] py-1 pl-1 pr-2.5"
                >
                  <CharAvatar charId={char.charId} size={24} />
                  <span className="num text-[10px] font-medium text-foreground">
                    {char.charId ?? "干员"}
                  </span>
                  <span className="num text-[10px] text-default-400">{char.roomSlotId ?? ""}</span>
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}

export type ArknightsSection =
  | "all"
  | "overview"
  | "building"
  | "characters"
  | "recruitment"
  | "activities";

export function ArknightsView({
  info,
  nowMs,
  section = "all",
}: {
  info: ArknightsPlayerInfo;
  nowMs: number;
  section?: ArknightsSection;
}) {
  const show = (key: ArknightsSection) => section === "all" || section === key;
  const status = info.status;
  const charInfoMap = info.charInfoMap ?? {};
  const chars = useMemo(() => info.chars ?? [], [info.chars]);
  const [search, setSearch] = useState("");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [professionFilter, setProfessionFilter] = useState("all");
  const [sortBy, setSortBy] = useState("rarity");
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);

  const professions = useMemo(() => {
    const set = new Set<string>();
    for (const char of chars) {
      const profession = char.charId ? charInfoMap[char.charId]?.profession : undefined;
      if (profession) set.add(profession);
    }
    return Array.from(set);
  }, [chars, charInfoMap]);

  const professionOptions = useMemo(
    () => [
      { key: "all", label: "全部职业" },
      ...professions.map((item) => ({ key: item, label: arknightsProfessionLabel(item) })),
    ],
    [professions],
  );

  const filteredChars = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    const list = chars.filter((char) => {
      const meta = char.charId ? charInfoMap[char.charId] : undefined;
      const stars = arknightsStars(meta?.rarity);
      if (rarityFilter !== "all" && String(stars) !== rarityFilter) return false;
      if (professionFilter !== "all" && meta?.profession !== professionFilter) return false;
      if (keyword) {
        const haystack = `${meta?.name ?? ""} ${meta?.appellation ?? ""} ${char.charId ?? ""} ${
          meta?.subProfessionName ?? ""
        }`.toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      const metaA = a.charId ? charInfoMap[a.charId] : undefined;
      const metaB = b.charId ? charInfoMap[b.charId] : undefined;
      if (sortBy === "level") {
        return (b.level ?? 0) - (a.level ?? 0) || arknightsStars(metaB?.rarity) - arknightsStars(metaA?.rarity);
      }
      if (sortBy === "name") {
        return (metaA?.name ?? "").localeCompare(metaB?.name ?? "", "zh-CN");
      }
      if (sortBy === "favor") {
        return (b.favorPercent ?? 0) - (a.favorPercent ?? 0);
      }
      return (
        arknightsStars(metaB?.rarity) - arknightsStars(metaA?.rarity) ||
        (b.level ?? 0) - (a.level ?? 0)
      );
    });
  }, [chars, charInfoMap, search, rarityFilter, professionFilter, sortBy]);

  const selectedChar = selectedCharId ? chars.find((char) => char.charId === selectedCharId) ?? null : null;
  const selectedInfo = selectedCharId ? charInfoMap[selectedCharId] : undefined;

  const ap = status?.ap;
  const apCurrent = ap?.current ?? 0;
  const apMax = ap?.max ?? 0;
  const apRecoverMs = ap?.completeRecoveryTime ? ap.completeRecoveryTime * 1000 - nowMs : 0;
  const expCurrent = status?.exp?.current ?? 0;
  const expMax = status?.exp?.max ?? 0;

  const routineDaily = info.routine?.daily;
  const routineWeekly = info.routine?.weekly;
  const campaign = info.campaign?.reward;
  const tower = info.tower?.reward;
  const recruit = info.recruit ?? [];
  const activities = info.activity ?? [];

  return (
    <div className="space-y-4">
      {/* 玩家信息 */}
      {show("overview") ? (
      <section className="glass-card relative overflow-hidden rounded-2xl border p-5">
        <div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-sky-500/15 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            {status?.avatar?.url ? (
              <SmartImage
                src={status.avatar.url}
                alt={status.name ?? "博士"}
                className="h-16 w-16 shrink-0 rounded-2xl border border-white/20 object-cover shadow-md"
              />
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-sky-500/12 text-sky-600 dark:text-sky-400">
                <UsersRound size={26} />
              </span>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold tracking-tight text-foreground">
                  {status?.name ?? "未知博士"}
                </h2>
                <span className="rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-medium text-sky-600 dark:text-sky-300">
                  明日方舟 · {status?.serverName || "官服"}
                </span>
              </div>
              <div className="num mt-1 text-[11px] text-default-400">
                UID {status?.uid ?? "—"}
                {status?.secretary?.charId ? ` · 助理 ${status.secretary.charId}` : ""}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 font-medium text-foreground">
                  Lv.{status?.level ?? "—"}
                </span>
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 text-default-500">
                  干员 {status?.charCnt ?? chars.length}
                </span>
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 text-default-500">
                  时装 {status?.skinCnt ?? "—"}
                </span>
                <span className="num rounded-full bg-default-500/10 px-2.5 py-1 text-default-500">
                  家具 {status?.furnitureCnt ?? "—"}
                </span>
              </div>
            </div>
          </div>

          <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-3 lg:w-[520px]">
            <div className="glass-soft rounded-2xl px-3 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-default-400">
                <Activity size={12} /> 等级经验
              </div>
              <div className="num mt-1.5 text-sm font-semibold leading-6 text-foreground">
                {expCurrent}
                <span className="text-[11px] font-normal text-default-400"> / {expMax || "—"}</span>
              </div>
              <ProgressBar
                value={expMax > 0 ? (expCurrent / expMax) * 100 : 0}
                className="mt-1.5"
                barClassName="bg-indigo-500"
              />
            </div>
            <div className="glass-soft rounded-2xl px-3 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-default-400">
                <BatteryCharging size={12} /> 理智
              </div>
              <div className="num mt-1.5 text-sm font-semibold leading-6 text-foreground">
                {apCurrent}
                <span className="text-[11px] font-normal text-default-400"> / {apMax || "—"}</span>
              </div>
              <ProgressBar
                value={apMax > 0 ? (apCurrent / apMax) * 100 : 0}
                className="mt-1.5"
                barClassName="bg-emerald-500"
              />
              <div className="num mt-1.5 truncate text-[10px] text-default-400">
                {apCurrent >= apMax
                  ? "理智已回满"
                  : apRecoverMs > 0
                    ? `回满还需 ${formatCountdown(apRecoverMs)}`
                    : "即将回满"}
              </div>
            </div>
            <div className="glass-soft col-span-2 rounded-2xl px-3 py-3 sm:col-span-1">
              <div className="flex items-center gap-1.5 text-[11px] text-default-400">
                <CalendarCheck size={12} /> 注册 / 在线
              </div>
              <div className="num mt-1.5 space-y-1 text-[10px] text-default-500">
                <div>注册 {formatUnixSeconds(status?.registerTs)}</div>
                <div>最近在线 {formatUnixSeconds(status?.lastOnlineTs)}</div>
                <div>数据快照 {formatUnixSeconds(status?.storeTs)}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      ) : null}

      {/* 日程与进度 */}
      {show("overview") ? (
      <SectionCard title="日程与进度" subtitle="日常周常、剿灭与保全派驻进度" icon={CalendarCheck}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="glass-soft rounded-2xl p-3.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-default-400">
              <span>日常任务</span>
              <span className="num font-semibold text-foreground">
                {routineDaily?.current ?? 0} / {routineDaily?.total ?? "—"}
              </span>
            </div>
            <ProgressBar
              value={
                routineDaily?.total ? ((routineDaily.current ?? 0) / routineDaily.total) * 100 : 0
              }
              className="mt-2"
              barClassName="bg-emerald-500"
            />
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-default-400">
              <span>周常任务</span>
              <span className="num font-semibold text-foreground">
                {routineWeekly?.current ?? 0} / {routineWeekly?.total ?? "—"}
              </span>
            </div>
            <ProgressBar
              value={
                routineWeekly?.total ? ((routineWeekly.current ?? 0) / routineWeekly.total) * 100 : 0
              }
              className="mt-2"
              barClassName="bg-sky-500"
            />
          </div>

          <div className="glass-soft rounded-2xl p-3.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-default-400">
              <span>剿灭作战</span>
              <span className="num font-semibold text-foreground">
                {campaign?.current ?? 0} / {campaign?.total ?? "—"}
              </span>
            </div>
            <ProgressBar
              value={campaign?.total ? ((campaign.current ?? 0) / campaign.total) * 100 : 0}
              className="mt-2"
              barClassName="bg-rose-500"
            />
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(info.campaign?.records ?? []).map((record) => (
                <span
                  key={record.campaignId}
                  className="num rounded-md bg-default-500/10 px-1.5 py-0.5 text-[10px] text-default-500"
                >
                  {record.campaignId} · {record.maxKills ?? 0} 击杀
                </span>
              ))}
            </div>
          </div>

          <div className="glass-soft rounded-2xl p-3.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-default-400">
              <span>保全派驻</span>
              <span className="num font-semibold text-foreground">
                {tower?.higherItem?.current ?? 0} / {tower?.higherItem?.total ?? "—"}
              </span>
            </div>
            <ProgressBar
              value={
                tower?.higherItem?.total
                  ? ((tower.higherItem.current ?? 0) / tower.higherItem.total) * 100
                  : 0
              }
              className="mt-2"
              barClassName="bg-violet-500"
            />
            <div className="num mt-2.5 flex flex-wrap gap-1.5 text-[10px] text-default-400">
              <span className="rounded-md bg-default-500/10 px-1.5 py-0.5">
                高难 {tower?.higherItem?.current ?? 0}/{tower?.higherItem?.total ?? "—"}
              </span>
              <span className="rounded-md bg-default-500/10 px-1.5 py-0.5">
                低难 {tower?.lowerItem?.current ?? 0}/{tower?.lowerItem?.total ?? "—"}
              </span>
              {tower?.termTs ? (
                <span className="rounded-md bg-default-500/10 px-1.5 py-0.5">
                  截止 {formatUnixSeconds(tower.termTs)}
                </span>
              ) : null}
            </div>
          </div>

        </div>
      </SectionCard>
      ) : null}

      {/* 公开招募 */}
      {show("recruitment") ? (
        <SectionCard
          title="公开招募"
          subtitle="招募位状态与完成倒计时"
          icon={BriefcaseBusiness}
          action={
            <span className="rounded-full bg-default-500/10 px-2.5 py-1 text-[11px] text-default-500">
              {recruit.length} 个招募位
            </span>
          }
        >
          {recruit.length === 0 ? (
            <div className="rounded-xl bg-default-500/[0.05] p-6 text-center text-xs text-default-500">
              暂无公开招募数据
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {recruit.map((slot, index) => {
                const remainMs = slot.finishTs ? slot.finishTs * 1000 - nowMs : 0;
                const state = slot.state ?? 0;
                const done = state === 2 || (slot.finishTs ? remainMs <= 0 : false);
                return (
                  <div
                    key={index}
                    className={`rounded-2xl border p-4 ${
                      done
                        ? "border-emerald-500/25 bg-emerald-500/[0.07]"
                        : "border-transparent bg-default-500/[0.05]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-default-400">招募位 {index + 1}</span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          done
                            ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                            : "bg-default-500/10 text-default-500"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${done ? "bg-emerald-500" : "bg-default-400"}`} />
                        {done ? "可招募" : RECRUIT_STATE_LABELS[state] ?? "招募中"}
                      </span>
                    </div>
                    <div className="num mt-2 text-lg font-semibold text-foreground">
                      {slot.finishTs
                        ? done
                          ? "已完成"
                          : formatCountdown(remainMs)
                        : "空闲"}
                    </div>
                    <div className="num mt-1 text-[11px] text-default-400">
                      {slot.finishTs
                        ? done
                          ? "可立即招募"
                          : `完成于 ${formatUnixSeconds(slot.finishTs)}`
                        : "尚未开始招募"}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      ) : null}

      {/* 基建 */}
      {show("building") ? (
        info.building ? (
          <BuildingSection building={info.building} nowMs={nowMs} />
        ) : (
          <SectionCard title="基建" subtitle="无人机、设施排班、干员心情与待办状态" icon={Building2}>
            <div className="rounded-xl bg-default-500/[0.05] p-6 text-center text-xs text-default-500">
              暂无基建数据
            </div>
          </SectionCard>
        )
      ) : null}

      {/* 干员 */}
      {show("characters") ? (
      <SectionCard
        title="干员"
        subtitle={`共 ${chars.length} 名干员，点击卡片查看技能与模组`}
        icon={UsersRound}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="搜索干员"
              size="sm"
              variant="bordered"
              placeholder="搜索干员 / 英文名"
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
              aria-label="星级筛选"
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
              <SelectItem key="3">3 星</SelectItem>
              <SelectItem key="2">2 星</SelectItem>
              <SelectItem key="1">1 星</SelectItem>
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
              aria-label="排序方式"
              size="sm"
              variant="bordered"
              className="w-[118px]"
              classNames={SELECT_CLASSES}
              selectedKeys={[sortBy]}
              onSelectionChange={(keys) => setSortBy(Array.from(keys as Set<string>)[0] ?? "rarity")}
            >
              <SelectItem key="rarity">稀有度降序</SelectItem>
              <SelectItem key="level">等级降序</SelectItem>
              <SelectItem key="favor">信赖降序</SelectItem>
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
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {filteredChars.map((char) => (
              <OperatorCard
                key={char.charId}
                char={char}
                info={char.charId ? charInfoMap[char.charId] : undefined}
                onOpen={() => setSelectedCharId(char.charId ?? null)}
              />
            ))}
          </div>
        )}
      </SectionCard>
      ) : null}

      {/* 活动 */}
      {show("activities") ? (
        activities.length > 0 ? (
        <SectionCard title="活动进度" subtitle="限时活动关卡通关进度" icon={Wrench}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {activities.slice(0, 12).map((activity) => (
              <div key={`${activity.actId}-${activity.actReplicaId ?? ""}`} className="glass-soft rounded-2xl p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="num truncate text-xs font-semibold text-foreground">
                    {activity.actId ?? "活动"}
                  </span>
                  {activity.actReplicaId ? (
                    <span className="num rounded-full bg-default-500/10 px-2 py-0.5 text-[10px] text-default-400">
                      {activity.actReplicaId}
                    </span>
                  ) : null}
                </div>
                <div className="mt-2.5 space-y-2">
                  {(activity.zones ?? []).map((zone) => {
                    const cleared = zone.clearedStage ?? 0;
                    const total = zone.totalStage ?? 0;
                    const pct = total > 0 ? (cleared / total) * 100 : 0;
                    return (
                      <div key={zone.zoneId}>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-default-400">
                          <span className="num truncate">{zone.zoneId}</span>
                          <span className="num font-medium text-foreground">
                            {cleared}/{total}
                          </span>
                        </div>
                        <ProgressBar
                          value={pct}
                          className="mt-1 h-1"
                          barClassName={cleared >= total && total > 0 ? "bg-emerald-500" : "bg-primary"}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          {activities.length > 12 ? (
            <div className="mt-3 text-center text-[11px] text-default-400">
              仅展示前 12 个活动，共 {activities.length} 个
            </div>
          ) : null}
        </SectionCard>
        ) : (
          <SectionCard title="活动进度" subtitle="限时活动关卡通关进度" icon={Wrench}>
            <div className="rounded-xl bg-default-500/[0.05] p-6 text-center text-xs text-default-500">
              暂无活动进度数据
            </div>
          </SectionCard>
        )
      ) : null}

      {show("characters") ? (
        <OperatorModal
          char={selectedChar}
          info={selectedInfo}
          onClose={() => setSelectedCharId(null)}
        />
      ) : null}
    </div>
  );
}

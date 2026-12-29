import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { ArknightsView } from "../../components/game/ArknightsView";
import { EndfieldView } from "../../components/game/EndfieldView";
import { EmptyState } from "../../components/ui";
import type { ArknightsPlayerInfo, EndfieldDetail } from "../../game-types";
import { useActiveGame } from "../../GameContext";
import { useGameDataOutlet } from "./GameDataLayout";

function EndfieldDetailGuard({ children }: { children: (detail: EndfieldDetail) => ReactNode }) {
  const { data } = useGameDataOutlet();
  const detail = (data.data as { detail?: EndfieldDetail }).detail;
  if (!detail) {
    return (
      <EmptyState
        title="暂无角色详情数据"
        description="森空岛上没有返回该角色的终末地详情数据，可稍后刷新重试。"
      />
    );
  }
  return <>{children(detail)}</>;
}

function ArknightsInfoGuard({
  children,
}: {
  children: (info: ArknightsPlayerInfo, nowMs: number) => ReactNode;
}) {
  const { data, nowMs } = useGameDataOutlet();
  const info = data.data as unknown as ArknightsPlayerInfo;
  if (!info || typeof info !== "object" || !info.status) {
    return (
      <EmptyState
        title="暂无玩家数据"
        description="森空岛上没有返回该角色的明日方舟数据，可稍后刷新重试。"
      />
    );
  }
  return <>{children(info, nowMs)}</>;
}

/* ------------------------------ 总览 ------------------------------ */

export function GameOverviewPage() {
  const { data, nowMs } = useGameDataOutlet();
  if (data.role.game === "endfield") {
    return (
      <EndfieldDetailGuard>
        {(detail) => <EndfieldView detail={detail} nowMs={nowMs} section="overview" />}
      </EndfieldDetailGuard>
    );
  }
  return (
    <ArknightsInfoGuard>
      {(info, now) => <ArknightsView info={info} nowMs={now} section="overview" />}
    </ArknightsInfoGuard>
  );
}

/* ------------------------------ 干员 ------------------------------ */

export function GameCharactersPage() {
  const { data, nowMs } = useGameDataOutlet();
  if (data.role.game === "endfield") {
    return (
      <EndfieldDetailGuard>
        {(detail) => <EndfieldView detail={detail} nowMs={nowMs} section="characters" />}
      </EndfieldDetailGuard>
    );
  }
  return (
    <ArknightsInfoGuard>
      {(info, now) => <ArknightsView info={info} nowMs={now} section="characters" />}
    </ArknightsInfoGuard>
  );
}

/* ---------------------------- 终末地独占 ---------------------------- */

export function SpaceshipPage() {
  const { nowMs } = useGameDataOutlet();
  const { activeGame } = useActiveGame();
  if (activeGame !== "endfield") return <Navigate to="/game-data" replace />;
  return (
    <EndfieldDetailGuard>
      {(detail) => <EndfieldView detail={detail} nowMs={nowMs} section="spaceship" />}
    </EndfieldDetailGuard>
  );
}

export function DomainPage() {
  const { nowMs } = useGameDataOutlet();
  const { activeGame } = useActiveGame();
  if (activeGame !== "endfield") return <Navigate to="/game-data" replace />;
  return (
    <EndfieldDetailGuard>
      {(detail) => <EndfieldView detail={detail} nowMs={nowMs} section="domain" />}
    </EndfieldDetailGuard>
  );
}

export function MedalsPage() {
  const { nowMs } = useGameDataOutlet();
  const { activeGame } = useActiveGame();
  if (activeGame !== "endfield") return <Navigate to="/game-data" replace />;
  return (
    <EndfieldDetailGuard>
      {(detail) => <EndfieldView detail={detail} nowMs={nowMs} section="medals" />}
    </EndfieldDetailGuard>
  );
}

/* --------------------------- 明日方舟独占 --------------------------- */

export function BuildingPage() {
  useGameDataOutlet();
  const { activeGame } = useActiveGame();
  if (activeGame !== "arknights") return <Navigate to="/game-data" replace />;
  return (
    <ArknightsInfoGuard>
      {(info, now) => <ArknightsView info={info} nowMs={now} section="building" />}
    </ArknightsInfoGuard>
  );
}

export function RecruitmentPage() {
  useGameDataOutlet();
  const { activeGame } = useActiveGame();
  if (activeGame !== "arknights") return <Navigate to="/game-data" replace />;
  return (
    <ArknightsInfoGuard>
      {(info, now) => <ArknightsView info={info} nowMs={now} section="recruitment" />}
    </ArknightsInfoGuard>
  );
}

export function ActivitiesPage() {
  useGameDataOutlet();
  const { activeGame } = useActiveGame();
  if (activeGame !== "arknights") return <Navigate to="/game-data" replace />;
  return (
    <ArknightsInfoGuard>
      {(info, now) => <ArknightsView info={info} nowMs={now} section="activities" />}
    </ArknightsInfoGuard>
  );
}

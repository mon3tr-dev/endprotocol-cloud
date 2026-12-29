import {
  Award,
  BriefcaseBusiness,
  CalendarCheck,
  Factory,
  Gamepad2,
  MapPin,
  Rocket,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { Game } from "./types";

/**
 * 游戏数据栏目（与本地客户端侧栏一致：每个栏目一个独立页面）。
 * `path` 为空串表示 `/game-data` 总览。
 */
export interface GamePageDef {
  game: Game;
  path: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

export const GAME_PAGES: GamePageDef[] = [
  {
    game: "endfield",
    path: "",
    label: "总览",
    description: "终末地玩家信息、通行证、日常周常与理智概况",
    icon: Gamepad2,
  },
  {
    game: "endfield",
    path: "characters",
    label: "干员",
    description: "终末地干员列表、技能、天赋与装备",
    icon: UsersRound,
  },
  {
    game: "endfield",
    path: "spaceship",
    label: "帝江号",
    description: "帝江号舱室等级与派驻干员的心情、信赖状态",
    icon: Rocket,
  },
  {
    game: "endfield",
    path: "domain",
    label: "地区",
    description: "地区建设据点等级、调度券库存与驻守干员",
    icon: MapPin,
  },
  {
    game: "endfield",
    path: "medals",
    label: "奖章",
    description: "终末地成就奖章收集进度",
    icon: Award,
  },
  {
    game: "arknights",
    path: "",
    label: "总览",
    description: "明日方舟玩家信息、日常周常、剿灭与保全派驻概况",
    icon: Gamepad2,
  },
  {
    game: "arknights",
    path: "characters",
    label: "干员",
    description: "明日方舟干员列表、技能与模组",
    icon: UsersRound,
  },
  {
    game: "arknights",
    path: "building",
    label: "基建",
    description: "无人机、设施排班、干员心情与待办状态",
    icon: Factory,
  },
  {
    game: "arknights",
    path: "recruitment",
    label: "公开招募",
    description: "公开招募栏位状态与完成倒计时",
    icon: BriefcaseBusiness,
  },
  {
    game: "arknights",
    path: "activities",
    label: "活动进度",
    description: "限时活动关卡通关进度",
    icon: CalendarCheck,
  },
];

export function gamePagePath(def: GamePageDef): string {
  return def.path ? `/game-data/${def.path}` : "/game-data";
}

export function gamePagesFor(game: Game): GamePageDef[] {
  return GAME_PAGES.filter((page) => page.game === game);
}

/** 当前 URL 对应的游戏数据栏目路径段（`/game-data/domain` → `domain`）。 */
export function gamePageSegment(pathname: string): string {
  if (!pathname.startsWith("/game-data")) return "";
  return pathname.slice("/game-data".length).replace(/^\/+|\/+$/g, "");
}

export function findGamePage(game: Game, pathname: string): GamePageDef | null {
  const segment = gamePageSegment(pathname);
  return (
    GAME_PAGES.find((page) => page.game === game && page.path === segment) ?? null
  );
}

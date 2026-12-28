/* 森空岛游戏数据（经云端代理返回的原始结构）的宽松类型定义。 */

export interface NamedValue {
  key?: string;
  value?: string;
}

/* ------------------------------ 终末地 ------------------------------ */

export interface EndfieldSkill {
  id?: string;
  name?: string;
  type?: NamedValue;
  property?: NamedValue;
  iconUrl?: string;
  desc?: string;
}

export interface EndfieldTalent {
  id?: string;
  name?: string;
  iconUrl?: string;
  desc?: string;
  lockedIconUrl?: string;
}

export interface EndfieldEquip {
  equipId?: string;
  equipData?: {
    id?: string;
    name?: string;
    iconUrl?: string;
    rarity?: NamedValue;
    type?: NamedValue;
    level?: NamedValue;
    properties?: string[];
    suit?: { id?: string; name?: string };
  };
}

export interface EndfieldChar {
  id?: string;
  level?: number;
  evolvePhase?: number;
  potentialLevel?: number;
  ownTs?: string;
  charData?: {
    id?: string;
    name?: string;
    avatarSqUrl?: string;
    avatarRtUrl?: string;
    illustrationUrl?: string;
    rarity?: NamedValue;
    profession?: NamedValue;
    property?: NamedValue;
    weaponType?: NamedValue;
    tags?: string[];
    skills?: EndfieldSkill[];
    abilityTalents?: EndfieldTalent[];
    combatTalents?: EndfieldTalent[];
    cultivationTalents?: EndfieldTalent[];
  };
  userSkills?: Record<string, { skillId?: string; level?: number; maxLevel?: number }>;
  weapon?: {
    level?: number;
    refineLevel?: number;
    breakthroughLevel?: number;
    weaponData?: {
      id?: string;
      name?: string;
      iconUrl?: string;
      rarity?: NamedValue;
      type?: NamedValue;
      function?: string;
      description?: string;
      skills?: NamedValue[];
    };
  };
  bodyEquip?: EndfieldEquip;
  armEquip?: EndfieldEquip;
  firstAccessory?: EndfieldEquip;
  secondAccessory?: EndfieldEquip;
  tacticalItem?: EndfieldEquip;
}

export interface EndfieldRoomChar {
  charId?: string;
  physicalStrength?: number;
  favorability?: number;
  avatarUrl?: string;
}

export interface EndfieldRoom {
  id?: string;
  type?: number;
  level?: number;
  chars?: EndfieldRoomChar[];
  reports?: Record<string, unknown>;
}

export interface EndfieldSettlement {
  id?: string;
  name?: string;
  level?: number;
  exp?: string;
  expToLevelUp?: string;
  remainMoney?: string;
  moneyMax?: string;
  officerCharIds?: string;
  officerCharAvatar?: string;
  lastTickTime?: string;
  isFinalMaxLevel?: boolean;
}

export interface EndfieldDomain {
  domainId?: string;
  name?: string;
  level?: number;
  settlements?: EndfieldSettlement[];
  moneyMgr?: { total?: string; count?: string };
  collections?: unknown[];
  levels?: unknown[];
  factory?: unknown;
}

export interface EndfieldMedal {
  achievementData?: {
    id?: string;
    name?: string;
    initIcon?: string;
    reforge2Icon?: string;
    reforge3Icon?: string;
    platedIcon?: string;
    cateName?: string;
    cate?: string;
    initLevel?: number;
  };
  level?: number;
  isPlated?: boolean;
  obtainTs?: string;
}

export interface EndfieldDetail {
  base?: {
    serverName?: string;
    roleId?: string;
    name?: string;
    createTime?: string;
    saveTime?: string;
    lastLoginTime?: string;
    exp?: number;
    level?: number;
    worldLevel?: number;
    gender?: number;
    avatarUrl?: string;
    mainMission?: { id?: string; description?: string };
    charNum?: number;
    weaponNum?: number;
    docNum?: number;
  };
  chars?: EndfieldChar[];
  achieve?: { achieveMedals?: EndfieldMedal[] };
  spaceShip?: { rooms?: EndfieldRoom[] };
  domain?: EndfieldDomain[];
  dungeon?: { curStamina?: string; maxTs?: string; maxStamina?: string };
  bpSystem?: { curLevel?: number; maxLevel?: number };
  dailyMission?: { dailyActivation?: number; maxDailyActivation?: number };
  weeklyMission?: { score?: number; total?: number };
  currentTs?: string;
}

/* ----------------------------- 明日方舟 ----------------------------- */

export interface ArknightsStatus {
  name?: string;
  uid?: string;
  level?: number;
  exp?: { current?: number; max?: number };
  ap?: {
    completeRecoveryTime?: number;
    current?: number;
    lastApAddTime?: number;
    max?: number;
  };
  avatar?: { id?: string; type?: string; url?: string };
  charCnt?: number;
  skinCnt?: number;
  furnitureCnt?: number;
  mainStageProgress?: string;
  secretary?: { charId?: string; skinId?: string };
  serverName?: string;
  registerTs?: number;
  lastOnlineTs?: number;
  storeTs?: number;
}

export interface ArknightsChar {
  charId?: string;
  defaultEquipId?: string;
  defaultSkillId?: string;
  equip?: Array<{ id?: string; level?: number; locked?: boolean }>;
  evolvePhase?: number;
  exp?: number;
  favorPercent?: number;
  gainTime?: number;
  level?: number;
  mainSkillLvl?: number;
  potentialRank?: number;
  rarity?: number;
  skills?: Array<{ id?: string; specializeLevel?: number }>;
  skinId?: string;
  sortId?: number;
}

export interface ArknightsCharInfo {
  id?: string;
  name?: string;
  rarity?: number;
  profession?: string;
  appellation?: string;
  displayNumber?: string;
  subProfessionId?: string;
  subProfessionName?: string;
  nationId?: string;
  sortId?: number;
}

export interface ArknightsRoomChar {
  charId?: string;
  ap?: number;
  index?: number;
  lastApAddTime?: number;
  workTime?: number;
  roomSlotId?: string;
}

export interface ArknightsRoomSegment {
  slotId?: string;
  slotState?: number;
  level?: number;
  chars?: ArknightsRoomChar[];
  complete?: number;
  completeWorkTime?: number;
  capacity?: number;
  stock?: number;
  stockLimit?: number;
  strategy?: string;
  formulaId?: string;
  speed?: number;
  weight?: number;
  remain?: number;
  lastUpdateTime?: number;
  comfort?: number;
  clue?: {
    board?: string[];
    dailyReward?: boolean;
    needReceive?: number;
    own?: number;
    received?: number;
    sharing?: boolean;
    shareCompleteTime?: number;
  };
}

export interface ArknightsHire {
  chars?: ArknightsRoomChar[];
  completeWorkTime?: number;
  level?: number;
  refreshCount?: number;
  slotId?: string;
  slotState?: number;
  state?: number;
}

export interface ArknightsTraining {
  lastUpdateTime?: number;
  level?: number;
  remainPoint?: number;
  remainSecs?: number;
  slotId?: string;
  slotState?: number;
  speed?: number;
  trainee?: { ap?: number; charId?: string; lastApAddTime?: number; targetSkill?: number };
  trainer?: { ap?: number; charId?: string; lastApAddTime?: number };
}

export interface ArknightsBuilding {
  control?: ArknightsRoomSegment;
  corridors?: ArknightsRoomSegment[];
  elevators?: ArknightsRoomSegment[];
  furniture?: { total?: number };
  hire?: ArknightsHire | null;
  labor?: { lastUpdateTime?: number; maxValue?: number; remainSecs?: number; value?: number };
  manufactures?: ArknightsRoomSegment[];
  meeting?: ArknightsRoomSegment | null;
  powers?: ArknightsRoomSegment[];
  tiredChars?: ArknightsRoomChar[];
  tradings?: ArknightsRoomSegment[];
  dormitories?: ArknightsRoomSegment[];
  training?: ArknightsTraining | null;
}

export interface ArknightsActivity {
  actId?: string;
  actReplicaId?: string;
  zones?: Array<{
    clearedStage?: number;
    totalStage?: number;
    zoneId?: string;
    zoneReplicaId?: string;
  }>;
}

export interface ArknightsPlayerInfo {
  status?: ArknightsStatus;
  chars?: ArknightsChar[];
  charInfoMap?: Record<string, ArknightsCharInfo>;
  recruit?: Array<{ state?: number; startTs?: number; finishTs?: number }>;
  routine?: {
    daily?: { current?: number; total?: number };
    weekly?: { current?: number; total?: number };
  };
  campaign?: {
    reward?: { current?: number; total?: number };
    records?: Array<{ campaignId?: string; maxKills?: number }>;
  };
  tower?: {
    reward?: {
      higherItem?: { current?: number; total?: number };
      lowerItem?: { current?: number; total?: number };
      termTs?: number;
    };
    records?: Array<{ best?: number; towerId?: string }>;
  };
  building?: ArknightsBuilding;
  activity?: ArknightsActivity[];
  currentTs?: number;
}

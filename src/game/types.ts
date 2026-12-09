import type {DifficultyId} from './constants';

/** 敵人材質類型（§5.3 反應矩陣對應） */
export type MaterialKind = '血肉' | '金屬' | '玻璃' | '木頭' | '布料' | '能量護盾';

/** 敵人 ID（第一幕 §9.10 圖鑑） */
export type EnemyKind =
  | 'sniper' // 天台狙擊手
  | 'patrol' // 後巷巡邏警員
  | 'shield' // 鐵盾警員
  | 'normal' // 普通警員
  | 'sheriff' // 霰彈槍警長
  | 'heavy' // 重甲警員
  | 'rehearsal' // 排練警員
  | 'boss'; // 龍哥

export interface EnemyState {
  id: string;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  material: MaterialKind;
  /** 剩餘定身秒數 */
  frozen: number;
  /** 剩餘易碎標記秒數 */
  fragile: number;
  /** 是否被靜音（無法召喚/開火） */
  silenced: number;
  /** 下次近身攻擊冷卻剩餘秒數 */
  attackCooldown: number;
  /** 遠程前搖剩餘秒數（狙擊／警長扇形） */
  windup: number;
  x: number;
  z: number;
  alive: boolean;
}

/** 剪輯能力 ID（§4.2 五大能力） */
export type AbilityId = 'jumpCut' | 'clone' | 'pip' | 'desync' | 'frameSlow';

/** 玩家戰鬥狀態 */
export interface PlayerState {
  hp: number;
  reel: number;
  combo: number;
  comboTimer: number; // 連擊計時，歸零降層
  heat: number;
  dashCooldown: number;
  invuln: number;
  x: number;
  z: number;
  facing: number; // 面向角度
  /** 抽格慢動作剩餘秒數（§3.1.5） */
  slowmo: number;
  /** 各剪輯能力冷卻剩餘秒數 */
  abilityCooldowns: Record<AbilityId, number>;
}

/** 場上音效球（已掉落待抓取） */
export interface OrbDrop {
  id: string;
  orbId: string;
  x: number;
  z: number;
  /** 可抓取剩餘秒數（§5.2 生成後 8.0s） */
  ttl: number;
}

/** 影分身（複製貼上） */
export interface CloneState {
  id: string;
  life: number;
  hp: number;
  x: number;
  z: number;
  facing: number;
  /** 分身下次攻擊冷卻 */
  attackTimer: number;
  /** 分身傷害倍率（對照插件加成） */
  damageScale: number;
}

/** 畫中畫素材槽（§3.1.3 跨場借物） */
export interface PipSlot {
  id: string;
  slot: number;
  prefabId: string;
  label: string;
  /** 剩餘存在秒數 */
  life: number;
  x: number;
  z: number;
}

/** 單局結算狀態 */
export type RunResult = 'playing' | 'defeated' | 'cleared';

/** 局內統計（結算與成就用） */
export interface RunStats {
  critHits: number;
  maxCombo: number;
  perfectDodges: number;
  orbsCast: number;
  clonesSummoned: number;
}

/** 單局遊戲狀態 */
export interface GameState {
  version: number;
  difficulty: DifficultyId;
  stageId: string; // 例如 'act1-1'
  /** 目前節點索引（對照 STAGE_CATALOG） */
  stageIndex: number;
  /** 目前節點內的波次索引 */
  stageWave: number;
  player: PlayerState;
  enemies: EnemyState[];
  orbs: OrbDrop[];
  heldOrbs: string[]; // 持有音效球 orbId 清單
  clones: CloneState[];
  pips: PipSlot[];
  /** 已取得插件 id（重複取得會累加，供權重與重複規則判定） */
  plugins: string[];
  /** 待選插件 id 三選一（結算／節點獎勵彈窗） */
  pendingChoices: string[];
  result: RunResult;
  kills: number;
  timeElapsed: number;
  heatTier: string;
  /** Boss 階段（1/2/3），非 Boss 為 0 */
  bossPhase: number;
  /** 票房累計（結算獎勵基礎） */
  boxOffice: number;
  stats: RunStats;
  seed: number;
}

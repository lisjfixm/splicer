import type {DifficultyId} from './constants';

/** 敵人材質類型（§5.3 反應矩陣對應） */
export type MaterialKind = '血肉' | '金屬' | '玻璃' | '木頭' | '布料' | '能量護盾';

/** 敵人 ID（第一幕 §9.10 + v0.3.0 + v0.4.0 + v0.5.0 IMAX攝影機甲/威亞特技殺手，共 14 種） */
export type EnemyKind =
  | 'sniper' // 天台狙擊手
  | 'patrol' // 後巷巡邏警員
  | 'shield' // 鐵盾警員
  | 'normal' // 普通警員
  | 'sheriff' // 霰彈槍警長
  | 'heavy' // 重甲警員
  | 'rehearsal' // 排練警員
  | 'pyro' // v0.3.0 煙火特技師
  | 'director_drone' // v0.3.0 空拍機鏡頭
  | 'stunt_car' // v0.4.0 特技飛車手
  | 'sound_engineer' // v0.4.0 音效干擾師
  | 'camera_mech' // v0.5.0 IMAX 攝影機甲
  | 'wire_assassin' // v0.5.0 威亞特技殺手
  | 'boom_operator' // v0.6.0 重裝收音坦克
  | 'lighting_rig' // v0.6.0 高空追光燈塔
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
  /** 遠程／衝鋒前搖剩餘秒數 */
  windup: number;
  x: number;
  z: number;
  alive: boolean;
  /** Boss 專用：NG 破防累積值（0..100）與破防剩餘秒數 */
  stagger?: number;
  staggered?: number;
  /** Boss 專用：已觸發的階段召喚紀錄 */
  summonedPhase?: number;
}

/** 敵方遠程彈道（狙擊／散彈／Boss 飛刃／煙火火球／空拍機閃光彈／音效干擾聲波／IMAX 雙束雷射） */
export type ProjectileKind =
  | 'sniper'
  | 'pellet'
  | 'bossBlade'
  | 'fireball'
  | 'dronePulse'
  | 'sonicWave'
  | 'imaxBeam'
  | 'subwooferRing'
  | 'strobeBolt';

export interface ProjectileState {
  id: string;
  kind: ProjectileKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  radius: number;
  life: number;
  sourceId: string;
}

/** 片場可互動環境道具（乳豬／油桶／聚光燈／收音吊桿／搖臂攝影機／IMAX 70mm 放映機） */
export type StagePropKind = 'foam_pig' | 'barrel' | 'spotlight' | 'boom_mic' | 'film_crane' | 'imax_projector' | 'dolby_console';

export interface StagePropState {
  id: string;
  kind: StagePropKind;
  label: string;
  x: number;
  z: number;
  used: boolean;
  cooldown: number;
}

/** v0.3.0 場上片場盒飯（回血與回 Reel 掉落物） */
export interface LunchboxDrop {
  id: string;
  x: number;
  z: number;
  ttl: number;
  hpHeal: number;
  reelHeal: number;
}

/** 剪輯能力 ID（§4.2 五大能力） */
export type AbilityId = 'jumpCut' | 'clone' | 'pip' | 'desync' | 'frameSlow';

/** 流派協同 ID（v0.5.0 十二大剪輯流派） */
export type SynergyId =
  | 'quickCut'
  | 'cloneArmy'
  | 'crossSet'
  | 'soundDesync'
  | 'stuntMaster'
  | 'boxOffice'
  | 'stunt'
  | 'noir'
  | 'golden'
  | 'cinema'
  | 'imax'
  | 'wire'
  | 'atmos'
  | 'colorist';

/** v0.3.0 三大剪刀剪輯架式 */
export type ScissorsStance = 'montage' | 'longTake' | 'pyroCut' | 'atmosSync';

/** v0.3.0 四大片場拍攝契約詞綴 */
export type MutatorId = 'oneTake' | 'bulletHell' | 'tightReel' | 'glassStar';

/** v0.4.0 片場補給站商品 ID（6 款） */
export type ShopItemId = 'lunchbox' | 'rareOrb' | 'sharpen' | 'rerollPack' | 'ultBattery' | 'relicBox' | 'atmosTuning';

/** v0.5.0 八款金像獎膠片遺物 */
export type RelicId =
  | 'golden_clapper'
  | 'silver_reel'
  | 'stunt_vest'
  | 'anamorphic_lens'
  | 'vintage_mic'
  | 'director_chair'
  | 'imax_prism'
  | 'wire_harness'
  | 'dolby_badge'
  | 'color_wheel';

/** v0.5.0 片場即時導演指令類型 */
export type DirectorOrderKind =
  | 'combo_12'
  | 'cut_bullets_2'
  | 'use_prop_1'
  | 'cast_orbs_2'
  | 'kills_3'
  | 'perfect_dodge_2';

/** v0.5.0 片場即時導演指令狀態 */
export interface DirectorOrderState {
  kind: DirectorOrderKind;
  label: string;
  target: number;
  baseline: number;
  progress: number;
  completed: boolean;
}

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
  /** v0.4.0 導演終極一刀蓄力槽（0..100） */
  ultimateGauge: number;
  /** v0.4.0 特技護盾值（受擊時優先於 HP 扣除） */
  shield: number;
  /** v0.4.0 距離上次受擊秒數（供導演摺疊椅脫戰緩回判定） */
  sinceDamageSec: number;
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

/** 局內統計（結算與成就用，保持 v1 欄位向後相容） */
export interface RunStats {
  critHits: number;
  maxCombo: number;
  perfectDodges: number;
  orbsCast: number;
  clonesSummoned: number;
}

/** v0.2.0 擴充局內統計 */
export interface RunStatsV2 {
  bulletsCut: number;
  chainReactions: number;
  propsUsed: number;
  bossBreaks: number;
  endlessLoops: number;
  damageTakenCount: number;
}

/** v0.3.0 擴充局內統計 */
export interface RunStatsV3 {
  lunchboxesPicked: number;
  shopPurchases: number;
  thunderChains: number;
  rewindsCast: number;
  bossRushClears: number;
}

/** v0.4.0 擴充局內統計 */
export interface RunStatsV4 {
  ultimatesCast: number;
  bulletsReflected: number;
  lasersFired: number;
  cranesTriggered: number;
  shieldBlocked: number;
  relicsCollected: number;
}

/** v0.5.0 擴充局內統計 */
export interface RunStatsV5 {
  ordersCompleted: number;
  imaxFlaresCast: number;
  cutReelsCast: number;
  projectorsTriggered: number;
}

/** v0.6.0 擴充局內統計 */
export interface RunStatsV6 {
  atmosSurges: number;
  atmosBassCast: number;
  colorGradesCast: number;
  consolesTriggered: number;
}

/** 單局遊戲狀態 */
export interface GameState {
  version: number;
  difficulty: DifficultyId;
  stance: ScissorsStance;
  mutators: MutatorId[];
  bossRush: boolean;
  stageId: string; // 例如 'act1-1'
  /** 目前節點索引（對照 STAGE_CATALOG） */
  stageIndex: number;
  /** 目前節點內的波次索引 */
  stageWave: number;
  player: PlayerState;
  enemies: EnemyState[];
  projectiles: ProjectileState[];
  stageProps: StagePropState[];
  lunchboxes: LunchboxDrop[];
  orbs: OrbDrop[];
  heldOrbs: string[]; // 持有音效球 orbId 清單
  clones: CloneState[];
  pips: PipSlot[];
  /** 已取得插件 id（重複取得會累加，供權重與重複規則判定） */
  plugins: string[];
  /** v0.5.0 已持有金像獎膠片遺物（不重複，最多 8 件） */
  relics: RelicId[];
  /** v0.5.0 目前生效的片場即時導演指令 */
  directorOrder: DirectorOrderState | null;
  /** 待選插件 id 三選一（結算／節點獎勵彈窗） */
  pendingChoices: string[];
  /** 本輪三選一剩餘重骰次數 */
  rerollsLeft: number;
  /** 本輪補給站已購買清單 */
  shopPurchased: ShopItemId[];
  /** 透過補給站打磨獲得的永久攻擊倍率加成 */
  permanentAtkBonus: number;
  /** 無盡導演剪輯輪次（0 為第一幕主線，>=1 為無盡輪次） */
  endlessLoop: number;
  result: RunResult;
  kills: number;
  timeElapsed: number;
  heatTier: string;
  /** Boss 階段（1/2/3），非 Boss 為 0 */
  bossPhase: number;
  /** 票房累計（結算獎勵基礎） */
  boxOffice: number;
  stats: RunStats;
  v2Stats: RunStatsV2;
  v3Stats: RunStatsV3;
  v4Stats: RunStatsV4;
  v5Stats: RunStatsV5;
  v6Stats: RunStatsV6;
  seed: number;
}

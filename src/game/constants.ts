import type {DirectorOrderKind, MutatorId, RelicId, ScissorsStance, ShopItemId, SynergyId} from './types';

/**
 * SPLICER 全域數值常數（v0.6.0 杜比全景聲母帶典藏版）。
 */

export const APP_VERSION = '0.6.0';

/** §2.4 全域常數（行動端預設） */
export const GLOBAL = {
  DAMAGE_SCALE: 1.0,
  SPEED_SCALE: 1.0,
  MAX_ENTITY_COUNT: 48,
  MAX_PARTICLE_COUNT: 256,
  MAX_PROJECTILE_COUNT: 40,
  TICK_RATE: 30,
  RING_BUFFER_HZ: 20,
  RING_BUFFER_SECONDS: 2.5,
  MAX_CLONE_COUNT: 4,
  MAX_PIP_SLOTS: 2,
  MAX_ORB_HELD: 2,
} as const;

/** §4.1 玩家基礎屬性 */
export const PLAYER = {
  MAX_HP: 100,
  MAX_REEL: 120,
  START_REEL: 120,
  ATTACK_DAMAGE: [10, 10, 15] as const,
  ATTACK_REEL_REGEN: 8,
  ATTACK_INTERVAL: 1.2,
  MOVE_SPEED: 6.0,
  DASH_SPEED: 12.0,
  DASH_DURATION: 0.25,
  DASH_INVULN: 0.25,
  HIT_STUN: 0.3,
  REVIVE_INVULN: 2.0,
  HIT_INVULN: 0.8,
} as const;

/** §4.3 普攻手感與命中判定常數 */
export const MELEE = {
  RANGE: 2.3,
  CONE_HALF: Math.PI / 3.6,
  COMBO_WINDOW: 3.0,
  PICKUP_RADIUS: 1.45,
  PROP_RADIUS: 2.15,
  ORB_TTL: 8.0,
  LUNCHBOX_TTL: 14.0,
} as const;

/** §4.2 剪輯能力消耗與冷卻 */
export const ABILITIES = {
  JUMP_CUT: {reelCost: 15, cooldown: 0.5, deleteMin: 0.5, deleteMax: 1.5, bulletClearRadius: 5.5, bulletReelRefund: 8},
  CLONE: {reelCost: 20, cooldown: 1.0, cloneLife: 4.0, cloneDamageScale: 0.8, cloneHp: 1},
  PIP: {reelCost: 30, cooldown: 2.0, objectLife: 5.0, crossActExtraCost: 10},
  ORB_GRAB: {reelCost: 8, cooldown: 0.3, holdLife: 5.0},
  FRAME_SLOW: {reelPerSec: 5, minScale: 0.1, maxScale: 1.0},
  FRAME_FAST: {reelPerSec: 8, maxScale: 3.0},
  REROLL_HEAT_COST: 150,
  REROLL_MAX_PER_CHOICE: 2,
} as const;

/** v0.4.0 導演終極一刀（Director's Cut）常數 */
export const ULTIMATE = {
  MAX_GAUGE: 100,
  RADIUS: 8.5,
  DAMAGE: 120,
  FREEZE: 2.5,
  FRAGILE: 4.0,
  BOSS_STAGGER: 45,
  INVULN: 1.5,
  HEAL: 15,
  BULLET_REEL_REFUND: 5,
  CHARGE_KILL: 8,
  CHARGE_CRIT: 3,
  CHARGE_DODGE: 12,
  CHARGE_BULLET_CUT: 10,
  CHARGE_PROP: 10,
  CHARGE_BOSS_BREAK: 20,
} as const;

/** §4.5 連擊評級區間 */
export const COMBO_TIERS = [
  {min: 0, max: 4, grade: 'D', damageBonus: 0, reelBonus: 0},
  {min: 5, max: 9, grade: 'C', damageBonus: 0.05, reelBonus: 0.1},
  {min: 10, max: 19, grade: 'B', damageBonus: 0.1, reelBonus: 0.2},
  {min: 20, max: 34, grade: 'A', damageBonus: 0.2, reelBonus: 0.3},
  {min: 35, max: 49, grade: 'S', damageBonus: 0.35, reelBonus: 0.5},
  {min: 50, max: 99, grade: 'S++', damageBonus: 0.5, reelBonus: 0.8},
] as const;

/** §5.1 十大音效球（含 v0.3.0 雷鳴/倒帶 + v0.4.0 鎂光雷射/黑膠反彈） */
export interface OrbDef {
  id: string;
  label: string;
  damage: number;
  range: string;
  radius: number;
  cone: boolean;
  duration: number;
  tags: string[];
  cooldown: number;
  dropRate: number;
}

export const ORB_CATALOG: OrbDef[] = [
  {id: 'shotgun', label: '霰彈槍轟鳴', damage: 80, range: '扇形 6m / 60°', radius: 6, cone: true, duration: 0, tags: ['貫穿'], cooldown: 1.0, dropRate: 0.5},
  {id: 'brake', label: '巴士急煞尖嘯', damage: 0, range: '半徑 3m', radius: 3, cone: false, duration: 2.0, tags: ['定身'], cooldown: 2.0, dropRate: 1.0},
  {id: 'glass', label: '玻璃碎裂聲', damage: 0, range: '半徑 3m', radius: 3, cone: false, duration: 0, tags: ['易碎'], cooldown: 1.0, dropRate: 0.8},
  {id: 'laugh', label: '罐頭笑聲', damage: 0, range: '半徑 5m', radius: 5, cone: false, duration: 1.8, tags: ['僵直', '增傷+30%'], cooldown: 2.0, dropRate: 0.4},
  {id: 'nuke', label: '麥可貝核爆', damage: 130, range: '半徑 7m', radius: 7, cone: false, duration: 0, tags: ['連鎖引爆金屬'], cooldown: 5.0, dropRate: 0.3},
  {id: 'mute', label: '靜音', damage: 0, range: '單體', radius: 0, cone: false, duration: 5.0, tags: ['無效化'], cooldown: 3.0, dropRate: 0.3},
  {id: 'thunder', label: '片場雷鳴電弧', damage: 65, range: '連鎖 6.5m / 4目標', radius: 6.5, cone: false, duration: 0, tags: ['電擊', '連鎖金屬 2x'], cooldown: 2.0, dropRate: 0.45},
  {id: 'rewind', label: '磁帶倒帶回溯', damage: 25, range: '聚怪 5.5m + 回15HP', radius: 5.5, cone: false, duration: 1.8, tags: ['定身', '倒帶回血'], cooldown: 3.0, dropRate: 0.35},
  {id: 'spotlight_beam', label: '鎂光焦點雷射', damage: 95, range: '直線貫穿 10m', radius: 10, cone: true, duration: 4.0, tags: ['電擊', '貫穿破盾 2.5x'], cooldown: 2.2, dropRate: 0.4},
  {id: 'vinyl_scratch', label: '黑膠刮盤震波', damage: 35, range: '反彈 6m 內全部彈道', radius: 6, cone: false, duration: 1.5, tags: ['爆炸', '彈道反彈'], cooldown: 2.5, dropRate: 0.4},
  {id: 'imax_flare', label: 'IMAX 耀斑衝擊', damage: 68, range: '橫向耀斑 7.2m + 靜音/易碎', radius: 7.2, cone: false, duration: 2.5, tags: ['電擊', '靜音破盾'], cooldown: 2.8, dropRate: 0.35},
  {id: 'cut_reel', label: '剪片室回刃', damage: 58, range: '雙弧斬擊 6m + 回血/護盾', radius: 6.0, cone: false, duration: 1.5, tags: ['切割', '護盾充能'], cooldown: 2.4, dropRate: 0.4},
  {id: 'atmos_bass', label: '杜比低音砲震波', damage: 72, range: '重低音 7.8m + 擊退/清彈', radius: 7.8, cone: false, duration: 2.2, tags: ['爆炸', '定身清彈'], cooldown: 2.8, dropRate: 0.35},
  {id: 'color_grade', label: '調色台時間凝結', damage: 48, range: '全場定格 6.8m + 1.8s 慢動作', radius: 6.8, cone: false, duration: 3.5, tags: ['電擊', '慢動作易碎'], cooldown: 3.0, dropRate: 0.35},
];

/** §5.3 材質反應矩陣 */
export const MATERIAL_MATRIX: Record<string, Record<string, number>> = {
  貫穿: {血肉: 1.0, 金屬: 1.5, 玻璃: 2.0, 木頭: 1.0, 布料: 1.0, 能量護盾: 1.5},
  鈍擊: {血肉: 1.5, 金屬: 0.8, 玻璃: 2.5, 木頭: 1.2, 布料: 0.5, 能量護盾: 0.3},
  切割: {血肉: 1.2, 金屬: 1.0, 玻璃: 1.5, 木頭: 1.5, 布料: 2.0, 能量護盾: 1.0},
  電擊: {血肉: 1.0, 金屬: 2.0, 玻璃: 0.5, 木頭: 0.8, 布料: 0.5, 能量護盾: 2.5},
  爆炸: {血肉: 1.5, 金屬: 2.0, 玻璃: 2.0, 木頭: 1.5, 布料: 1.0, 能量護盾: 1.5},
  定身: {血肉: 1.0, 金屬: 0.5, 玻璃: 1.0, 木頭: 1.0, 布料: 1.5, 能量護盾: 0.5},
  易碎: {血肉: 1.0, 金屬: 0.3, 玻璃: 3.0, 木頭: 1.0, 布料: 0.5, 能量護盾: 0.5},
};

/** §6.3 票房熱度等級 */
export const HEAT_TIERS = [
  {id: 'C', min: 0, max: 999, reward: 1.0, reel: 1.0},
  {id: 'B', min: 1000, max: 2999, reward: 1.2, reel: 1.2},
  {id: 'A', min: 3000, max: 5999, reward: 1.5, reel: 1.5},
  {id: 'S', min: 6000, max: 9999, reward: 2.0, reel: 2.0},
  {id: 'S++', min: 10000, max: Infinity, reward: 3.0, reel: 3.0},
] as const;

/** §6.3.1 熱度增減事件 */
export const HEAT_EVENTS = {
  KILL_NORMAL: 50,
  KILL_ELITE: 150,
  KILL_BOSS: 1000,
  CRIT: 30,
  PERFECT_DODGE: 80,
  JUMP_CUT_BULLET: 100,
  ORB_HIT: 60,
  HIT_LANDED: 10,
  CHAIN_REACTION: 200,
  PROP_TRIGGER: 120,
  BOSS_BREAK: 250,
  ULTIMATE_CAST: 300,
  ORDER_COMPLETE: 450,
  NEW_COMBO: 150,
  REPEAT_COMBO: -50,
  TAKE_DAMAGE: -100,
  PLUGIN_REPEAT: -80,
} as const;

/** §3.1.5 抽格慢動作 */
export const SLOWMO = {
  DURATION: 2.0,
  TIME_SCALE: 0.35,
  REEL_PER_SEC: 5,
} as const;

/** §9.7.2 龍哥 Boss 階段分界 */
export const BOSS_PHASES = [
  {phase: 1, above: 0.667},
  {phase: 2, above: 0.333},
  {phase: 3, above: 0},
] as const;

/** Boss 龍哥 NG 破防常數 */
export const BOSS_COMBAT = {
  STAGGER_MAX: 100,
  STAGGER_DURATION: 3.5,
  STAGGER_DAMAGE_MULT: 1.8,
  BLADE_SPEED: 9.2,
  RANGED_RANGE: 9.5,
} as const;

/** 插件稀有度權重 */
export const PLUGIN_RARITY = {
  free: {weight: 60, color: '#e6ebf2', label: '免費版'},
  pro: {weight: 30, color: '#7dd3fc', label: '專業版'},
  legend: {weight: 10, color: '#f5d0fe', label: '破解傳說'},
} as const;

/** §4.7 難度縮放 */
export const DIFFICULTY = {
  assistant: {hp: 0.8, damage: 0.6, attackSpeed: 0.9, moveSpeed: 0.9, reelDrop: 1.2},
  editor: {hp: 1.0, damage: 1.0, attackSpeed: 1.0, moveSpeed: 1.0, reelDrop: 1.0},
  golden: {hp: 1.3, damage: 1.5, attackSpeed: 1.15, moveSpeed: 1.1, reelDrop: 0.9},
  director: {hp: 1.6, damage: 2.0, attackSpeed: 1.3, moveSpeed: 1.2, reelDrop: 0.8},
} as const;

export type DifficultyId = keyof typeof DIFFICULTY;

export const DIFFICULTY_META: Record<DifficultyId, {label: string; tag: string; desc: string; boxMult: number}> = {
  assistant: {label: '實習剪輯', tag: '輕鬆', desc: '敵血 0.8x · 傷害 0.6x · 適合熟悉剪輯節奏', boxMult: 0.85},
  editor: {label: '正式剪輯師', tag: '標準', desc: '原汁原味片場數值 · 推薦首次開鏡體驗', boxMult: 1.0},
  golden: {label: '金像獎', tag: '進階', desc: '敵血 1.3x · 傷害 1.5x · 票房獎勵 1.35x', boxMult: 1.35},
  director: {label: '瘋狂導演', tag: '極限', desc: '敵血 1.6x · 傷害 2.0x · 票房獎勵 1.8x', boxMult: 1.8},
};

/** v0.3.0 三大剪刀剪輯架式 */
export interface StanceDef {
  id: ScissorsStance;
  label: string;
  tag: string;
  color: string;
  bladeHex: number;
  desc: string;
}

export const STANCE_DEFS: Record<ScissorsStance, StanceDef> = {
  montage: {
    id: 'montage',
    label: '蒙太奇快剪',
    tag: '極速暴擊',
    color: '#34d399',
    bladeHex: 0x34d399,
    desc: '移速 +15%、跳剪冷卻 -25%、暴擊率 +10%，高速穿梭刪彈。',
  },
  longTake: {
    id: 'longTake',
    label: '長鏡頭連斬',
    tag: '連擊續航',
    color: '#7dd3fc',
    bladeHex: 0x38bdf8,
    desc: '連擊窗口 +1.2s、普攻傷害 +15%、命中額外 +2 Reel，穩定拉滿 S++。',
  },
  pyroCut: {
    id: 'pyroCut',
    label: '爆破特效剪',
    tag: '跨場轟炸',
    color: '#fb923c',
    bladeHex: 0xf97316,
    desc: '畫中畫／音效球／片場道具傷害 +30%，開局即持有 1 顆雷鳴球。',
  },
  atmosSync: {
    id: 'atmosSync',
    label: '杜比聲場共鳴',
    tag: '全景控場',
    color: '#a855f7',
    bladeHex: 0xa855f7,
    desc: '音效球槽 +1、技能半徑 +20%、施放音效球回 +12 Reel 與 +10% 終極，開局贈低音砲球。',
  },
};

/** v0.3.0 四大片場拍攝契約詞綴 */
export interface MutatorDef {
  id: MutatorId;
  label: string;
  boxBonus: number;
  desc: string;
}

export const MUTATOR_DEFS: Record<MutatorId, MutatorDef> = {
  oneTake: {
    id: 'oneTake',
    label: '一鏡到底',
    boxBonus: 0.3,
    desc: '全敵人血量 +35%，考驗持久節奏控制。',
  },
  bulletHell: {
    id: 'bulletHell',
    label: '子彈時間地獄',
    boxBonus: 0.25,
    desc: '敵方彈道速度與遠程射速 +35%，跳剪刪彈收益極高。',
  },
  tightReel: {
    id: 'tightReel',
    label: '緊縮底片預算',
    boxBonus: 0.2,
    desc: '開局 Reel 減半（60），但普攻回復 Reel 翻倍。',
  },
  glassStar: {
    id: 'glassStar',
    label: '脆皮大明星',
    boxBonus: 0.35,
    desc: '玩家上限 HP -25%，但全來源攻擊傷害 +25%。',
  },
};

/** v0.4.0 六款金像獎膠片遺物目錄 */
export interface RelicDef {
  id: RelicId;
  label: string;
  color: string;
  desc: string;
}

export const RELIC_CATALOG: Record<RelicId, RelicDef> = {
  golden_clapper: {
    id: 'golden_clapper',
    label: '黃金場記板',
    color: '#fbbf24',
    desc: '獲得時與每次推進節點額外贈送 +250 票房熱度。',
  },
  silver_reel: {
    id: 'silver_reel',
    label: '純銀片盤',
    color: '#e2e8f0',
    desc: '最大 Reel 底片上限永久 +30（120 → 150）並立即補 30 Reel。',
  },
  stunt_vest: {
    id: 'stunt_vest',
    label: '特技防彈衣',
    color: '#38bdf8',
    desc: '獲得時與每個節點開鏡自動補給 25 點特技護盾。',
  },
  anamorphic_lens: {
    id: 'anamorphic_lens',
    label: '變形寬銀幕鏡頭',
    color: '#f5d0fe',
    desc: '暴擊傷害倍率額外 +0.4x，暴擊率 +6%。',
  },
  vintage_mic: {
    id: 'vintage_mic',
    label: '復古真空管麥克風',
    color: '#34d399',
    desc: '所有音效球、片場道具與畫中畫傷害 +25%。',
  },
  director_chair: {
    id: 'director_chair',
    label: '導演摺疊椅',
    color: '#fb923c',
    desc: '脫離受擊 6 秒後每秒緩慢回復 1 HP，極限續航。',
  },
  imax_prism: {
    id: 'imax_prism',
    label: 'IMAX 稜鏡濾片',
    color: '#22d3ee',
    desc: '所有音效球與終極一刀傷害 +25%，命中敵人額外附加 1.5 秒易碎標記。',
  },
  wire_harness: {
    id: 'wire_harness',
    label: '威亞鋼絲背帶',
    color: '#fb7185',
    desc: '每次觸發完美閃避或跳剪刪彈時，回復 +10 特技護盾與 +8% 終極充能。',
  },
  dolby_badge: {
    id: 'dolby_badge',
    label: '杜比認證銘牌',
    color: '#a855f7',
    desc: '音效球槽位永久 +1，每次觸發片場互動道具額外回復 +12 HP 與 +12 護盾。',
  },
  color_wheel: {
    id: 'color_wheel',
    label: '調色盤旋鈕',
    color: '#38bdf8',
    desc: '啟動慢動作或施放終極一刀時，立即回復 +25 Reel 並使全場敵人易碎 3 秒。',
  },
};

/** v0.5.0 片場即時導演指令目錄 */
export interface DirectorOrderDef {
  kind: DirectorOrderKind;
  label: string;
  target: number;
  rewardDesc: string;
}

export const DIRECTOR_ORDERS: DirectorOrderDef[] = [
  {kind: 'combo_12', label: '一鏡到底：連擊達 12 層', target: 12, rewardDesc: '+450 熱度 / +22% 終極 / +15 護盾'},
  {kind: 'cut_bullets_2', label: '剪除特寫：跳剪刪彈 2 顆', target: 2, rewardDesc: '+450 熱度 / +22% 終極 / +15 護盾'},
  {kind: 'use_prop_1', label: '爆破開麥拉：觸發 1 次片場機關', target: 1, rewardDesc: '+450 熱度 / +22% 終極 / +15 護盾'},
  {kind: 'cast_orbs_2', label: '混音師上線：施放 2 顆音效球', target: 2, rewardDesc: '+450 熱度 / +22% 終極 / +15 護盾'},
  {kind: 'kills_3', label: '速戰速決：擊敗 3 名對手', target: 3, rewardDesc: '+450 熱度 / +22% 終極 / +15 護盾'},
  {kind: 'perfect_dodge_2', label: '極限走位：觸發 2 次完美閃避／跳剪', target: 2, rewardDesc: '+450 熱度 / +22% 終極 / +15 護盾'},
];

/** v0.4.0 片場補給站商品目錄（擴充至 6 款） */
export interface ShopItemDef {
  id: ShopItemId;
  label: string;
  cost: number;
  desc: string;
}

export const SHOP_ITEMS: ShopItemDef[] = [
  {id: 'lunchbox', label: '港式燒味盒飯', cost: 180, desc: '立即回復 35 HP 與 30 Reel。'},
  {id: 'rareOrb', label: '母帶稀有音效球', cost: 220, desc: '隨機獲得雷鳴、倒帶、雷射、黑膠或核爆球。'},
  {id: 'sharpen', label: '精密磨刃保養', cost: 260, desc: '本局永久基礎攻擊力 +10%（可疊加）。'},
  {id: 'rerollPack', label: '剪輯室重骰券', cost: 120, desc: '本輪插件三選一額外增加 2 次重骰機會。'},
  {id: 'ultBattery', label: '終極電容電池', cost: 200, desc: '立即為「導演終極一刀」充能 +60%。'},
  {id: 'relicBox', label: '金像獎神秘遺物箱', cost: 340, desc: '隨機獲得 1 件未持有的金像獎膠片遺物。'},
  {id: 'atmosTuning', label: '全景聲母帶調校', cost: 240, desc: '立即獲得 +30 特技護盾與 1 顆杜比低音砲或調色台音效球。'},
];

/** v0.4.0 十大剪輯流派協同定義 */
export interface SynergyDef {
  id: SynergyId;
  name: string;
  color: string;
  tier2Desc: string;
  tier3Desc: string;
}

export const SYNERGY_DEFS: Record<SynergyId, SynergyDef> = {
  quickCut: {
    id: 'quickCut',
    name: '快剪流',
    color: '#34d399',
    tier2Desc: '2件：移速 +10%、命中額外回 2 Reel',
    tier3Desc: '3件：攻擊 +18%、暴擊率 +8%',
  },
  cloneArmy: {
    id: 'cloneArmy',
    name: '分身軍團',
    color: '#2dd4bf',
    tier2Desc: '2件：分身傷害 +35%、存活 +1.0s',
    tier3Desc: '3件：分身傷害 +70%、存活 +2.0s',
  },
  crossSet: {
    id: 'crossSet',
    name: '跨場爆破',
    color: '#fb923c',
    tier2Desc: '2件：畫中畫與爆炸傷害 +25%',
    tier3Desc: '3件：畫中畫傷害 +50%、攻擊 +12%',
  },
  soundDesync: {
    id: 'soundDesync',
    name: '聲畫錯位',
    color: '#7dd3fc',
    tier2Desc: '2件：定身 +0.8s、音效球槽 +1',
    tier3Desc: '3件：定身 +1.5s、命中回 Reel +3',
  },
  stuntMaster: {
    id: 'stuntMaster',
    name: '硬派武指',
    color: '#f87171',
    tier2Desc: '2件：上限 HP +20、減傷 +10%',
    tier3Desc: '3件：上限 HP +45、減傷 +18%',
  },
  boxOffice: {
    id: 'boxOffice',
    name: '票房收割',
    color: '#f5d0fe',
    tier2Desc: '2件：暴擊率 +8%、暴擊倍率至少 1.85x',
    tier3Desc: '3件：暴擊率 +15%、攻擊 +20%、暴擊倍率至少 2.1x',
  },
  stunt: {
    id: 'stunt',
    name: '特技爆破',
    color: '#facc15',
    tier2Desc: '2件：片場道具與畫中畫傷害 +35%',
    tier3Desc: '3件：道具與畫中畫傷害 +70%、減傷 +10%',
  },
  noir: {
    id: 'noir',
    name: '極限膠片',
    color: '#c084fc',
    tier2Desc: '2件：低血量(<40%)攻擊 +25%、跳剪冷卻 -15%',
    tier3Desc: '3件：低血量攻擊 +50%、擊殺回血 +4 HP',
  },
  golden: {
    id: 'golden',
    name: '金像獎流',
    color: '#fbbf24',
    tier2Desc: '2件：終極一刀充能速率 +25%、熱度獲取 +15%',
    tier3Desc: '3件：終極充能 +50%，施放終極一刀重置全部剪輯技冷卻並補 40 Reel',
  },
  cinema: {
    id: 'cinema',
    name: '寬銀幕流',
    color: '#38bdf8',
    tier2Desc: '2件：普攻距離 +0.4m、所有技能與音效球半徑 +20%',
    tier3Desc: '3件：攻擊 +15%、技能半徑 +35%、暴擊率 +6%',
  },
  imax: {
    id: 'imax',
    name: 'IMAX 巨幕流',
    color: '#22d3ee',
    tier2Desc: '2件：暴擊率 +12%、終極一刀充能 +25%',
    tier3Desc: '3件：過關 +25 護盾、終極一刀傷害 +45% ＆ 半徑 +2m',
  },
  wire: {
    id: 'wire',
    name: '威亞空戰流',
    color: '#fb7185',
    tier2Desc: '2件：移速 +12%、跳剪冷卻 -22%',
    tier3Desc: '3件：完美閃避／跳剪刪彈 +15 護盾、攻擊 +20%',
  },
  atmos: {
    id: 'atmos',
    name: '杜比全景流',
    color: '#a855f7',
    tier2Desc: '2件：音效球與道具傷害 +30%、範圍半徑 +15%',
    tier3Desc: '3件：施放音效球額外 +15 Reel ＆ +12 護盾、終極充能 +25%',
  },
  colorist: {
    id: 'colorist',
    name: '大師調色流',
    color: '#06b6d4',
    tier2Desc: '2件：定身延長 +0.8s、慢動作持續 +1.0s',
    tier3Desc: '3件：攻擊 +24%、暴擊率 +15%、定身延長 +1.5s',
  },
};

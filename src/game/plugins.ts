import {HEAT_EVENTS, PLAYER, PLUGIN_RARITY} from './constants';
import type {GameState, SynergyId} from './types';

/**
 * 肉鴿插件（濾鏡）構築框架（§7，v0.2.0 擴充至 38 款插件 + 六大流派協同）。
 * 分層紀律：本檔只做 game 純邏輯，不 import three／react。
 */
export type Rarity = keyof typeof PLUGIN_RARITY;

export interface PluginDef {
  id: string;
  name: string;
  rarity: Rarity;
  /** 稀有度內權重（§7.8.2 第一幕掉落權重） */
  weight: number;
  desc: string;
  /** v0.2.0 所屬剪輯流派標籤 */
  synergy?: SynergyId;
  attackBonus?: number; // 攻擊力乘算加成
  critChance?: number; // 暴擊機率 0..1
  critMultiplier?: number; // 暴擊倍率
  reelRegen?: number; // 每次命中額外回復 Reel
  moveSpeedBonus?: number; // 移速加成
  maxHpBonus?: number; // 上限 HP 加成
  damageTaken?: number; // 受傷減免 0..1
  cloneDamageScale?: number; // 分身傷害加成
  cloneLifeBonus?: number; // 分身存活秒數加成
  freezeBonus?: number; // 定身延長秒數
  orbSlotBonus?: number; // 持有音效球槽位加成
  /** v0.2.0 新增進階修正欄位 */
  pipDamageBonus?: number; // 畫中畫傷害加成
  lifestealOnKill?: number; // 擊殺回復 HP
  jumpCutCdCut?: number; // 跳剪冷卻縮減比例 0..0.6
  lowHpAttackBonus?: number; // 低血量 (<40%) 額外攻擊加成
  ultChargeBonus?: number; // v0.4.0 終極一刀充能速率加成
  aoeScaleBonus?: number; // v0.4.0 範圍技與音效球半徑加成
}

/** 暴擊率封頂（§4.1 暴擊上限 0.6）。 */
export const CRIT_CHANCE_CAP = 0.6;

/** 重複取得同一插件的規則參數（§7.8）。 */
export const PLUGIN_REPEAT_PENALTY_CAP = 3;
export const PLUGIN_REPEAT_REEL_COMPENSATION = 4;

/** 首次取得插件依稀有度給的熱度回饋（§6.3 熱度獎勵）。重複取得不給。 */
export const RARITY_HEAT_REWARD: Record<Rarity, number> = {
  free: 15,
  pro: 35,
  legend: 70,
};

export const PLUGIN_POOL: PluginDef[] = [
  // —— 既有 14 個（向後相容，id／名稱／稀有度／數值不可改）——
  {id: '01', name: '強制插幀', rarity: 'free', weight: 5, synergy: 'quickCut', desc: '攻擊力 +10%，暴擊率 +5%。', attackBonus: 0.1, critChance: 0.05},
  {id: '02', name: '倒帶重擊', rarity: 'free', weight: 4, synergy: 'boxOffice', desc: '攻擊力 +8%，暴擊倍率 +10%。', attackBonus: 0.08, critMultiplier: 1.1},
  {id: '07', name: '覆蓋寫入', rarity: 'free', weight: 4, synergy: 'cloneArmy', desc: '影分身傷害 +40%。', cloneDamageScale: 0.4},
  {id: '08', name: '反向播放', rarity: 'free', weight: 3, synergy: 'cloneArmy', desc: '影分身存活 +1 秒。', cloneLifeBonus: 1.0},
  {id: '13', name: '罐頭笑聲', rarity: 'free', weight: 3, synergy: 'soundDesync', desc: '定身效果延長 0.6 秒。', freezeBonus: 0.6},
  {id: '14', name: '降噪耳機', rarity: 'free', weight: 3, synergy: 'stuntMaster', desc: '受到傷害減免 15%。', damageTaken: 0.15},
  {id: '19', name: '縮圖預覽', rarity: 'free', weight: 2, synergy: 'soundDesync', desc: '命中額外回復 2 Reel，音效球槽 +1。', reelRegen: 2, orbSlotBonus: 1},
  {id: '25', name: '馬賽克打碼', rarity: 'free', weight: 2, synergy: 'stuntMaster', desc: '受到傷害減免 10%。', damageTaken: 0.1},
  {id: '09', name: '藍幕摳像', rarity: 'pro', weight: 3, synergy: 'cloneArmy', desc: '影分身存活 +1.5 秒，攻擊力 +5%。', cloneLifeBonus: 1.5, attackBonus: 0.05},
  {id: '10', name: '鬼影疊加', rarity: 'pro', weight: 3, synergy: 'boxOffice', desc: '暴擊率 +10%，暴擊倍率 1.8x。', critChance: 0.1, critMultiplier: 1.8},
  {id: '21', name: '4K 超清畫質', rarity: 'pro', weight: 2, synergy: 'quickCut', desc: '攻擊力 +15%，命中額外回復 1 Reel。', attackBonus: 0.15, reelRegen: 1},
  {id: '11', name: '無限套娃', rarity: 'legend', weight: 1, synergy: 'cloneArmy', desc: '分身傷害 +60%、存活 +1 秒，上限 HP +20。', cloneDamageScale: 0.6, cloneLifeBonus: 1.0, maxHpBonus: 20},
  {id: '12', name: '自動存檔備份', rarity: 'legend', weight: 1, synergy: 'stuntMaster', desc: '上限 HP +25，受傷減免 10%。', maxHpBonus: 25, damageTaken: 0.1},
  {id: '30', name: '硬核字幕機', rarity: 'legend', weight: 1, synergy: 'boxOffice', desc: '攻擊力 +20%，暴擊率 +8%。', attackBonus: 0.2, critChance: 0.08},

  // —— v0.1.x 既有擴充 12 個 ——
  {id: '31', name: '快轉拉桿', rarity: 'free', weight: 3, synergy: 'quickCut', desc: '移動速度 +10%。', moveSpeedBonus: 0.1},
  {id: '32', name: '留白呼吸', rarity: 'free', weight: 3, synergy: 'stuntMaster', desc: '上限 HP +12。', maxHpBonus: 12},
  {id: '33', name: '素材回帶', rarity: 'free', weight: 3, synergy: 'quickCut', desc: '命中額外回復 1 Reel。', reelRegen: 1},
  {id: '34', name: '草稿定幀', rarity: 'free', weight: 2, synergy: 'soundDesync', desc: '定身效果延長 0.4 秒。', freezeBonus: 0.4},
  {id: '35', name: '雙軌預覽', rarity: 'free', weight: 2, synergy: 'soundDesync', desc: '音效球槽 +1。', orbSlotBonus: 1},
  {id: '36', name: '快門殘影', rarity: 'free', weight: 2, synergy: 'cloneArmy', desc: '影分身傷害 +25%。', cloneDamageScale: 0.25},
  {id: '37', name: '柔光濾鏡', rarity: 'free', weight: 2, synergy: 'stuntMaster', desc: '受到傷害減免 8%。', damageTaken: 0.08},
  {id: '38', name: '倍速播放', rarity: 'pro', weight: 2, synergy: 'quickCut', desc: '移動速度 +8%，攻擊力 +6%。', moveSpeedBonus: 0.08, attackBonus: 0.06},
  {id: '39', name: '雙重曝光', rarity: 'pro', weight: 2, synergy: 'cloneArmy', desc: '暴擊率 +6%，影分身存活 +0.8 秒。', critChance: 0.06, cloneLifeBonus: 0.8},
  {id: '40', name: '分鏡腳本', rarity: 'pro', weight: 2, synergy: 'stuntMaster', desc: '上限 HP +15，受到傷害減免 8%。', maxHpBonus: 15, damageTaken: 0.08},
  {id: '41', name: '母帶燒錄', rarity: 'legend', weight: 1, synergy: 'boxOffice', desc: '攻擊力 +15%，暴擊率 +5%，暴擊倍率 1.6x。', attackBonus: 0.15, critChance: 0.05, critMultiplier: 1.6},
  {id: '42', name: '全片一次過', rarity: 'legend', weight: 1, synergy: 'cloneArmy', desc: '分身傷害 +50%，存活 +1.2 秒，移速 +5%。', cloneDamageScale: 0.5, cloneLifeBonus: 1.2, moveSpeedBonus: 0.05},

  // —— v0.2.0 新增 12 款進階插件（跨場爆破／吸血／跳剪減冷卻／絕境狂暴） ——
  {id: '43', name: '爆破轉場', rarity: 'free', weight: 3, synergy: 'crossSet', desc: '畫中畫素材傷害 +30%。', pipDamageBonus: 0.3},
  {id: '44', name: '場記補給', rarity: 'free', weight: 3, synergy: 'stuntMaster', desc: '每擊殺 1 名敵人回復 3 點 HP。', lifestealOnKill: 3},
  {id: '45', name: '無縫跳接', rarity: 'free', weight: 3, synergy: 'quickCut', desc: '跳剪冷卻縮短 25%，移速 +5%。', jumpCutCdCut: 0.25, moveSpeedBonus: 0.05},
  {id: '46', name: '港片特技魂', rarity: 'free', weight: 2, synergy: 'crossSet', desc: '畫中畫傷害 +20%，上限 HP +10。', pipDamageBonus: 0.2, maxHpBonus: 10},
  {id: '47', name: '音軌超頻', rarity: 'pro', weight: 2, synergy: 'soundDesync', desc: '定身 +0.8 秒，命中額外回 2 Reel。', freezeBonus: 0.8, reelRegen: 2},
  {id: '48', name: '血戰到底', rarity: 'pro', weight: 2, synergy: 'stuntMaster', desc: 'HP 低於 40% 時攻擊力額外 +35%，擊殺回 4 HP。', lowHpAttackBonus: 0.35, lifestealOnKill: 4},
  {id: '49', name: '麥可貝濾鏡', rarity: 'pro', weight: 2, synergy: 'crossSet', desc: '畫中畫傷害 +45%，暴擊率 +6%。', pipDamageBonus: 0.45, critChance: 0.06},
  {id: '50', name: '黃金剪刀手', rarity: 'pro', weight: 2, synergy: 'boxOffice', desc: '攻擊力 +12%，暴擊倍率 1.85x。', attackBonus: 0.12, critMultiplier: 1.85},
  {id: '51', name: '幀率解放', rarity: 'pro', weight: 2, synergy: 'quickCut', desc: '跳剪冷卻縮短 35%，攻擊力 +8%。', jumpCutCdCut: 0.35, attackBonus: 0.08},
  {id: '52', name: '九龍巴士總站', rarity: 'legend', weight: 1, synergy: 'crossSet', desc: '畫中畫傷害 +75%，攻擊力 +12%，上限 HP +15。', pipDamageBonus: 0.75, attackBonus: 0.12, maxHpBonus: 15},
  {id: '53', name: '杜比全景聲', rarity: 'legend', weight: 1, synergy: 'soundDesync', desc: '音效球槽 +1，定身 +1.2 秒，命中回 3 Reel。', orbSlotBonus: 1, freezeBonus: 1.2, reelRegen: 3},
  {id: '54', name: '金像獎最佳剪輯', rarity: 'legend', weight: 1, synergy: 'boxOffice', desc: '攻擊力 +22%，暴擊率 +10%，擊殺回 5 HP。', attackBonus: 0.22, critChance: 0.1, lifestealOnKill: 5},
  // v0.3.0 新增 12 款濾鏡插件（補齊特技爆破 stunt 與極限膠片 noir 兩大新流派）
  {id: '55', name: '煙火引信', rarity: 'free', weight: 4, synergy: 'stunt', desc: '畫中畫與道具傷害 +22%，攻擊 +5%。', pipDamageBonus: 0.22, attackBonus: 0.05},
  {id: '56', name: '威亞減震', rarity: 'free', weight: 4, synergy: 'stunt', desc: '受傷減免 9%，上限 HP +14。', damageTaken: 0.09, maxHpBonus: 14},
  {id: '57', name: '高壓電纜', rarity: 'pro', weight: 3, synergy: 'stunt', desc: '畫中畫與道具傷害 +32%，暴擊率 +6%。', pipDamageBonus: 0.32, critChance: 0.06},
  {id: '58', name: '特技替身組', rarity: 'pro', weight: 2, synergy: 'stunt', desc: '分身傷害 +25%，畫中畫傷害 +25%。', cloneDamageScale: 0.25, pipDamageBonus: 0.25},
  {id: '59', name: '爆破總監密令', rarity: 'legend', weight: 1, synergy: 'stunt', desc: '畫中畫傷害 +55%，攻擊 +18%，受傷減免 12%。', pipDamageBonus: 0.55, attackBonus: 0.18, damageTaken: 0.12},
  {id: '60', name: '黑白默片濾鏡', rarity: 'free', weight: 4, synergy: 'noir', desc: '低血量(<40%)攻擊 +22%，移速 +8%。', lowHpAttackBonus: 0.22, moveSpeedBonus: 0.08},
  {id: '61', name: '暗房顯影液', rarity: 'free', weight: 4, synergy: 'noir', desc: '擊殺回復 3 HP，命中額外回 2 Reel。', lifestealOnKill: 3, reelRegen: 2},
  {id: '62', name: '午夜場膠片', rarity: 'pro', weight: 3, synergy: 'noir', desc: '跳剪冷卻 -18%，低血量攻擊 +30%。', jumpCutCdCut: 0.18, lowHpAttackBonus: 0.3},
  {id: '63', name: '底片刮痕美學', rarity: 'pro', weight: 2, synergy: 'noir', desc: '暴擊率 +10%，暴擊倍率 1.95x，擊殺回復 3 HP。', critChance: 0.1, critMultiplier: 1.95, lifestealOnKill: 3},
  {id: '64', name: '孤膽導演手記', rarity: 'legend', weight: 1, synergy: 'noir', desc: '低血量攻擊 +55%，擊殺回復 6 HP，跳剪冷卻 -20%。', lowHpAttackBonus: 0.55, lifestealOnKill: 6, jumpCutCdCut: 0.2},
  {id: '65', name: '立體聲混音台', rarity: 'pro', weight: 3, synergy: 'soundDesync', desc: '音效球槽位 +1，定身延長 +0.9s，命中回 2 Reel。', orbSlotBonus: 1, freezeBonus: 0.9, reelRegen: 2},
  {id: '66', name: '一鏡到底大師鏡', rarity: 'legend', weight: 1, synergy: 'quickCut', desc: '攻擊 +22%，移速 +15%，暴擊率 +12%。', attackBonus: 0.22, moveSpeedBonus: 0.15, critChance: 0.12},
  // v0.4.0 新增 12 款插件（金像獎流 golden / 寬銀幕流 cinema / 護盾與終極聯動）
  {id: '67', name: '金像獎提名', rarity: 'free', weight: 10, synergy: 'golden', ultChargeBonus: 0.18, attackBonus: 0.06, desc: '終極一刀充能 +18%、攻擊 +6%'},
  {id: '68', name: '紅毯閃光燈', rarity: 'free', weight: 10, synergy: 'golden', critChance: 0.06, ultChargeBonus: 0.14, desc: '暴擊率 +6%、終極一刀充能 +14%'},
  {id: '69', name: '最佳剪輯獎盃', rarity: 'pro', weight: 8, synergy: 'golden', attackBonus: 0.14, ultChargeBonus: 0.25, desc: '攻擊 +14%、終極一刀充能 +25%'},
  {id: '70', name: '影帝謝票', rarity: 'pro', weight: 8, synergy: 'golden', maxHpBonus: 18, lifestealOnKill: 2, ultChargeBonus: 0.15, desc: '上限 HP +18、擊殺回血 +2、終極充能 +15%'},
  {id: '71', name: '終身成就金膠捲', rarity: 'legend', weight: 4, synergy: 'golden', attackBonus: 0.22, critChance: 0.1, ultChargeBonus: 0.35, desc: '攻擊 +22%、暴擊率 +10%、終極充能 +35%'},
  {id: '72', name: '2.39:1 變形寬銀幕', rarity: 'free', weight: 10, synergy: 'cinema', aoeScaleBonus: 0.14, attackBonus: 0.05, desc: '所有範圍技與音效球半徑 +14%、攻擊 +5%'},
  {id: '73', name: '杜比全景聲母帶', rarity: 'free', weight: 10, synergy: 'cinema', aoeScaleBonus: 0.12, reelRegen: 2, desc: '範圍半徑 +12%、命中額外回 2 Reel'},
  {id: '74', name: '70mm IMAX 底片', rarity: 'pro', weight: 8, synergy: 'cinema', aoeScaleBonus: 0.2, attackBonus: 0.14, desc: '範圍半徑 +20%、攻擊 +14%'},
  {id: '75', name: '超廣角搖臂鏡頭', rarity: 'pro', weight: 8, synergy: 'cinema', aoeScaleBonus: 0.18, moveSpeedBonus: 0.1, pipDamageBonus: 0.2, desc: '範圍 +18%、移速 +10%、道具與畫中畫 +20%'},
  {id: '76', name: '巨幕環繞雷射廳', rarity: 'legend', weight: 4, synergy: 'cinema', aoeScaleBonus: 0.3, attackBonus: 0.2, critMultiplier: 2.0, desc: '範圍 +30%、攻擊 +20%、暴擊倍率 2.0x'},
  {id: '77', name: '特技替身護具', rarity: 'free', weight: 9, synergy: 'stuntMaster', damageTaken: 0.1, maxHpBonus: 15, desc: '減傷 +10%、上限 HP +15'},
  {id: '78', name: '黑膠母帶反相器', rarity: 'pro', weight: 7, synergy: 'soundDesync', pipDamageBonus: 0.25, freezeBonus: 0.6, desc: '音效球與畫中畫傷害 +25%、定身 +0.6s'},
  // v0.5.0 新增 12 款插件（IMAX 巨幕流 imax / 威亞空戰流 wire，總計 74 款）
  {id: '79', name: '70mm 雙片盤同步', rarity: 'free', weight: 10, synergy: 'imax', ultChargeBonus: 0.16, aoeScaleBonus: 0.12, desc: '終極充能 +16%、技能範圍 +12%'},
  {id: '80', name: '巨幕雙鏡頭對焦', rarity: 'free', weight: 10, synergy: 'imax', critChance: 0.07, attackBonus: 0.06, desc: '暴擊率 +7%、攻擊 +6%'},
  {id: '81', name: '雷射放映校色', rarity: 'pro', weight: 8, synergy: 'imax', attackBonus: 0.14, critMultiplier: 1.9, ultChargeBonus: 0.2, desc: '攻擊 +14%、暴擊倍率 1.9x、終極充能 +20%'},
  {id: '82', name: 'IMAX 環繞低音砲', rarity: 'pro', weight: 8, synergy: 'imax', aoeScaleBonus: 0.22, pipDamageBonus: 0.24, desc: '範圍半徑 +22%、音效球與道具傷害 +24%'},
  {id: '83', name: 'IMAX 創世膠捲母帶', rarity: 'legend', weight: 4, synergy: 'imax', attackBonus: 0.24, ultChargeBonus: 0.35, aoeScaleBonus: 0.25, desc: '攻擊 +24%、終極充能 +35%、範圍 +25%'},
  {id: '84', name: '高空威亞滑輪', rarity: 'free', weight: 10, synergy: 'wire', moveSpeedBonus: 0.1, jumpCutCdCut: 0.15, desc: '移速 +10%、跳剪冷卻 -15%'},
  {id: '85', name: '鋼絲特技快扣', rarity: 'free', weight: 10, synergy: 'wire', critChance: 0.06, reelRegen: 2, desc: '暴擊率 +6%、命中回 2 Reel'},
  {id: '86', name: '凌空迴旋剪影', rarity: 'pro', weight: 8, synergy: 'wire', moveSpeedBonus: 0.12, attackBonus: 0.12, jumpCutCdCut: 0.2, desc: '移速 +12%、攻擊 +12%、跳剪冷卻 -20%'},
  {id: '87', name: '雙軌威亞連斬', rarity: 'pro', weight: 8, synergy: 'wire', attackBonus: 0.15, critChance: 0.08, lifestealOnKill: 2, desc: '攻擊 +15%、暴擊率 +8%、擊殺回 2 HP'},
  {id: '88', name: '港產飛天武指魂', rarity: 'legend', weight: 4, synergy: 'wire', attackBonus: 0.22, moveSpeedBonus: 0.16, jumpCutCdCut: 0.28, desc: '攻擊 +22%、移速 +16%、跳剪冷卻 -28%'},
  {id: '89', name: '寬銀幕光斑增幅', rarity: 'pro', weight: 7, synergy: 'cinema', pipDamageBonus: 0.28, ultChargeBonus: 0.16, desc: '音效球與道具傷害 +28%、終極充能 +16%'},
  {id: '90', name: '首映典禮金剪刀', rarity: 'legend', weight: 4, synergy: 'golden', attackBonus: 0.2, maxHpBonus: 20, critChance: 0.1, desc: '攻擊 +20%、上限 HP +20、暴擊率 +10%'},
  // v0.6.0 新增 12 款插件（杜比全景流 atmos / 大師調色流 colorist，總計 86 款）
  {id: '91', name: '7.1.4 環繞音場', rarity: 'free', weight: 10, synergy: 'atmos', aoeScaleBonus: 0.14, pipDamageBonus: 0.18, desc: '技能範圍 +14%、音效球與道具傷害 +18%'},
  {id: '92', name: '重低音共振器', rarity: 'free', weight: 10, synergy: 'atmos', attackBonus: 0.06, pipDamageBonus: 0.2, desc: '攻擊 +6%、音效球與道具傷害 +20%'},
  {id: '93', name: '杜比全景聲編碼', rarity: 'pro', weight: 8, synergy: 'atmos', orbSlotBonus: 1, pipDamageBonus: 0.28, aoeScaleBonus: 0.16, desc: '音效球槽 +1、音效球傷害 +28%、範圍 +16%'},
  {id: '94', name: '天空聲道陣列', rarity: 'pro', weight: 8, synergy: 'atmos', ultChargeBonus: 0.2, reelRegen: 2, aoeScaleBonus: 0.18, desc: '終極充能 +20%、命中回 2 Reel、範圍 +18%'},
  {id: '95', name: '全景聲母帶黑盒', rarity: 'legend', weight: 4, synergy: 'atmos', pipDamageBonus: 0.45, ultChargeBonus: 0.25, aoeScaleBonus: 0.24, desc: '音效球與道具 +45%、終極充能 +25%、範圍 +24%'},
  {id: '96', name: 'LUT 膠片調色檔', rarity: 'free', weight: 10, synergy: 'colorist', freezeBonus: 0.5, critChance: 0.06, desc: '定身延長 +0.5s、暴擊率 +6%'},
  {id: '97', name: '高對比暗部曲線', rarity: 'free', weight: 10, synergy: 'colorist', attackBonus: 0.08, freezeBonus: 0.4, desc: '攻擊 +8%、定身延長 +0.4s'},
  {id: '98', name: 'HDR10+ 動態色域', rarity: 'pro', weight: 8, synergy: 'colorist', attackBonus: 0.14, critMultiplier: 1.95, freezeBonus: 0.7, desc: '攻擊 +14%、暴擊倍率 1.95x、定身 +0.7s'},
  {id: '99', name: '王家衛抽幀美學', rarity: 'pro', weight: 8, synergy: 'colorist', jumpCutCdCut: 0.2, freezeBonus: 0.9, reelRegen: 2, desc: '跳剪冷卻 -20%、定身 +0.9s、命中回 2 Reel'},
  {id: '100', name: '達文西終極調色台', rarity: 'legend', weight: 4, synergy: 'colorist', attackBonus: 0.24, critChance: 0.12, freezeBonus: 1.2, desc: '攻擊 +24%、暴擊率 +12%、定身 +1.2s'},
  {id: '101', name: '雙軌母帶備援', rarity: 'pro', weight: 7, synergy: 'imax', maxHpBonus: 18, ultChargeBonus: 0.18, desc: '上限 HP +18、終極充能 +18%'},
  {id: '102', name: '極速鋼絲滑降', rarity: 'pro', weight: 7, synergy: 'wire', moveSpeedBonus: 0.12, critChance: 0.08, desc: '移速 +12%、暴擊率 +8%'},
];

export function pluginDef(id: string): PluginDef | undefined {
  return PLUGIN_POOL.find((p) => p.id === id);
}

/** 統計某插件已取得次數（重複規則用）。 */
export function countPlugin(state: GameState, id: string): number {
  return state.plugins.filter((p) => p === id).length;
}

/**
 * 重複取得處罰／補償純函式（§7.8）。
 */
export function repeatPenalty(repeat: number): {heatDelta: number; reelComp: number} {
  if (repeat <= 0) return {heatDelta: 0, reelComp: 0};
  if (repeat < PLUGIN_REPEAT_PENALTY_CAP) {
    return {heatDelta: HEAT_EVENTS.PLUGIN_REPEAT * repeat, reelComp: 0};
  }
  return {heatDelta: 0, reelComp: PLUGIN_REPEAT_REEL_COMPENSATION};
}

/** 首次取得的熱度回饋；重複取得回傳 0。 */
export function acquisitionHeatReward(def: PluginDef, repeat: number): number {
  return repeat <= 0 ? RARITY_HEAT_REWARD[def.rarity] : 0;
}

/** 依稀有度 × 插件權重抽樣一個插件 id。 */
function rollOne(rng: () => number, exclude: ReadonlySet<string>): string {
  const rarityKeys = Object.keys(PLUGIN_RARITY) as Rarity[];
  const rarityTotal = rarityKeys.reduce((sum, r) => sum + PLUGIN_RARITY[r].weight, 0);
  let roll = rng() * rarityTotal;
  let chosenRarity: Rarity = 'free';
  for (const r of rarityKeys) {
    roll -= PLUGIN_RARITY[r].weight;
    if (roll <= 0) {
      chosenRarity = r;
      break;
    }
  }
  const pool = PLUGIN_POOL.filter((p) => p.rarity === chosenRarity && !exclude.has(p.id));
  const source = pool.length > 0 ? pool : PLUGIN_POOL.filter((p) => !exclude.has(p.id));
  if (source.length === 0) return PLUGIN_POOL[0].id;
  const total = source.reduce((sum, p) => sum + p.weight, 0);
  let w = rng() * total;
  for (const p of source) {
    w -= p.weight;
    if (w <= 0) return p.id;
  }
  return source[source.length - 1].id;
}

/**
 * 滾出三選一候選（不重複、皆在池內）。
 */
export function rollPluginChoices(rng: () => number, exclude?: ReadonlySet<string>): string[] {
  const picked = new Set<string>(exclude ?? []);
  const choices: string[] = [];
  const count = Math.min(3, PLUGIN_POOL.length);
  let guard = 0;
  while (choices.length < count && guard < 100) {
    guard += 1;
    const id = rollOne(rng, picked);
    if (picked.has(id)) {
      // 若排除後不足 3 個，放寬重複限制
      const fallback = PLUGIN_POOL.find((p) => !choices.includes(p.id));
      if (!fallback) break;
      choices.push(fallback.id);
      continue;
    }
    picked.add(id);
    choices.push(id);
  }
  return choices;
}

/**
 * 計算已激活的流派協同（以不重複插件數計算，2 件啟用一階、3 件啟用二階）。
 */
export interface ActiveSynergy {
  id: SynergyId;
  count: number;
  tier: 0 | 2 | 3;
}

export function resolveSynergies(state: GameState): ActiveSynergy[] {
  const uniqueIds = new Set(state.plugins);
  const counts = new Map<SynergyId, number>();
  for (const id of uniqueIds) {
    const def = pluginDef(id);
    if (def?.synergy) {
      counts.set(def.synergy, (counts.get(def.synergy) ?? 0) + 1);
    }
  }
  const out: ActiveSynergy[] = [];
  for (const [id, count] of counts.entries()) {
    const tier: 0 | 2 | 3 = count >= 3 ? 3 : count >= 2 ? 2 : 0;
    out.push({id, count, tier});
  }
  return out.sort((a, b) => b.tier - a.tier || b.count - a.count);
}

/**
 * 取得插件：寫入清單；重複取得依 §7.8 規則扣熱度，達上限後改補 Reel。
 * 修復 v0.1.0 雙重疊加 maxHpBonus 的 Bug：state.plugins 已 push，直接使用 resolveModifiers(state).maxHpBonus。
 */
export function applyPlugin(state: GameState, id: string): boolean {
  const def = pluginDef(id);
  if (!def) return false;
  const repeat = countPlugin(state, id);
  state.plugins.push(id);

  const {heatDelta, reelComp} = repeatPenalty(repeat);
  if (heatDelta !== 0) {
    state.player.heat = Math.max(0, state.player.heat + heatDelta);
  } else if (reelComp > 0) {
    const reelCap = PLAYER.MAX_REEL + (state.relics?.includes('silver_reel') ? 30 : 0);
    state.player.reel = Math.min(reelCap, state.player.reel + reelComp);
  }
  state.player.heat = Math.max(0, state.player.heat + acquisitionHeatReward(def, repeat));

  if (def.maxHpBonus) {
    const rawCap = PLAYER.MAX_HP + resolveCombatModifiers(state).maxHpBonus;
    const cap = state.mutators?.includes('glassStar') ? Math.max(40, Math.round(rawCap * 0.75)) : rawCap;
    state.player.hp = Math.min(cap, state.player.hp + def.maxHpBonus);
  }
  return true;
}

/** 彙總後的戰鬥修正（攻擊／暴擊／分身／減傷／流派協同）。 */
export interface ResolvedModifiers {
  attackBonus: number;
  critChance: number;
  critMultiplier: number;
  reelRegen: number;
  moveSpeedBonus: number;
  maxHpBonus: number;
  damageTaken: number;
  cloneDamageScale: number;
  cloneLifeBonus: number;
  freezeBonus: number;
  orbSlotBonus: number;
  pipDamageBonus: number;
  lifestealOnKill: number;
  jumpCutCdCut: number;
  lowHpAttackBonus: number;
  ultChargeBonus: number;
  aoeScaleBonus: number;
  meleeRangeBonus: number;
}

/**
 * 依目前插件清單與流派協同彙總修正值（純函式彙總，不改狀態）。
 */
export function resolveModifiers(state: GameState): ResolvedModifiers {
  const mod: ResolvedModifiers = {
    attackBonus: 1,
    critChance: 0.1,
    critMultiplier: 1.5,
    reelRegen: 0,
    moveSpeedBonus: 0,
    maxHpBonus: 0,
    damageTaken: 0,
    cloneDamageScale: 1,
    cloneLifeBonus: 0,
    freezeBonus: 0,
    orbSlotBonus: 0,
    pipDamageBonus: 0,
    lifestealOnKill: 0,
    jumpCutCdCut: 0,
    lowHpAttackBonus: 0,
    ultChargeBonus: 0,
    aoeScaleBonus: 0,
    meleeRangeBonus: 0,
  };
  for (const id of state.plugins) {
    const def = pluginDef(id);
    if (!def) continue;
    mod.attackBonus += def.attackBonus ?? 0;
    mod.critChance += def.critChance ?? 0;
    mod.critMultiplier = Math.max(mod.critMultiplier, def.critMultiplier ?? mod.critMultiplier);
    mod.reelRegen += def.reelRegen ?? 0;
    mod.moveSpeedBonus += def.moveSpeedBonus ?? 0;
    mod.maxHpBonus += def.maxHpBonus ?? 0;
    mod.damageTaken = 1 - (1 - mod.damageTaken) * (1 - (def.damageTaken ?? 0));
    mod.cloneDamageScale += def.cloneDamageScale ?? 0;
    mod.cloneLifeBonus += def.cloneLifeBonus ?? 0;
    mod.freezeBonus += def.freezeBonus ?? 0;
    mod.orbSlotBonus += def.orbSlotBonus ?? 0;
    mod.pipDamageBonus += def.pipDamageBonus ?? 0;
    mod.lifestealOnKill += def.lifestealOnKill ?? 0;
    mod.jumpCutCdCut = Math.min(0.6, mod.jumpCutCdCut + (def.jumpCutCdCut ?? 0));
    mod.lowHpAttackBonus += def.lowHpAttackBonus ?? 0;
    mod.ultChargeBonus += def.ultChargeBonus ?? 0;
    mod.aoeScaleBonus += def.aoeScaleBonus ?? 0;
  }

  mod.critChance = Math.min(CRIT_CHANCE_CAP, mod.critChance);
  return mod;
}

/**
 * 戰鬥最終修正值：在 resolveModifiers 基礎上套用已激活的六大流派協同加成。
 */
export function resolveCombatModifiers(state: GameState): ResolvedModifiers {
  const mod = resolveModifiers(state);
  // 套用已激活流派協同（2 件以上不同插件才觸發，確保單件插件單元測試完全相容）
  for (const syn of resolveSynergies(state)) {
    if (syn.tier < 2) continue;
    switch (syn.id) {
      case 'quickCut':
        mod.moveSpeedBonus += 0.1;
        mod.reelRegen += 2;
        if (syn.tier >= 3) {
          mod.attackBonus += 0.18;
          mod.critChance += 0.08;
        }
        break;
      case 'cloneArmy':
        mod.cloneDamageScale += syn.tier >= 3 ? 0.7 : 0.35;
        mod.cloneLifeBonus += syn.tier >= 3 ? 2.0 : 1.0;
        break;
      case 'crossSet':
        mod.pipDamageBonus += syn.tier >= 3 ? 0.5 : 0.25;
        if (syn.tier >= 3) mod.attackBonus += 0.12;
        break;
      case 'soundDesync':
        mod.freezeBonus += syn.tier >= 3 ? 1.5 : 0.8;
        mod.orbSlotBonus += 1;
        if (syn.tier >= 3) mod.reelRegen += 3;
        break;
      case 'stuntMaster':
        mod.maxHpBonus += syn.tier >= 3 ? 45 : 20;
        mod.damageTaken = 1 - (1 - mod.damageTaken) * (1 - (syn.tier >= 3 ? 0.18 : 0.1));
        break;
      case 'boxOffice':
        mod.critChance += syn.tier >= 3 ? 0.15 : 0.08;
        mod.critMultiplier = Math.max(mod.critMultiplier, syn.tier >= 3 ? 2.1 : 1.85);
        if (syn.tier >= 3) mod.attackBonus += 0.2;
        break;
      case 'stunt':
        mod.pipDamageBonus += syn.tier >= 3 ? 0.7 : 0.35;
        if (syn.tier >= 3) mod.damageTaken = 1 - (1 - mod.damageTaken) * 0.9;
        break;
      case 'noir':
        mod.lowHpAttackBonus += syn.tier >= 3 ? 0.5 : 0.25;
        mod.jumpCutCdCut = Math.min(0.65, mod.jumpCutCdCut + 0.15);
        if (syn.tier >= 3) mod.lifestealOnKill += 4;
        break;
      case 'golden':
        mod.ultChargeBonus += syn.tier >= 3 ? 0.5 : 0.25;
        break;
      case 'cinema':
        mod.meleeRangeBonus += 0.4;
        mod.aoeScaleBonus += syn.tier >= 3 ? 0.35 : 0.2;
        if (syn.tier >= 3) {
          mod.attackBonus += 0.15;
          mod.critChance += 0.06;
        }
        break;
      case 'imax':
        mod.critChance += 0.12;
        mod.ultChargeBonus += 0.25;
        if (syn.tier >= 3) {
          mod.aoeScaleBonus += 0.2;
        }
        break;
      case 'wire':
        mod.moveSpeedBonus += 0.12;
        mod.jumpCutCdCut = Math.min(0.7, mod.jumpCutCdCut + 0.22);
        if (syn.tier >= 3) {
          mod.attackBonus += 0.2;
        }
        break;
      case 'atmos':
        mod.pipDamageBonus += 0.3;
        mod.aoeScaleBonus += 0.15;
        if (syn.tier >= 3) {
          mod.ultChargeBonus += 0.25;
        }
        break;
      case 'colorist':
        mod.freezeBonus += syn.tier >= 3 ? 1.5 : 0.8;
        if (syn.tier >= 3) {
          mod.attackBonus += 0.24;
          mod.critChance += 0.15;
        }
        break;
    }
  }

  // v0.3.0 套用三大剪刀架式加成
  if (state.stance === 'montage') {
    mod.moveSpeedBonus += 0.15;
    mod.jumpCutCdCut = Math.min(0.7, mod.jumpCutCdCut + 0.25);
    mod.critChance += 0.1;
  } else if (state.stance === 'longTake') {
    mod.attackBonus += 0.15;
    mod.reelRegen += 2;
  } else if (state.stance === 'pyroCut') {
    mod.pipDamageBonus += 0.3;
  } else if (state.stance === 'atmosSync') {
    mod.orbSlotBonus += 1;
    mod.aoeScaleBonus += 0.2;
  }

  // v0.3.0 片場契約（脆皮大明星 +25% 攻擊）與補給站磨刃加成
  if (state.mutators?.includes('glassStar')) {
    mod.attackBonus += 0.25;
  }
  if (state.permanentAtkBonus && state.permanentAtkBonus > 0) {
    mod.attackBonus += state.permanentAtkBonus;
  }

  // v0.4.0 六款金像獎膠片遺物被動修正
  if (state.relics?.includes('anamorphic_lens')) {
    mod.critMultiplier += 0.4;
    mod.critChance += 0.06;
  }
  if (state.relics?.includes('vintage_mic')) {
    mod.pipDamageBonus += 0.25;
  }
  if (state.relics?.includes('imax_prism')) {
    mod.pipDamageBonus += 0.25;
  }
  if (state.relics?.includes('dolby_badge')) {
    mod.orbSlotBonus += 1;
  }

  mod.critChance = Math.min(CRIT_CHANCE_CAP, mod.critChance);
  return mod;
}

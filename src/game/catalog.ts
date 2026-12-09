import type {EnemyKind, MaterialKind} from './types';

/**
 * 第一幕敵人配置目錄（§9.10 圖鑑 / §9.2–9.6 配置）。
 * hp、傷害、間隔、前搖、移速、擊退抗性、掉落皆對照 GDD 數值。
 */
export interface EnemyDef {
  kind: EnemyKind;
  label: string;
  baseHp: number;
  damage: number;
  attackInterval: number; // 秒
  windup: number; // 前搖秒
  moveSpeed: number;
  knockResist: number; // 0..1
  material: MaterialKind;
  reelDrop: number;
  orbDrop?: {orbId: string; chance: number};
}

export const ENEMY_CATALOG: Record<EnemyKind, EnemyDef> = {
  sniper: {
    kind: 'sniper', label: '天台狙擊手', baseHp: 30, damage: 20,
    attackInterval: 3.0, windup: 0.8, moveSpeed: 0, knockResist: 1.0,
    material: '布料', reelDrop: 5, orbDrop: {orbId: 'glass', chance: 0.3},
  },
  patrol: {
    kind: 'patrol', label: '後巷巡邏警員', baseHp: 40, damage: 15,
    attackInterval: 2.0, windup: 0.6, moveSpeed: 3.5, knockResist: 0.0,
    material: '布料', reelDrop: 5,
  },
  shield: {
    kind: 'shield', label: '鐵盾警員', baseHp: 60, damage: 25,
    attackInterval: 2.5, windup: 0.8, moveSpeed: 2.5, knockResist: 0.6,
    material: '金屬', reelDrop: 5, orbDrop: {orbId: 'glass', chance: 0.2},
  },
  normal: {
    kind: 'normal', label: '普通警員', baseHp: 40, damage: 15,
    attackInterval: 1.8, windup: 0.5, moveSpeed: 4.0, knockResist: 0.0,
    material: '布料', reelDrop: 5,
  },
  sheriff: {
    kind: 'sheriff', label: '霰彈槍警長', baseHp: 80, damage: 15,
    attackInterval: 4.0, windup: 1.2, moveSpeed: 3.0, knockResist: 0.2,
    material: '金屬', reelDrop: 8, orbDrop: {orbId: 'shotgun', chance: 0.5},
  },
  heavy: {
    kind: 'heavy', label: '重甲警員', baseHp: 120, damage: 40,
    attackInterval: 3.0, windup: 1.5, moveSpeed: 2.0, knockResist: 0.8,
    material: '金屬', reelDrop: 10, orbDrop: {orbId: 'glass', chance: 0.3},
  },
  rehearsal: {
    kind: 'rehearsal', label: '排練警員', baseHp: 40, damage: 10,
    attackInterval: 3.0, windup: 1.0, moveSpeed: 2.0, knockResist: 0.0,
    material: '布料', reelDrop: 5,
  },
  boss: {
    kind: 'boss', label: '武指大師・龍哥', baseHp: 1100, damage: 0,
    attackInterval: 0, windup: 0, moveSpeed: 3.5, knockResist: 0.95,
    material: '血肉', reelDrop: 30,
  },
};

/** §9.2.4 場景 1-1 環境物件清單（後巷教學關） */
export const ACT1_SCENE1_PROPS = [
  {id: 'altar', label: '紅布拜神桌', interactive: true},
  {id: 'foam_pig', label: '發泡膠乳豬', interactive: true, throwable: true},
  {id: 'marking_tape', label: '黃色標位膠帶', interactive: false},
  {id: 'rain_rig', label: '造雨灑水架', interactive: true},
  {id: 'spotlight_frame', label: '聚光燈架', interactive: true},
  {id: 'iron_gate', label: '鐵閘', interactive: false},
] as const;

/** 第一幕插件池（§7.8.2 權重，框架先登記 id 與名稱） */
export const ACT1_PLUGIN_POOL = [
  {id: '01', name: '強制插幀', rarity: 'free', weight: 5},
  {id: '02', name: '倒帶重擊', rarity: 'free', weight: 4},
  {id: '07', name: '覆蓋寫入', rarity: 'free', weight: 4},
  {id: '08', name: '反向播放', rarity: 'free', weight: 3},
  {id: '13', name: '罐頭笑聲', rarity: 'free', weight: 3},
  {id: '14', name: '降噪耳機', rarity: 'free', weight: 3},
  {id: '19', name: '縮圖預覽', rarity: 'free', weight: 2},
  {id: '25', name: '馬賽克打碼', rarity: 'free', weight: 2},
] as const;

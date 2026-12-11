import type {EnemyKind, MaterialKind, StagePropKind} from './types';

/**
 * 第一幕敵人配置目錄（v0.5.0 擴充至 14 名對手，新增 IMAX 攝影機甲與威亞特技殺手）。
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
  desc: string;
  tactic: string;
}

export const ENEMY_CATALOG: Record<EnemyKind, EnemyDef> = {
  sniper: {
    kind: 'sniper', label: '天台狙擊手', baseHp: 30, damage: 20,
    attackInterval: 3.0, windup: 0.8, moveSpeed: 0, knockResist: 1.0,
    material: '布料', reelDrop: 5, orbDrop: {orbId: 'glass', chance: 0.3},
    desc: '埋伏於制高點，前搖時會拉出紅色雷射瞄準線並發射高速穿甲彈。',
    tactic: '看到紅線或子彈逼近時按「跳剪」直接剪除子彈並反賺 Reel 與熱度。',
  },
  patrol: {
    kind: 'patrol', label: '後巷巡邏警員', baseHp: 40, damage: 15,
    attackInterval: 2.0, windup: 0.6, moveSpeed: 3.5, knockResist: 0.0,
    material: '布料', reelDrop: 5,
    desc: '手持電擊警棍逼近的基礎片場警員，布料制服對「切割」弱點 2.0x。',
    tactic: '三段普攻快速起連擊，是累積 Reel 與熱度的最佳起手目標。',
  },
  shield: {
    kind: 'shield', label: '鐵盾警員', baseHp: 60, damage: 25,
    attackInterval: 2.5, windup: 0.8, moveSpeed: 2.5, knockResist: 0.6,
    material: '金屬', reelDrop: 5, orbDrop: {orbId: 'glass', chance: 0.2},
    desc: '正面持有防暴鐵盾減免 40% 傷害，屬於金屬材質。',
    tactic: '先投「玻璃碎裂聲」掛上易碎穿透護盾，或以雷鳴球／IMAX 耀斑觸發金屬 2.0x。',
  },
  normal: {
    kind: 'normal', label: '普通警員', baseHp: 40, damage: 15,
    attackInterval: 1.8, windup: 0.5, moveSpeed: 4.0, knockResist: 0.0,
    material: '布料', reelDrop: 5,
    desc: '機動性較高的包圍型警員，常成群從大排檔湧出。',
    tactic: '利用「影分身」牽制側翼，搭配「畫中畫」或「收音吊桿」一口氣清場。',
  },
  sheriff: {
    kind: 'sheriff', label: '霰彈槍警長', baseHp: 80, damage: 15,
    attackInterval: 4.0, windup: 1.2, moveSpeed: 3.0, knockResist: 0.2,
    material: '金屬', reelDrop: 8, orbDrop: {orbId: 'shotgun', chance: 0.5},
    desc: '裝備雙管霰彈槍，前搖後噴出三發扇形散彈；擊殺高機率掉落霰彈槍音效球。',
    tactic: '扇形散彈飛來時用「跳剪」或「黑膠刮盤震波」反制可瞬間逆轉戰局！',
  },
  heavy: {
    kind: 'heavy', label: '重甲警員', baseHp: 120, damage: 40,
    attackInterval: 3.0, windup: 1.5, moveSpeed: 2.0, knockResist: 0.8,
    material: '金屬', reelDrop: 10, orbDrop: {orbId: 'thunder', chance: 0.4},
    desc: '外骨骼動力裝甲單位，單次重擊傷害高達 40，抗擊退極強。',
    tactic: '抓準 1.5 秒重擊前搖施放「衝刺完美閃避」或以「雷鳴球」電擊金屬弱點 2.0x。',
  },
  rehearsal: {
    kind: 'rehearsal', label: '排練警員', baseHp: 40, damage: 10,
    attackInterval: 3.0, windup: 1.0, moveSpeed: 2.0, knockResist: 0.0,
    material: '布料', reelDrop: 5,
    desc: '穿著動作捕捉服與威亞背帶的特技替身，節奏固定。',
    tactic: '非常適合拿來續連擊層數與刷出音效球。',
  },
  pyro: {
    kind: 'pyro', label: '煙火特技師', baseHp: 90, damage: 22,
    attackInterval: 3.4, windup: 1.0, moveSpeed: 2.4, knockResist: 0.4,
    material: '金屬', reelDrop: 10, orbDrop: {orbId: 'nuke', chance: 0.35},
    desc: '背負加壓紅銅火焰罐的特技人員，前搖後噴射緩慢但大範圍的高熱爆裂火球。',
    tactic: '火球判定半徑大但飛行較慢，用跳剪刪彈或以電擊／爆炸針對其金屬罐體弱點。',
  },
  director_drone: {
    kind: 'director_drone', label: '空拍機鏡頭', baseHp: 55, damage: 14,
    attackInterval: 2.4, windup: 0.65, moveSpeed: 4.4, knockResist: 0.1,
    material: '玻璃', reelDrop: 8, orbDrop: {orbId: 'rewind', chance: 0.45},
    desc: '瘋狂導演派出的四軸懸浮跟拍機，高機動環繞玩家並發射雙連發高速閃光脈衝。',
    tactic: '屬於玻璃材質，對貫穿／鈍擊／爆炸承受 2.0x–2.5x 重創，擊毀可掉落倒帶球！',
  },
  stunt_car: {
    kind: 'stunt_car', label: '特技飛車手', baseHp: 95, damage: 28,
    attackInterval: 2.8, windup: 0.75, moveSpeed: 5.4, knockResist: 0.65,
    material: '金屬', reelDrop: 12, orbDrop: {orbId: 'vinyl_scratch', chance: 0.45},
    desc: '駕駛改裝雙排氣特技重機的亡命替身，極高速貼近並蓄力直線衝撞。',
    tactic: '衝鋒前搖時用「衝刺」側移觸發完美閃避，或以「巴士急煞尖嘯」強制剎車定身！',
  },
  sound_engineer: {
    kind: 'sound_engineer', label: '音效干擾師', baseHp: 75, damage: 16,
    attackInterval: 2.9, windup: 0.7, moveSpeed: 2.8, knockResist: 0.25,
    material: '能量護盾', reelDrop: 12, orbDrop: {orbId: 'spotlight_beam', chance: 0.5},
    desc: '背負旋轉聲波碟與個人能量護盾罩的混音敵兵，發射會微量抽走 Reel 的干擾聲波。',
    tactic: '屬於能量護盾材質，對「電擊」承受 2.5x 極致破盾傷害！用雷鳴球或 IMAX 耀斑瞬間蒸發。',
  },
  camera_mech: {
    kind: 'camera_mech', label: 'IMAX 攝影機甲', baseHp: 145, damage: 22,
    attackInterval: 3.1, windup: 0.95, moveSpeed: 2.2, knockResist: 0.85,
    material: '金屬', reelDrop: 15, orbDrop: {orbId: 'imax_flare', chance: 0.55},
    desc: '雙足重裝 IMAX 70mm 雙鏡頭機甲，雙肩搭載旋轉膠捲鼓並連射雙束青金雷射脈衝。',
    tactic: '屬於金屬重裝單位，用電擊／爆炸針對弱點，雙束雷射飛來時跳剪一次可賺雙倍 Reel！',
  },
  wire_assassin: {
    kind: 'wire_assassin', label: '威亞特技殺手', baseHp: 68, damage: 24,
    attackInterval: 1.7, windup: 0.48, moveSpeed: 5.6, knockResist: 0.15,
    material: '血肉', reelDrop: 11, orbDrop: {orbId: 'cut_reel', chance: 0.5},
    desc: '懸掛高空雙鋼絲威亞的雙刃替身殺手，極快移速繞側突襲並以短前搖連斬。',
    tactic: '血肉材質受切割與鈍擊重創，用定身音效球或 70mm 放映機封鎖其走位即可反殺！',
  },
  boom_operator: {
    kind: 'boom_operator', label: '重裝收音坦克', baseHp: 155, damage: 24,
    attackInterval: 3.3, windup: 0.95, moveSpeed: 2.0, knockResist: 0.9,
    material: '金屬', reelDrop: 16, orbDrop: {orbId: 'atmos_bass', chance: 0.55},
    desc: '雙履帶重裝混音載具，頂部搭載可動收音吊桿，蓄力釋放大範圍重低音震波環。',
    tactic: '金屬重甲對電擊／爆炸 2.0x 弱點，跳剪或低音砲反擊可一次清空其震波！',
  },
  lighting_rig: {
    kind: 'lighting_rig', label: '高空追光燈塔', baseHp: 72, damage: 15,
    attackInterval: 2.5, windup: 0.72, moveSpeed: 3.8, knockResist: 0.2,
    material: '玻璃', reelDrop: 13, orbDrop: {orbId: 'color_grade', chance: 0.55},
    desc: '懸浮三角桁架三聯追光燈塔，高空盤旋並齊射三發扇形高能爆閃光束。',
    tactic: '玻璃材質對貫穿／鈍擊／易碎承受 2.0x–3.0x 致命傷，擊落可奪取調色台時間球！',
  },
  boss: {
    kind: 'boss', label: '武指大師・龍哥', baseHp: 1100, damage: 24,
    attackInterval: 2.2, windup: 0.9, moveSpeed: 3.5, knockResist: 0.95,
    material: '血肉', reelDrop: 30, orbDrop: {orbId: 'nuke', chance: 1.0},
    desc: '第一幕終極 Boss。隨血量進入三階段，發射膠片飛刃並召喚替身；累積破防值可觸發「NG 破防」並掉落金像獎遺物。',
    tactic: '跳剪刪彈＋音效球＋終極一刀＋放映機快速累積 NG 破防槽，破防期間傷害 1.8x！',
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

/** v0.5.0 各節點可互動片場道具配置（新增第 6 種 IMAX 70mm 放映機） */
export interface StagePropSpawn {
  kind: StagePropKind;
  label: string;
  x: number;
  z: number;
}

export const STAGE_PROPS_BY_STAGE: Record<string, StagePropSpawn[]> = {
  'act1-1': [
    {kind: 'foam_pig', label: '發泡膠乳豬', x: -3.2, z: -4.2},
    {kind: 'barrel', label: '生鏽油桶', x: 2.6, z: -1.5},
    {kind: 'spotlight', label: '片場聚光燈', x: 4.0, z: -3.2},
    {kind: 'boom_mic', label: '收音吊桿', x: -2.4, z: 1.4},
    {kind: 'film_crane', label: '片場搖臂攝影機', x: 3.6, z: 2.2},
    {kind: 'imax_projector', label: 'IMAX 70mm 放映機', x: -4.0, z: -0.6},
    {kind: 'dolby_console', label: '杜比全景聲混音台', x: 4.0, z: 0.2},
  ],
  'act1-2': [
    {kind: 'barrel', label: '大排檔石油氣罐', x: -3.6, z: -2.2},
    {kind: 'barrel', label: '備用石油氣罐', x: 3.6, z: -4.2},
    {kind: 'foam_pig', label: '燒味道具乳豬', x: 0.2, z: -1.2},
    {kind: 'boom_mic', label: '外景收音吊桿', x: 3.4, z: 1.8},
    {kind: 'film_crane', label: '大排檔搖臂機', x: -3.8, z: 2.4},
    {kind: 'imax_projector', label: '露天 70mm 放映機', x: -3.8, z: -4.0},
    {kind: 'dolby_console', label: '夜市混音調校台', x: -3.2, z: -0.2},
  ],
  'act1-3': [
    {kind: 'spotlight', label: '工地爆閃探照燈', x: -3.8, z: -3.6},
    {kind: 'barrel', label: '鷹架瓦斯桶', x: 3.2, z: -2.6},
    {kind: 'boom_mic', label: '高空防風吊桿', x: -3.0, z: 1.2},
    {kind: 'film_crane', label: '鷹架高空搖臂', x: 3.6, z: 1.8},
    {kind: 'imax_projector', label: '暴雨主棚放映機', x: 3.8, z: -4.2},
    {kind: 'dolby_console', label: '高空母帶混音台', x: 3.8, z: -0.5},
  ],
  'act1-6': [
    {kind: 'spotlight', label: '主鏡追光燈', x: -4.2, z: -2.5},
    {kind: 'barrel', label: '爆破特效氣罐', x: 4.0, z: -2.5},
    {kind: 'boom_mic', label: '棚內雙軌吊桿', x: -3.6, z: 2.2},
    {kind: 'film_crane', label: '主棚黃金搖臂', x: 3.8, z: 2.4},
    {kind: 'foam_pig', label: '開鏡幸運乳豬', x: 3.6, z: -0.4},
    {kind: 'imax_projector', label: 'IMAX 巨幕首映機', x: 0.0, z: -0.4},
    {kind: 'dolby_console', label: '全景聲終混主控台', x: -3.8, z: -0.4},
  ],
};

/** 第一幕插件池（§7.8.2 權重） */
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

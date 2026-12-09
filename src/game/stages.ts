import type {EnemyKind} from './types';

/**
 * 第一幕《九龍火線》節點配置（§9.8 行動端合併四節點）。
 * 敵人數量／HP／行為對照 §9.2.3、§9.3.3、§9.4.3、§9.6.3、§9.7.2。
 */
export interface StageSpawn {
  kind: EnemyKind;
  x: number;
  z: number;
}

export interface StageDef {
  id: string;
  label: string;
  subtitle: string;
  /** 開場字幕（世界觀／教學提示） */
  intro: string;
  isBoss: boolean;
  /** 波次：清完一波才刷下一波 */
  waves: StageSpawn[][];
}

export const STAGE_CATALOG: StageDef[] = [
  {
    id: 'act1-1',
    label: '1-1 後巷',
    subtitle: '開鏡拜神後巷',
    intro: '第 38 次重拍。導演：ALGORITHM-9。',
    isBoss: false,
    waves: [
      [
        {kind: 'sniper', x: 6, z: -8},
        {kind: 'patrol', x: -3, z: -3},
        {kind: 'patrol', x: 3, z: -4},
      ],
    ],
  },
  {
    id: 'act1-2',
    label: '1-2 大排檔',
    subtitle: '霓虹大排檔',
    intro: '鐵盾？用聲音砸碎它。',
    isBoss: false,
    waves: [
      [
        {kind: 'shield', x: -3, z: -5},
        {kind: 'shield', x: 0, z: -6},
        {kind: 'shield', x: 3, z: -5},
      ],
      [
        {kind: 'normal', x: -4, z: -3},
        {kind: 'normal', x: -2, z: -5},
        {kind: 'normal', x: 2, z: -5},
        {kind: 'normal', x: 4, z: -3},
        {kind: 'sheriff', x: 0, z: -6},
      ],
    ],
  },
  {
    id: 'act1-3',
    label: '1-3 鷹架',
    subtitle: '暴雨竹棚鷹架',
    intro: '錄下他們的動作，長按複製貼上。',
    isBoss: false,
    waves: [
      [
        {kind: 'rehearsal', x: -3, z: -4},
        {kind: 'rehearsal', x: 3, z: -4},
        {kind: 'patrol', x: -4, z: -6},
        {kind: 'patrol', x: 4, z: -6},
      ],
      [
        {kind: 'heavy', x: 0, z: -6},
        {kind: 'sniper', x: 6, z: -8},
      ],
    ],
  },
  {
    id: 'act1-6',
    label: '1-6 攝影棚',
    subtitle: '假牆武打攝影棚',
    intro: '一鏡到底！不要剪斷！——武指大師・龍哥',
    isBoss: true,
    waves: [
      [
        {kind: 'boss', x: 0, z: -6},
        {kind: 'rehearsal', x: -4, z: -4},
        {kind: 'rehearsal', x: 4, z: -4},
      ],
    ],
  },
];

/** 依索引取得節點，越界回最後一節點。 */
export function stageAt(index: number): StageDef {
  if (index < 0) return STAGE_CATALOG[0];
  if (index >= STAGE_CATALOG.length) return STAGE_CATALOG[STAGE_CATALOG.length - 1];
  return STAGE_CATALOG[index];
}

/** 依 id 查詢節點。 */
export function stageById(id: string): StageDef | undefined {
  return STAGE_CATALOG.find((s) => s.id === id);
}

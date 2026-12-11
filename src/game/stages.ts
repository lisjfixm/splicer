import type {EnemyKind} from './types';

/**
 * 第一幕《九龍火線》節點配置（維持 4 節點與 1-1 第 0 波相容，v0.5.0 注入 IMAX 攝影機甲與威亞特技殺手）。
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
  intro: string;
  isBoss: boolean;
  waves: StageSpawn[][];
}

export const STAGE_CATALOG: StageDef[] = [
  {
    id: 'act1-1',
    label: '1-1 後巷',
    subtitle: '開鏡拜神後巷',
    intro: '第 38 次重拍。導演：ALGORITHM-9。留意即時導演指令！',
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
    intro: '特技飛車與威亞特技殺手進場！善用跳剪與 70mm 放映機反制。',
    isBoss: false,
    waves: [
      [
        {kind: 'shield', x: -3, z: -5},
        {kind: 'stunt_car', x: 0, z: -6.5},
        {kind: 'wire_assassin', x: 3.4, z: -4.6},
      ],
      [
        {kind: 'normal', x: -4, z: -3},
        {kind: 'sound_engineer', x: -2, z: -6},
        {kind: 'pyro', x: 2.5, z: -5.5},
        {kind: 'sheriff', x: 0, z: -6},
      ],
    ],
  },
  {
    id: 'act1-3',
    label: '1-3 鷹架',
    subtitle: '暴雨竹棚鷹架',
    intro: 'IMAX 攝影機甲與威亞空降組就位，蓄滿終極一刀一口氣清場！',
    isBoss: false,
    waves: [
      [
        {kind: 'stunt_car', x: -3.2, z: -5},
        {kind: 'wire_assassin', x: 3.2, z: -4.2},
        {kind: 'sound_engineer', x: 0, z: -6.5},
        {kind: 'lighting_rig', x: -3.5, z: -6.8},
      ],
      [
        {kind: 'camera_mech', x: 0, z: -6.4},
        {kind: 'boom_operator', x: -3.5, z: -5.6},
        {kind: 'pyro', x: 3.8, z: -5.8},
        {kind: 'sniper', x: 6, z: -8},
      ],
    ],
  },
  {
    id: 'act1-6',
    label: '1-6 攝影棚',
    subtitle: '假牆武打攝影棚',
    intro: '一鏡到底！IMAX 主機開拍！——武指大師・龍哥',
    isBoss: true,
    waves: [
      [
        {kind: 'boss', x: 0, z: -6},
        {kind: 'camera_mech', x: -4.2, z: -5.2},
        {kind: 'lighting_rig', x: 4.2, z: -4.5},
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

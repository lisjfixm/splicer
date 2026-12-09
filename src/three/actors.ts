import * as THREE from 'three';
import {box, cyl, matPBR} from './venueKit';

/**
 * 角色占位模型：叛逆剪輯師（玩家）與片場假人剪影。
 * 第一幕先用低多边形分件立牌（對照 GDD §16.2 紙板立牌流程），
 * 後續可換成高模；這裡保持幾何分件清楚、材質 PBR。
 */

export interface ActorHandle {
  group: THREE.Group;
  update: (elapsed: number) => void;
}

/** 玩家：深色外套剪影，手持膠片剪刀（低位道具）。 */
export function buildPlayer(): ActorHandle {
  const group = new THREE.Group();
  group.name = 'player';

  const matCoat = matPBR({color: 0x1c2430, roughness: 0.85, metalness: 0.05});
  const matPants = matPBR({color: 0x14181f, roughness: 0.9, metalness: 0});
  const matSkin = matPBR({color: 0xc9a184, roughness: 0.7, metalness: 0});
  const matScissor = matPBR({color: 0xb8c0cc, roughness: 0.35, metalness: 0.8, envMapIntensity: 0.55});

  // 身軀
  const torso = box(0.5, 0.7, 0.28, matCoat);
  torso.position.y = 1.15;
  group.add(torso);
  // 頭
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), matSkin);
  head.position.y = 1.68;
  group.add(head);
  // 腿
  for (const sx of [-0.13, 0.13]) {
    const leg = box(0.16, 0.7, 0.18, matPants);
    leg.position.set(sx, 0.35, 0);
    group.add(leg);
  }
  // 手臂
  const armL = box(0.13, 0.6, 0.15, matCoat);
  armL.position.set(-0.32, 1.15, 0);
  group.add(armL);
  const armR = box(0.13, 0.6, 0.15, matCoat);
  armR.position.set(0.32, 1.15, 0);
  group.add(armR);
  // 膠片剪刀（手持低位）
  const blade = box(0.04, 0.34, 0.02, matScissor);
  blade.position.set(0.4, 0.85, 0.1);
  blade.rotation.z = 0.4;
  group.add(blade);
  const handle = cyl(0.03, 0.03, 0.16, matScissor, 10);
  handle.position.set(0.36, 0.7, 0.1);
  group.add(handle);

  const update = (elapsed: number) => {
    // 待機呼吸微浮
    group.position.y = Math.sin(elapsed * 1.6) * 0.02;
  };

  return {group, update};
}

/** 片場假人剪影（警察道具），可用於場景占位，非真人 NPC。 */
export function buildDummy(kind: 'cop' | 'sniper'): ActorHandle {
  const group = new THREE.Group();
  group.name = `dummy-${kind}`;

  const matUniform = matPBR({color: kind === 'sniper' ? 0x20262c : 0x27333f, roughness: 0.85, metalness: 0.05});
  const matDark = matPBR({color: 0x12151a, roughness: 0.9, metalness: 0});

  const torso = box(0.5, 0.68, 0.26, matUniform);
  torso.position.y = 1.12;
  group.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), matDark);
  head.position.y = 1.62;
  group.add(head);
  for (const sx of [-0.13, 0.13]) {
    const leg = box(0.16, 0.68, 0.18, matDark);
    leg.position.set(sx, 0.34, 0);
    group.add(leg);
  }
  if (kind === 'sniper') {
    const rifle = box(0.06, 0.06, 0.7, matDark);
    rifle.position.set(0.3, 1.2, 0.2);
    group.add(rifle);
  }

  const update = () => {};
  return {group, update};
}

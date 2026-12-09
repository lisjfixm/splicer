import * as THREE from 'three';
import {box, cyl, matPBR} from './venueKit';
import type {EnemyKind} from '../game/types';

/**
 * 角色模型：叛逆剪輯師（玩家）與片場警察假人。
 * 分件式低模白盒：頭部／頸／軀幹／肩／上臂前臂／大腿小腿／靴／配件，
 * 材質分粗糙度與金屬度，後續可替換為高模。
 */

export interface ActorHandle {
  group: THREE.Group;
  update: (elapsed: number, delta: number) => void;
  /** 假人材質（供命中閃光／釋放取用）。 */
  materials: THREE.MeshStandardMaterial[];
  /** 觸發一次普攻揮砍（玩家）。 */
  swing?: () => void;
  /** Boss 腳下氣場光環（預設隱藏，由舞台依 bossPhase 開關）。 */
  aura?: THREE.Mesh;
  /** 攻擊前搖提示燈（預設隱藏，由舞台依 windup 開關）。 */
  telegraph?: THREE.Mesh;
}

/** 共用幾何：腳間距、身高比例。 */
const HIP_Y = 0.82;
const SHOULDER_Y = 1.32;

function limb(
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const m = box(w, h, d, mat);
  m.position.set(x, y, z);
  return m;
}

/** 玩家：深色風衣、碎髮、膠片腰包，手持膠片剪刀。 */
export function buildPlayer(): ActorHandle {
  const group = new THREE.Group();
  group.name = 'player';

  const matCoat = matPBR({color: 0x1e2733, roughness: 0.82, metalness: 0.05});
  const matCoatDark = matPBR({color: 0x141b24, roughness: 0.88, metalness: 0.04});
  const matPants = matPBR({color: 0x15191f, roughness: 0.9, metalness: 0});
  const matBoot = matPBR({color: 0x101216, roughness: 0.6, metalness: 0.15});
  const matSkin = matPBR({color: 0xc9a184, roughness: 0.65, metalness: 0});
  const matHair = matPBR({color: 0x161311, roughness: 0.95, metalness: 0});
  const matScissor = matPBR({color: 0xc3ccd6, roughness: 0.3, metalness: 0.85, envMapIntensity: 0.6});
  const matBelt = matPBR({color: 0x2a2118, roughness: 0.75, metalness: 0.1});
  const matFilm = matPBR({color: 0x3a2a16, roughness: 0.8, metalness: 0.05});

  // 軀幹：風衣上身 + 下襬
  const torso = box(0.52, 0.5, 0.3, matCoat);
  torso.position.y = SHOULDER_Y - 0.05;
  group.add(torso);
  const coatTail = box(0.48, 0.34, 0.26, matCoatDark);
  coatTail.position.set(0, HIP_Y - 0.05, 0.02);
  group.add(coatTail);
  // 腰帶
  const belt = box(0.5, 0.08, 0.32, matBelt);
  belt.position.y = HIP_Y;
  group.add(belt);
  // 膠片腰包
  const pouch = box(0.16, 0.16, 0.12, matFilm);
  pouch.position.set(0.18, HIP_Y - 0.04, 0.18);
  group.add(pouch);

  // 頸 + 頭 + 髮
  const neck = cyl(0.06, 0.07, 0.1, matSkin, 12);
  neck.position.y = 1.6;
  group.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 16), matSkin);
  head.scale.set(0.92, 1.05, 0.95);
  head.position.y = 1.74;
  group.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), matHair);
  hair.position.y = 1.78;
  group.add(hair);
  // 鼻
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 8), matSkin);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.74, 0.16);
  group.add(nose);

  // 肩
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), matCoat);
    shoulder.position.set(sx * 0.3, SHOULDER_Y, 0);
    group.add(shoulder);
  }

  // 手臂（上臂 + 前臂）
  const armL = buildArm(matCoat, matCoatDark, -1);
  const armR = buildArm(matCoat, matCoatDark, 1);
  group.add(armL, armR);

  // 腿（大腿 + 小腿 + 靴）
  for (const sx of [-1, 1]) {
    const thigh = limb(matPants, 0.17, 0.4, 0.19, sx * 0.13, 0.55, 0);
    group.add(thigh);
    const shin = limb(matPants, 0.15, 0.38, 0.17, sx * 0.13, 0.22, 0);
    group.add(shin);
    const boot = box(0.17, 0.14, 0.24, matBoot);
    boot.position.set(sx * 0.13, 0.07, 0.03);
    group.add(boot);
  }

  // 膠片剪刀：兩片刀刃 + 指環
  const bladeGeo = new THREE.BoxGeometry(0.035, 0.36, 0.018);
  const bladeA = new THREE.Mesh(bladeGeo, matScissor);
  bladeA.position.set(0.4, 0.92, 0.12);
  bladeA.rotation.z = 0.35;
  group.add(bladeA);
  const bladeB = new THREE.Mesh(bladeGeo, matScissor);
  bladeB.position.set(0.36, 0.9, 0.12);
  bladeB.rotation.z = -0.25;
  group.add(bladeB);
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 8, 16), matScissor);
  ringA.position.set(0.34, 0.72, 0.12);
  group.add(ringA);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 8, 16), matScissor);
  ringB.position.set(0.4, 0.7, 0.12);
  group.add(ringB);

  // 普攻揮砍動畫：swing 計時 1 → 0，右臂前劈再回位
  let swingT = 0;
  const update = (elapsed: number, delta: number) => {
    swingT = Math.max(0, swingT - delta * 3.2);
    const swing = Math.sin(swingT * Math.PI);
    // 待機呼吸 + 手臂輕擺
    group.position.y = Math.sin(elapsed * 1.6) * 0.02;
    armL.rotation.z = Math.sin(elapsed * 1.2) * 0.05;
    armR.rotation.z = -Math.sin(elapsed * 1.2) * 0.05 - swing * 1.1;
    armR.rotation.x = swing * 0.5;
  };

  const swing = (): void => {
    swingT = 1;
  };

  return {group, update, materials: [matCoat, matCoatDark, matPants, matBoot, matSkin, matHair, matScissor, matBelt, matFilm], swing};
}

function buildArm(matUpper: THREE.Material, matLower: THREE.Material, side: number): THREE.Group {
  const arm = new THREE.Group();
  const upper = box(0.13, 0.3, 0.15, matUpper);
  upper.position.y = -0.15;
  arm.add(upper);
  const fore = box(0.12, 0.28, 0.14, matLower);
  fore.position.y = -0.42;
  arm.add(fore);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), matPBR({color: 0xc9a184, roughness: 0.65}));
  hand.position.y = -0.58;
  arm.add(hand);
  arm.position.set(side * 0.32, SHOULDER_Y - 0.05, 0);
  return arm;
}

type HelmetKind = 'cap' | 'helmet' | 'brim' | 'band' | 'none';

interface VariantSpec {
  uniform: number;
  vest: number;
  scale: number;
  /** 軀幹／四肢粗細倍率 */
  bulk: number;
  helmet: HelmetKind;
  shield: boolean;
  rifle: 'none' | 'rifle' | 'shotgun';
  pads: boolean;
  coatTail: boolean;
  accent: number;
}

/** 假人體型、配色與配件變體（對照 §9.10 圖鑑）。 */
const DUMMY_VARIANT: Record<EnemyKind, VariantSpec> = {
  sniper:   {uniform: 0x232a30, vest: 0x18201f, scale: 1.0,  bulk: 1.0,  helmet: 'band',   shield: false, rifle: 'rifle',   pads: false, coatTail: false, accent: 0x3aa0ff},
  patrol:   {uniform: 0x2b3a48, vest: 0x18201f, scale: 1.0,  bulk: 1.0,  helmet: 'cap',    shield: false, rifle: 'none',    pads: false, coatTail: false, accent: 0x6ec6ff},
  shield:   {uniform: 0x2c343c, vest: 0x141a1e, scale: 1.06, bulk: 1.08, helmet: 'helmet', shield: true,  rifle: 'none',    pads: true,  coatTail: false, accent: 0x9aa0a6},
  normal:   {uniform: 0x2b3a48, vest: 0x18201f, scale: 1.0,  bulk: 1.0,  helmet: 'cap',    shield: false, rifle: 'none',    pads: false, coatTail: false, accent: 0x9be8ff},
  sheriff:  {uniform: 0x33271f, vest: 0x1a1410, scale: 1.05, bulk: 1.02, helmet: 'brim',   shield: false, rifle: 'shotgun', pads: false, coatTail: false, accent: 0xffb020},
  heavy:    {uniform: 0x22262b, vest: 0x101316, scale: 1.2,  bulk: 1.15, helmet: 'helmet', shield: false, rifle: 'none',    pads: true,  coatTail: false, accent: 0xff5566},
  rehearsal:{uniform: 0x3a4450, vest: 0x222a2e, scale: 0.98, bulk: 0.95, helmet: 'band',   shield: false, rifle: 'none',    pads: false, coatTail: false, accent: 0x7dd3fc},
  boss:     {uniform: 0x3a1d1d, vest: 0x241010, scale: 1.3,  bulk: 1.12, helmet: 'helmet', shield: false, rifle: 'none',    pads: true,  coatTail: true,  accent: 0xff3344},
};

/** 片場警察假人：制服、盔／帽、護具，狙擊手持長槍，Boss 體型放大。 */
export function buildDummy(kind: EnemyKind): ActorHandle {
  const group = new THREE.Group();
  group.name = `dummy-${kind}`;
  const variant = DUMMY_VARIANT[kind];
  const bulk = variant.bulk;

  const matUniform = matPBR({color: variant.uniform, roughness: 0.82, metalness: 0.06});
  const matVest = matPBR({color: variant.vest, roughness: 0.85, metalness: 0.05});
  const matDark = matPBR({color: 0x12151a, roughness: 0.9, metalness: 0});
  const matCap = matPBR({color: 0x1a2026, roughness: 0.8, metalness: 0.08});
  const matGun = matPBR({color: 0x1c1f23, roughness: 0.5, metalness: 0.7, envMapIntensity: 0.5});
  const matSkin = matPBR({color: 0xb98f72, roughness: 0.7, metalness: 0});
  const matAccent = matPBR({color: variant.accent, roughness: 0.6, metalness: 0.2, emissive: variant.accent, emissiveIntensity: 0.25});
  const mats = [matUniform, matVest, matDark, matCap, matGun, matSkin, matAccent];

  group.scale.setScalar(variant.scale);

  // 軀幹 + 防彈背心
  const torso = box(0.5 * bulk, 0.5, 0.28, matUniform);
  torso.position.y = SHOULDER_Y - 0.05;
  group.add(torso);
  const vest = box(0.52 * bulk, 0.4, 0.3, matVest);
  vest.position.set(0, SHOULDER_Y - 0.08, 0.02);
  group.add(vest);

  // Boss 長外套下襬
  if (variant.coatTail) {
    const tail = box(0.48 * bulk, 0.36, 0.26, matVest);
    tail.position.set(0, HIP_Y - 0.06, 0.02);
    group.add(tail);
  }

  // 頭 + 頭盔／帽
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), matSkin);
  head.position.y = 1.66;
  group.add(head);
  addHeadgear(group, variant.helmet, matCap, matAccent);

  // 手臂
  for (const sx of [-1, 1]) {
    const arm = box(0.13 * bulk, 0.5, 0.15, matUniform);
    arm.position.set(sx * 0.31, 1.1, 0);
    group.add(arm);
  }

  // 腿 + 靴
  for (const sx of [-1, 1]) {
    const leg = box(0.16 * bulk, 0.6, 0.18, matDark);
    leg.position.set(sx * 0.13, 0.36, 0);
    group.add(leg);
    const boot = box(0.17 * bulk, 0.13, 0.23, matDark);
    boot.position.set(sx * 0.13, 0.065, 0.03);
    group.add(boot);
  }

  // 配件：長槍／霰彈槍
  if (variant.rifle === 'rifle') {
    const rifle = box(0.06, 0.08, 0.78, matGun);
    rifle.position.set(0.3, 1.15, 0.22);
    group.add(rifle);
    const scope = cyl(0.04, 0.04, 0.18, matGun, 10);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0.3, 1.22, 0.22);
    group.add(scope);
  } else if (variant.rifle === 'shotgun') {
    const shotgun = box(0.06, 0.08, 0.5, matGun);
    shotgun.position.set(0.3, 1.12, 0.2);
    group.add(shotgun);
  }

  // 配件：鐵盾（左手側）
  if (variant.shield) {
    const shield = box(0.1, 0.85, 0.5, matGun);
    shield.position.set(-0.38, 1.0, 0.05);
    group.add(shield);
    const rim = box(0.12, 0.12, 0.52, matAccent);
    rim.position.set(-0.38, 1.35, 0.05);
    group.add(rim);
  }

  // 護肩：重甲／鐵盾／Boss 加強護具層次
  if (variant.pads) {
    for (const sx of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.11 * bulk, 12, 10), matVest);
      pad.position.set(sx * 0.32, SHOULDER_Y, 0);
      group.add(pad);
    }
  }

  // 攻擊前搖提示燈（預設隱藏）
  const telegraph = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.18, 10),
    matPBR({color: variant.accent, emissive: variant.accent, emissiveIntensity: 1.2, transparent: true, opacity: 0.9}),
  );
  telegraph.rotation.x = Math.PI / 2;
  telegraph.position.set(0, 1.3, 0.32);
  telegraph.visible = false;
  group.add(telegraph);

  // Boss 腳下氣場光環（預設隱藏）
  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.64, 28),
    new THREE.MeshStandardMaterial({
      color: variant.accent,
      emissive: variant.accent,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
    }),
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.02;
  aura.visible = false;
  group.add(aura);

  const update = (elapsed: number, _delta: number) => {
    // 待機輕微重心擺動
    group.rotation.z = Math.sin(elapsed * 1.1 + group.id) * 0.02;
  };
  return {group, update, materials: mats, aura, telegraph};
}

/** 依變體加掛頭盔／帽／頭帶。 */
function addHeadgear(
  group: THREE.Group,
  helmet: HelmetKind,
  matCap: THREE.Material,
  matAccent: THREE.Material,
): void {
  if (helmet === 'cap') {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 16), matCap);
    cap.position.y = 1.76;
    group.add(cap);
    const brim = box(0.2, 0.03, 0.12, matCap);
    brim.position.set(0, 1.72, 0.16);
    group.add(brim);
  } else if (helmet === 'helmet') {
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      matCap,
    );
    helm.position.y = 1.74;
    group.add(helm);
    const brow = box(0.3, 0.06, 0.18, matAccent);
    brow.position.set(0, 1.7, 0.08);
    group.add(brow);
  } else if (helmet === 'brim') {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.12, 16), matCap);
    crown.position.y = 1.76;
    group.add(crown);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 16), matCap);
    brim.position.y = 1.71;
    group.add(brim);
  } else if (helmet === 'band') {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.07, 16), matAccent);
    band.position.y = 1.7;
    group.add(band);
  }
}

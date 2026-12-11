import * as THREE from 'three';
import {
  box,
  cableTube,
  cyl,
  matPBR,
  neonSignTex,
  sculptedBoot,
  sculptedCoatTail,
  sculptedFilmReel,
  sculptedFresnelLamp,
  sculptedHairLock,
  sculptedHead,
  sculptedLensBarrel,
  sculptedLimb,
  sculptedScissorBlade,
  sculptedSpeakerCone,
  sculptedTorso,
  sculptedWheel,
} from './venueKit';
import type {EnemyKind} from '../game/types';

/**
 * SPLICER v0.2.0 高精細程序化 3D 角色與道具模型系統：
 * - 玩家「叛逆剪輯師」：關節化骨骼、35mm 雙膠片捲盤背包、監聽耳機、發光取景目鏡、
 *   正確掛載於右手的工業膠片巨剪（支援開合剪輯與三段連擊動作）、步態與風衣擺動。
 * - 八大敵人與 Boss「武指大師・龍哥」：關節化四肢、步態、專屬裝備（狙擊雷射線、防暴重盾、
 *   雙管霰彈槍、動力外骨骼、場記板、龍哥金紋風衣與雙層法陣）、3D 懸浮血條與狀態光環。
 * - 影分身全息剪輯師模型、畫中畫紅白雙層巴士／港式摺凳／紅色石油氣罐精細模型。
 */

export interface ActorHandle {
  group: THREE.Group;
  update: (elapsed: number, delta: number, moveSpeed?: number) => void;
  /** 可受擊閃光的材質清單（含原始發光強度備份，修復閃光結束後熄滅 Bug）。 */
  materials: THREE.MeshStandardMaterial[];
  baseEmissiveIntensity: number[];
  /** 觸發一次普攻揮砍（玩家／影分身）。 */
  swing?: (stage?: 0 | 1 | 2) => void;
  /** 觸發衝刺前傾姿態（玩家）。 */
  triggerDash?: () => void;
  /** 觸發受擊後仰回饋（玩家）。 */
  triggerHurt?: () => void;
  /** 更新玩家 Reel 比例（影響膠片捲盤轉速）。 */
  setReelRatio?: (ratio: number) => void;
  /** 更新剪刀刃鋒發光色（架式切換）。 */
  setBladeColor?: (hex: number) => void;
  /** v0.4.0 切換必殺技《導演終剪》金像獎雙環光輪。 */
  setUltReady?: (ready: boolean) => void;
  /** v0.4.0 動態更新連擊評級腳下指示光環色。 */
  setComboRingColor?: (hex: number) => void;
  /** v0.5.0 切換主角 3D 能量護盾光環顯示。 */
  setShieldActive?: (active: boolean) => void;
  /** Boss 腳下雙層氣場光環。 */
  aura?: THREE.Group;
  /** 攻擊前搖提示（含狙擊手 3D 雷射瞄準線）。 */
  telegraph?: THREE.Object3D;
  /** 3D 頭頂血條與破防條控制。 */
  setHpBar?: (hpRatio: number, staggerRatio?: number, staggered?: boolean, cameraQuat?: THREE.Quaternion) => void;
  /** 腳下狀態光環（定身／易碎／靜音／破防）。 */
  statusRing?: THREE.Mesh;
}

const HIP_Y = 0.84;
const SHOULDER_Y = 1.34;

function enableShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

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

/** 玩家：高精細「叛逆剪輯師」——立領風衣、35mm 膠片捲盤背包、取景目鏡、右手掛載膠片巨剪。 */
export function buildPlayer(): ActorHandle {
  const group = new THREE.Group();
  group.name = 'player';

  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  const matCoat = matPBR({color: 0x1c2736, roughness: 0.72, metalness: 0.08});
  const matCoatDark = matPBR({color: 0x111822, roughness: 0.8, metalness: 0.06});
  const matTrim = matPBR({color: 0x34d399, emissive: 0x34d399, emissiveIntensity: 0.65, roughness: 0.35, metalness: 0.2});
  const matBladeGlow = matPBR({color: 0x34d399, roughness: 0.25, metalness: 0.5, emissive: 0x34d399, emissiveIntensity: 1.05});
  const matPants = matPBR({color: 0x141820, roughness: 0.88, metalness: 0.04});
  const matBoot = matPBR({color: 0x0d1015, roughness: 0.45, metalness: 0.25});
  const matSkin = matPBR({color: 0xd0a88b, roughness: 0.62, metalness: 0});
  const matHair = matPBR({color: 0x141218, roughness: 0.88, metalness: 0.08});
  const matSteel = matPBR({color: 0xd5dfe8, roughness: 0.22, metalness: 0.92, envMapIntensity: 0.9});
  const matBrass = matPBR({color: 0xd9a520, roughness: 0.3, metalness: 0.85, envMapIntensity: 0.7});
  const matBelt = matPBR({color: 0x2b2016, roughness: 0.7, metalness: 0.15});
  const matFilm = matPBR({color: 0x2a1f14, roughness: 0.6, metalness: 0.25});
  const matVisor = matPBR({color: 0x5eead4, emissive: 0x34d399, emissiveIntensity: 1.1, roughness: 0.15, metalness: 0.5});

  // —— 軀幹與立領風衣 ——
  const torso = new THREE.Group();
  torso.position.y = HIP_Y;
  bodyRoot.add(torso);

  const chest = sculptedTorso(0.52, 0.54, 0.3, matCoat);
  chest.position.y = 0.28;
  torso.add(chest);

  // 胸口斜背膠片帶
  const chestStrap = box(0.54, 0.07, 0.31, matBelt);
  chestStrap.position.set(0, 0.3, 0);
  chestStrap.rotation.z = -0.55;
  torso.add(chestStrap);

  // 風衣高立領與翠綠縫線
  const collar = cyl(0.18, 0.21, 0.12, matCoatDark, 14);
  collar.position.set(0, 0.56, -0.02);
  torso.add(collar);
  const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.014, 16, 40), matTrim);
  collarTrim.rotation.x = Math.PI / 2;
  collarTrim.position.set(0, 0.61, -0.02);
  torso.add(collarTrim);

  // 腰帶 + 金屬扣 + 膠片腰包
  const belt = box(0.52, 0.08, 0.31, matBelt);
  belt.position.y = 0.02;
  torso.add(belt);
  const buckle = box(0.1, 0.07, 0.04, matBrass);
  buckle.position.set(0, 0.02, 0.16);
  torso.add(buckle);
  const pouch = box(0.15, 0.17, 0.12, matFilm);
  pouch.position.set(-0.22, -0.03, 0.13);
  torso.add(pouch);

  // 飄動三片式風衣下襬
  const coatBack = sculptedCoatTail(0.46, 0.44, 0.055, matCoatDark);
  coatBack.position.set(0, -0.22, -0.13);
  torso.add(coatBack);
  const coatHemTrim = box(0.47, 0.025, 0.07, matTrim);
  coatHemTrim.position.set(0, -0.43, -0.13);
  torso.add(coatHemTrim);
  const coatFlapL = sculptedCoatTail(0.18, 0.38, 0.16, matCoat);
  coatFlapL.position.set(-0.2, -0.2, 0.01);
  torso.add(coatFlapL);
  const coatFlapR = sculptedCoatTail(0.18, 0.38, 0.16, matCoat);
  coatFlapR.position.set(0.2, -0.2, 0.01);
  torso.add(coatFlapR);

  // —— 背後 35mm 雙膠片捲盤背包 ——
  const backpack = new THREE.Group();
  backpack.position.set(0, 0.3, -0.2);
  torso.add(backpack);
  // v0.6.0 玩家背部「杜比全景聲雙聲波翼（Atmos Rear Acoustic Fins）」
  const matAtmosFin = matPBR({color: 0x1e1b4b, roughness: 0.35, metalness: 0.8});
  const matAtmosEdge = matPBR({color: 0xa855f7, emissive: 0xa855f7, emissiveIntensity: 1.15});
  for (const side of [-1, 1]) {
    const finGroup = new THREE.Group();
    finGroup.position.set(side * 0.21, 0.22, -0.24);
    finGroup.rotation.set(0.18, side * 0.42, side * -0.28);
    const finPlate = box(0.035, 0.36, 0.16, matAtmosFin);
    const finStrip = box(0.042, 0.34, 0.025, matAtmosEdge);
    finStrip.position.set(0, 0, -0.075);
    finGroup.add(finPlate, finStrip);
    torso.add(finGroup);
  }

  const packFrame = box(0.32, 0.38, 0.11, matCoatDark);
  backpack.add(packFrame);

  const makeReel = (yOff: number) => {
    const reel = sculptedFilmReel(0.12, 0.036, matSteel, matBrass, matFilm);
    reel.position.set(0, yOff, -0.085);
    return reel;
  };
  const reelTop = makeReel(0.12);
  const reelBot = makeReel(-0.12);
  backpack.add(reelTop, reelBot);

  const packLed = box(0.03, 0.26, 0.03, matTrim);
  packLed.position.set(0.15, 0, -0.04);
  backpack.add(packLed);
  // v0.3.0 連接上下雙捲膠片的立體賽璐珞膠片帶
  const filmStrip = cableTube(
    [
      new THREE.Vector3(-0.095, 0.12, -0.085),
      new THREE.Vector3(-0.145, 0.04, -0.105),
      new THREE.Vector3(-0.145, -0.04, -0.105),
      new THREE.Vector3(-0.095, -0.12, -0.085),
    ],
    0.014,
    matFilm,
    24,
    12,
  );
  backpack.add(filmStrip);

  // v0.3.0 立領戰術大衣領口 + 斜背膠片收納帶 + 黃銅腰帶扣與側掛包
  const collarL = box(0.06, 0.14, 0.22, matCoatDark);
  collarL.position.set(-0.15, 0.56, -0.02);
  collarL.rotation.z = 0.22;
  const collarR = box(0.06, 0.14, 0.22, matCoatDark);
  collarR.position.set(0.15, 0.56, -0.02);
  collarR.rotation.z = -0.22;
  const bandolier = box(0.075, 0.56, 0.33, matCoatDark);
  bandolier.position.set(0, 0.3, 0);
  bandolier.rotation.z = 0.52;
  const waistBuckle = box(0.09, 0.07, 0.04, matBrass);
  waistBuckle.position.set(0, 0.04, 0.165);
  const pouchL = box(0.08, 0.11, 0.12, matCoatDark);
  pouchL.position.set(-0.26, 0.02, 0.04);
  const pouchR = box(0.08, 0.11, 0.12, matCoatDark);
  pouchR.position.set(0.26, 0.02, 0.04);
  // v0.4.0 左肩電影場記板護肩（黑白條紋可開合頂桿 + 黃銅鉸鏈）
  const pauldron = new THREE.Group();
  pauldron.position.set(-0.34, 0.56, 0.02);
  pauldron.rotation.z = 0.25;
  const slateBody = box(0.18, 0.14, 0.035, matCoatDark);
  const slateTop = box(0.19, 0.038, 0.04, matSteel);
  slateTop.position.set(0, 0.082, 0);
  slateTop.rotation.z = 0.16;
  const slateHinge = cyl(0.016, 0.016, 0.05, matBrass, 8);
  slateHinge.rotation.x = Math.PI / 2;
  slateHinge.position.set(-0.085, 0.072, 0);
  pauldron.add(slateBody, slateTop, slateHinge);
  torso.add(collarL, collarR, bandolier, waistBuckle, pouchL, pouchR, pauldron);

  // —— 頭雕：碎髮 + 單邊監聽耳機 + 翠綠取景目鏡 ——
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0);
  torso.add(headGroup);

  const neck = cyl(0.055, 0.068, 0.12, matSkin, 12);
  neck.position.y = -0.1;
  headGroup.add(neck);

  const head = sculptedHead(0.165, matSkin);
  headGroup.add(head);

  // 高面數多層次立體碎髮
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.58), matHair);
  hairCap.position.set(0, 0.035, -0.01);
  headGroup.add(hairCap);
  for (let i = -3; i <= 3; i++) {
    const spike = sculptedHairLock(0.036, 0.14 + (i === 0 ? 0.025 : 0), matHair);
    spike.position.set(i * 0.042, 0.115, 0.055 + (Math.abs(i) < 2 ? 0.025 : -0.01));
    spike.rotation.x = 0.72;
    spike.rotation.z = -i * 0.18;
    headGroup.add(spike);
  }

  // 右眼精密光學取景目鏡（多段式鏡筒 + 翠綠鍍膜）
  const monocle = sculptedLensBarrel(0.046, 0.065, matCoatDark, matVisor, matBrass);
  monocle.position.set(0.058, 0.025, 0.135);
  headGroup.add(monocle);

  // 左耳監聽耳機 + 頭頂弓架 + 曲線麥克風收音桿
  const earCup = cyl(0.068, 0.062, 0.048, matCoatDark, 28);
  earCup.rotation.z = Math.PI / 2;
  earCup.position.set(-0.165, 0.0, 0);
  headGroup.add(earCup);
  const earPad = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.016, 14, 32), matBelt);
  earPad.rotation.y = Math.PI / 2;
  earPad.position.set(-0.148, 0.0, 0);
  headGroup.add(earPad);
  const earRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 14, 32), matTrim);
  earRing.rotation.y = Math.PI / 2;
  earRing.position.set(-0.19, 0.0, 0);
  headGroup.add(earRing);
  const headBand = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.014, 14, 36, Math.PI), matCoatDark);
  headBand.position.set(0, 0.03, 0);
  headGroup.add(headBand);
  const micBoom = cableTube(
    [
      new THREE.Vector3(-0.165, -0.02, 0.01),
      new THREE.Vector3(-0.15, -0.045, 0.09),
      new THREE.Vector3(-0.07, -0.055, 0.165),
    ],
    0.009,
    matSteel,
    18,
    10,
  );
  headGroup.add(micBoom);

  // —— 雙臂（關節化，右手直接掛載工業膠片巨剪！） ——
  const armL = buildArticulatedArm(matCoat, matCoatDark, matSkin, matTrim, -1);
  const armR = buildArticulatedArm(matCoat, matCoatDark, matSkin, matTrim, 1);
  armL.position.set(-0.31, 0.48, 0);
  armR.position.set(0.31, 0.48, 0);
  torso.add(armL, armR);

  // 工業膠片巨剪：掛載在 armR 手掌位置 (0, -0.58, 0.08)，徹底修復懸浮不動 Bug！
  const scissorsGroup = new THREE.Group();
  scissorsGroup.position.set(0.02, -0.56, 0.1);
  scissorsGroup.rotation.x = Math.PI / 2.2;
  armR.add(scissorsGroup);

  const pivotPin = cyl(0.028, 0.028, 0.055, matBrass, 12);
  pivotPin.rotation.x = Math.PI / 2;
  scissorsGroup.add(pivotPin);

  const bladePivotA = new THREE.Group();
  const bladeA = sculptedScissorBlade(0.58, 0.072, matSteel, matBladeGlow, 1);
  bladeA.position.set(0, 0, 0.013);
  const handleA = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.015, 18, 36), matBrass);
  handleA.position.set(-0.042, -0.14, 0.013);
  bladePivotA.add(bladeA, handleA);
  bladePivotA.rotation.z = 0.22;
  scissorsGroup.add(bladePivotA);

  const bladePivotB = new THREE.Group();
  const bladeB = sculptedScissorBlade(0.58, 0.072, matSteel, matBladeGlow, -1);
  bladeB.position.set(0, 0, -0.013);
  const handleB = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.015, 18, 36), matBrass);
  handleB.position.set(0.042, -0.14, -0.013);
  bladePivotB.add(bladeB, handleB);
  bladePivotB.rotation.z = -0.22;
  scissorsGroup.add(bladePivotB);

  // —— 雙腿（關節化：大腿 + 護膝 + 小腿 + 戰術靴） ——
  const buildLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.135, HIP_Y, 0);
    const thigh = sculptedLimb(0.095, 0.082, 0.42, matPants);
    thigh.position.set(0, -0.2, 0);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.086, 24, 16), matCoatDark);
    knee.scale.set(0.95, 0.72, 1.15);
    knee.position.set(0, -0.4, 0.025);
    const shin = sculptedLimb(0.08, 0.068, 0.36, matPants);
    shin.position.set(0, -0.58, 0);
    const boot = sculptedBoot(0.17, 0.15, 0.27, matBoot, matTrim);
    boot.position.set(0, -0.77, 0.04);
    leg.add(thigh, knee, shin, boot);
    return leg;
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);
  bodyRoot.add(legL, legR);

  // —— 地面角色方向光環（v0.4.0 支援隨連擊評級 D->SSS 動態變色） ——
  const groundRing = new THREE.Group();
  const comboRingMat = new THREE.MeshBasicMaterial({color: 0x34d399, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false});
  const arrowMat = new THREE.MeshBasicMaterial({color: 0x34d399, transparent: true, opacity: 0.78, depthWrite: false});
  const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.48, 64), comboRingMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.025;
  const arrowShape = new THREE.ConeGeometry(0.11, 0.22, 3);
  const arrowMesh = new THREE.Mesh(arrowShape, arrowMat);
  arrowMesh.rotation.x = Math.PI / 2;
  arrowMesh.position.set(0, 0.03, 0.62);
  groundRing.add(ringMesh, arrowMesh);
  group.add(groundRing);

  // —— v0.4.0 金像獎必殺滿格雙層底片光環（100% 終剪就緒時顯現並雙向旋轉） ——
  const ultHalo = new THREE.Group();
  ultHalo.position.set(0, 1.05, 0);
  const ultMatGold = new THREE.MeshBasicMaterial({color: 0xfbbf24, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false});
  const ultRingOuter = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.022, 18, 56), ultMatGold);
  ultRingOuter.rotation.x = Math.PI / 2.4;
  const ultRingInner = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.018, 16, 48), ultMatGold);
  ultRingInner.rotation.x = -Math.PI / 2.6;
  ultHalo.add(ultRingOuter, ultRingInner);
  ultHalo.visible = false;
  group.add(ultHalo);

  // v0.5.0 主角寬銀幕青金護目鏡光帶
  const anamorphicVisorMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.35,
    roughness: 0.2,
    metalness: 0.7,
  });
  const visorStrip = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.055, 0.08), anamorphicVisorMat);
  visorStrip.position.set(0, 1.56, 0.145);
  bodyRoot.add(visorStrip);

  // v0.5.0 主角 3D 特技護盾雙層六角光環（有護盾值時啟用）
  const shieldAura = new THREE.Group();
  const shieldRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });
  const shieldBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.68, 0.92, 32, 4, true),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  shieldBand.position.y = 0.95;
  const shieldRingTop = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.022, 16, 48), shieldRingMat);
  shieldRingTop.rotation.x = Math.PI / 2;
  shieldRingTop.position.y = 1.41;
  const shieldRingBot = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.022, 16, 48), shieldRingMat);
  shieldRingBot.rotation.x = Math.PI / 2;
  shieldRingBot.position.y = 0.49;
  shieldAura.add(shieldBand, shieldRingTop, shieldRingBot);
  shieldAura.visible = false;
  group.add(shieldAura);

  enableShadows(bodyRoot);

  // —— 程序化全身動畫狀態 ——
  let swingT = 0;
  let swingStage: 0 | 1 | 2 = 0;
  let dashT = 0;
  let hurtT = 0;
  let walkPhase = 0;
  let reelRatio = 1;

  const update = (elapsed: number, delta: number, moveSpeed = 0) => {
    swingT = Math.max(0, swingT - delta * 3.6);
    dashT = Math.max(0, dashT - delta * 4.0);
    hurtT = Math.max(0, hurtT - delta * 4.5);

    const moving = moveSpeed > 0.15;
    if (moving) {
      walkPhase += delta * (7.5 + moveSpeed * 0.7);
    } else {
      walkPhase += delta * 1.4;
    }

    const stride = moving ? Math.sin(walkPhase) * 0.58 : 0;
    legL.rotation.x = stride;
    legR.rotation.x = -stride;

    // 待機呼吸與奔跑上下起伏
    const bob = moving ? Math.abs(Math.sin(walkPhase)) * 0.065 : Math.sin(elapsed * 2.0) * 0.018;
    bodyRoot.position.y = bob;

    // 衝刺前傾 + 受擊微後仰
    const forwardTilt = (moving ? 0.14 : 0) + dashT * 0.32 - hurtT * 0.28;
    torso.rotation.x = forwardTilt;
    coatBack.rotation.x = 0.15 + (moving ? 0.28 : 0) + dashT * 0.45 + Math.sin(elapsed * 4.2) * 0.05;
    coatFlapL.rotation.z = -0.06 - (moving ? 0.1 : 0);
    coatFlapR.rotation.z = 0.06 + (moving ? 0.1 : 0);

    if (ultHalo.visible) {
      ultRingOuter.rotation.z += delta * 2.4;
      ultRingInner.rotation.z -= delta * 3.4;
      ultHalo.position.y = 1.05 + Math.sin(elapsed * 5) * 0.06;
    }

    // 35mm 膠片捲盤隨移動與 Reel 量旋轉
    const reelSpin = delta * (1.2 + reelRatio * 2.5 + (moving ? 3.0 : 0) + swingT * 8.0);
    reelTop.rotation.z -= reelSpin;
    reelBot.rotation.z -= reelSpin * 1.15;

    // 左臂自然擺動
    armL.rotation.x = -stride * 0.75 + Math.sin(elapsed * 1.5) * 0.04;
    armL.rotation.z = 0.08 + dashT * 0.25;

    // 右臂與膠片巨剪：依三段普攻切換不同揮砍軌跡 + 剪刃開合
    const swing = Math.sin(swingT * Math.PI);
    if (swingT > 0) {
      if (swingStage === 0) {
        armR.rotation.x = -1.25 * swing;
        armR.rotation.z = -0.35 - 0.9 * swing;
        torso.rotation.y = -0.45 * swing;
      } else if (swingStage === 1) {
        armR.rotation.x = -1.45 * swing;
        armR.rotation.z = 0.45 * swing;
        torso.rotation.y = 0.45 * swing;
      } else {
        armR.rotation.x = -1.85 * swing;
        armR.rotation.z = -0.55 * swing;
        torso.rotation.y = -0.25 * swing;
      }
      // 剪刀張合剪輯動畫
      const snip = 0.08 + Math.abs(Math.cos(swingT * Math.PI * 1.5)) * 0.36;
      bladePivotA.rotation.z = snip;
      bladePivotB.rotation.z = -snip;
    } else {
      armR.rotation.x = stride * 0.65 - 0.18;
      armR.rotation.z = -0.08 - dashT * 0.25;
      torso.rotation.y = Math.sin(elapsed * 1.2) * 0.04;
      bladePivotA.rotation.z = 0.2 + Math.sin(elapsed * 2.4) * 0.03;
      bladePivotB.rotation.z = -0.2 - Math.sin(elapsed * 2.4) * 0.03;
    }
    if (shieldAura.visible) {
      shieldAura.rotation.y = -elapsed * 1.4;
      shieldRingMat.opacity = 0.42 + Math.sin(elapsed * 5.2) * 0.16;
    }
  };

  const materials = [matCoat, matCoatDark, matTrim, matPants, matBoot, matSkin, matHair, matSteel, matBrass, matBelt, matFilm, matVisor];
  return {
    group,
    update,
    materials,
    baseEmissiveIntensity: materials.map((m) => m.emissiveIntensity),
    swing: (stage: 0 | 1 | 2 = 0) => {
      swingStage = stage;
      swingT = 1;
    },
    triggerDash: () => {
      dashT = 1;
    },
    triggerHurt: () => {
      hurtT = 1;
    },
    setReelRatio: (r: number) => {
      reelRatio = Math.max(0, Math.min(1, r));
    },
    setBladeColor: (hex: number) => {
      matBladeGlow.color.setHex(hex);
      matBladeGlow.emissive.setHex(hex);
    },
    setUltReady: (ready: boolean) => {
      ultHalo.visible = ready;
    },
    setComboRingColor: (hex: number) => {
      comboRingMat.color.setHex(hex);
      arrowMat.color.setHex(hex);
    },
    setShieldActive: (active: boolean) => {
      shieldAura.visible = active;
    },
  };
}

function buildArticulatedArm(
  matUpper: THREE.Material,
  matLower: THREE.Material,
  matSkin: THREE.Material,
  matTrim: THREE.Material,
  side: number,
): THREE.Group {
  const arm = new THREE.Group();
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.09, 24, 18), matUpper);
  arm.add(shoulder);
  const upper = sculptedLimb(0.072, 0.064, 0.29, matUpper);
  upper.position.y = -0.15;
  arm.add(upper);
  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.066, 20, 14), matLower);
  elbow.position.y = -0.285;
  arm.add(elbow);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.012, 12, 28), matTrim);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.y = -0.3;
  arm.add(cuff);
  const fore = sculptedLimb(0.064, 0.054, 0.26, matLower);
  fore.position.y = -0.42;
  arm.add(fore);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.064, 20, 16), matSkin);
  hand.scale.set(0.88, 1.15, 0.96);
  hand.position.y = -0.57;
  arm.add(hand);
  void side;
  return arm;
}

type HelmetKind = 'cap' | 'helmet' | 'brim' | 'band' | 'hood' | 'dragon' | 'none' | 'visor' | 'headphones';

interface VariantSpec {
  uniform: number;
  vest: number;
  scale: number;
  bulk: number;
  helmet: HelmetKind;
  shield: boolean;
  weapon: 'none' | 'baton' | 'rifle' | 'shotgun' | 'gauntlets' | 'clapper' | 'dragonFists' | 'flamethrower' | 'sonicCannon' | 'twinDaggers';
  pads: boolean;
  coatTail: boolean;
  accent: number;
}

/** 假人體型、配色與高細節配件變體（對照 §9.10 圖鑑）。 */
const DUMMY_VARIANT: Record<EnemyKind, VariantSpec> = {
  sniper:    {uniform: 0x1e252e, vest: 0x141a20, scale: 1.0,  bulk: 0.96, helmet: 'hood',   shield: false, weapon: 'rifle',       pads: false, coatTail: false, accent: 0xff3b5c},
  patrol:    {uniform: 0x26384a, vest: 0x151e26, scale: 1.0,  bulk: 1.0,  helmet: 'cap',    shield: false, weapon: 'baton',       pads: false, coatTail: false, accent: 0x38bdf8},
  shield:    {uniform: 0x252e38, vest: 0x12181f, scale: 1.08, bulk: 1.1,  helmet: 'helmet', shield: true,  weapon: 'baton',       pads: true,  coatTail: false, accent: 0x94a3b8},
  normal:    {uniform: 0x2a3a4a, vest: 0x162028, scale: 1.0,  bulk: 1.0,  helmet: 'cap',    shield: false, weapon: 'baton',       pads: false, coatTail: false, accent: 0x7dd3fc},
  sheriff:   {uniform: 0x3d2b1f, vest: 0x20150e, scale: 1.07, bulk: 1.04, helmet: 'brim',   shield: false, weapon: 'shotgun',     pads: false, coatTail: false, accent: 0xfbbf24},
  heavy:     {uniform: 0x1e2228, vest: 0x101318, scale: 1.24, bulk: 1.22, helmet: 'helmet', shield: false, weapon: 'gauntlets',   pads: true,  coatTail: false, accent: 0xff4d6d},
  rehearsal: {uniform: 0x303b46, vest: 0x1c242b, scale: 0.98, bulk: 0.95, helmet: 'band',   shield: false, weapon: 'clapper',     pads: false, coatTail: false, accent: 0x38bdf8},
  pyro:      {uniform: 0x261a16, vest: 0x18100d, scale: 1.08, bulk: 1.12, helmet: 'visor',  shield: false, weapon: 'flamethrower', pads: true,  coatTail: false, accent: 0xf97316},
  director_drone: {uniform: 0x161d26, vest: 0x0f141a, scale: 1.0, bulk: 1.0, helmet: 'none', shield: false, weapon: 'none', pads: false, coatTail: false, accent: 0x38bdf8},
  stunt_car:      {uniform: 0xb91c1c, vest: 0x18181b, scale: 1.0, bulk: 1.0, helmet: 'helmet', shield: false, weapon: 'none', pads: false, coatTail: false, accent: 0xf59e0b},
  sound_engineer: {uniform: 0x221d38, vest: 0x131022, scale: 1.04, bulk: 1.02, helmet: 'headphones', shield: false, weapon: 'sonicCannon', pads: true, coatTail: false, accent: 0xc084fc},
  camera_mech:    {uniform: 0x18202c, vest: 0x0f172a, scale: 1.15, bulk: 1.2, helmet: 'none', shield: false, weapon: 'none', pads: true, coatTail: false, accent: 0x22d3ee},
  wire_assassin:  {uniform: 0x27131d, vest: 0x140a10, scale: 0.96, bulk: 0.88, helmet: 'band', shield: false, weapon: 'twinDaggers', pads: false, coatTail: true, accent: 0xfb7185},
  boom_operator:  {uniform: 0x1e1b4b, vest: 0x0f172a, scale: 1.18, bulk: 1.25, helmet: 'none', shield: false, weapon: 'none', pads: true, coatTail: false, accent: 0xa855f7},
  lighting_rig:   {uniform: 0x164e63, vest: 0x0f172a, scale: 1.05, bulk: 1.0, helmet: 'none', shield: false, weapon: 'none', pads: false, coatTail: false, accent: 0x67e8f9},
  boss:      {uniform: 0x3c1519, vest: 0x1e0b0d, scale: 1.34, bulk: 1.16, helmet: 'dragon', shield: false, weapon: 'dragonFists', pads: true,  coatTail: true,  accent: 0xfbbf24},
};

/** 片場敵人與 Boss「武指大師・龍哥」精細模型。 */
export function buildDummy(kind: EnemyKind): ActorHandle {
  if (kind === 'director_drone') return buildDirectorDrone();
  if (kind === 'stunt_car') return buildStuntCar();
  if (kind === 'camera_mech') return buildCameraMech();
  if (kind === 'boom_operator') return buildBoomTank();
  if (kind === 'lighting_rig') return buildLightingRig();

  const group = new THREE.Group();
  group.name = `dummy-${kind}`;
  const variant = DUMMY_VARIANT[kind];
  const bulk = variant.bulk;

  const bodyRoot = new THREE.Group();
  bodyRoot.scale.setScalar(variant.scale);
  group.add(bodyRoot);

  const matUniform = matPBR({color: variant.uniform, roughness: 0.78, metalness: 0.08});
  const matVest = matPBR({color: variant.vest, roughness: 0.72, metalness: 0.16});
  const matDark = matPBR({color: 0x11151c, roughness: 0.85, metalness: 0.08});
  const matCap = matPBR({color: 0x181f26, roughness: 0.72, metalness: 0.14});
  const matMetal = matPBR({color: 0x2a313b, roughness: 0.32, metalness: 0.85, envMapIntensity: 0.7});
  const matGold = matPBR({color: 0xe6b422, roughness: 0.28, metalness: 0.88, emissive: 0x6b4c00, emissiveIntensity: 0.2});
  const matSkin = matPBR({color: 0xbe9578, roughness: 0.68, metalness: 0});
  const matAccent = matPBR({
    color: variant.accent,
    roughness: 0.35,
    metalness: 0.3,
    emissive: variant.accent,
    emissiveIntensity: 0.65,
  });
  const mats = [matUniform, matVest, matDark, matCap, matMetal, matGold, matSkin, matAccent];

  // —— 軀幹 + 戰術背心 ——
  const torso = new THREE.Group();
  torso.position.y = HIP_Y;
  bodyRoot.add(torso);

  const chest = sculptedTorso(0.52 * bulk, 0.52, 0.3, matUniform);
  chest.position.y = 0.27;
  torso.add(chest);
  const vest = box(0.53 * bulk, 0.4, 0.31, matVest);
  vest.position.set(0, 0.25, 0.01);
  torso.add(vest);

  // 胸口專屬細節
  if (kind === 'heavy') {
    const core = cyl(0.09, 0.09, 0.06, matAccent, 14);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.3, 0.16);
    torso.add(core);
  } else if (kind === 'boss') {
    // 龍哥金色龍紋胸甲飾條
    const emblem = box(0.24, 0.22, 0.04, matGold);
    emblem.position.set(0, 0.28, 0.16);
    emblem.rotation.z = Math.PI / 4;
    torso.add(emblem);
    const collar = cyl(0.2, 0.23, 0.14, matUniform, 14);
    collar.position.set(0, 0.55, -0.02);
    // v0.4.0 龍哥金色龍角護肩飾翼
    for (const sx of [-1, 1]) {
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 20), matGold);
      crest.position.set(sx * 0.42 * bulk, 0.58, -0.02);
      crest.rotation.z = -sx * 0.65;
      torso.add(crest);
    }
    torso.add(collar);
  } else if (kind === 'rehearsal') {
    // 動作捕捉標記白點
    for (const [mx, my] of [[-0.14, 0.36], [0.14, 0.36], [0, 0.22]]) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), matAccent);
      dot.position.set(mx, my, 0.165);
      torso.add(dot);
    }
  } else if (kind === 'pyro') {
    // 煙火特技師：雙加壓紅銅火焰罐背包 + 警示條
    const matTank = matPBR({color: 0xb91c1c, roughness: 0.35, metalness: 0.65});
    for (const sx of [-0.11, 0.11]) {
      const tank = cyl(0.085, 0.085, 0.46, matTank, 12);
      tank.position.set(sx, 0.3, -0.22);
      const cap = cyl(0.04, 0.075, 0.07, matGold, 10);
      cap.position.set(sx, 0.56, -0.22);
      torso.add(tank, cap);
    }
    const gauge = box(0.24, 0.06, 0.06, matAccent);
    gauge.position.set(0, 0.34, 0.17);
    torso.add(gauge);
  } else if (kind === 'sheriff') {
    const scarf = box(0.32, 0.1, 0.32, matPBR({color: 0xa61c1c, roughness: 0.85}));
    scarf.position.set(0, 0.5, 0.01);
    torso.add(scarf);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), matGold);
    star.position.set(-0.14, 0.34, 0.17);
    torso.add(star);
  } else if (kind === 'sound_engineer') {
    // v0.4.0 音效干擾師：背掛式拋物面集音天線 + 紫青色能量護盾球罩
    const dishMount = box(0.26, 0.34, 0.12, matDark);
    dishMount.position.set(0, 0.3, -0.2);
    torso.add(dishMount);
  } else {
    // 警員反光條與胸章
    const stripe = box(0.46 * bulk, 0.035, 0.32, matAccent);
    stripe.position.set(0, 0.22, 0.01);
    torso.add(stripe);
  }

  // v0.4.0 音效干擾師集音碟與護盾罩 / Boss 浮空金冠
  let acousticDish: THREE.Group | null = null;
  let shieldBubble: THREE.Mesh | null = null;
  let bossCrown: THREE.Mesh | null = null;
  if (kind === 'wire_assassin') {
    // v0.5.0 威亞雙鋼絲吊索與背部快扣馬具
    const rigHarness = box(0.24, 0.28, 0.08, matMetal);
    rigHarness.position.set(0, 1.18, -0.17);
    torso.add(rigHarness);
    const wireMat = new THREE.MeshBasicMaterial({color: 0xe2e8f0, transparent: true, opacity: 0.65});
    for (const wx of [-0.1, 0.1]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 4.4, 6), wireMat);
      cable.position.set(wx, 3.4, -0.19);
      bodyRoot.add(cable);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 6, 12), matGold);
      ring.position.set(wx, 1.28, -0.2);
      torso.add(ring);
    }
  }
  if (kind === 'sound_engineer') {
    acousticDish = new THREE.Group();
    acousticDish.position.set(0, 0.55, -0.28);
    const dishBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.05, 0.12, 14, 1, true),
      matMetal,
    );
    dishBowl.rotation.x = Math.PI / 2;
    const emitter = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), matAccent);
    emitter.position.z = -0.06;
    acousticDish.add(dishBowl, emitter);
    torso.add(acousticDish);

    const bubbleMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.16,
      wireframe: true,
      depthWrite: false,
    });
    shieldBubble = new THREE.Mesh(new THREE.IcosahedronGeometry(0.76, 3), bubbleMat);
    shieldBubble.position.set(0, 0.28, 0);
    torso.add(shieldBubble);
  }
  if (kind === 'boss') {
    bossCrown = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.024, 18, 48), matGold);
    bossCrown.rotation.x = Math.PI / 2;
    bossCrown.position.set(0, 1.08, 0);
    torso.add(bossCrown);
  }

  // Boss 飄逸長風衣下襬
  let coatTail: THREE.Mesh | null = null;
  if (variant.coatTail) {
    coatTail = sculptedCoatTail(0.54 * bulk, 0.48, 0.065, matUniform);
    coatTail.position.set(0, -0.22, -0.14);
    torso.add(coatTail);
    const goldHem = box(0.55 * bulk, 0.035, 0.09, matGold);
    goldHem.position.set(0, -0.45, -0.14);
    torso.add(goldHem);
  }

  // —— 頭 + 專屬頭飾 ——
  const head = sculptedHead(0.16, matSkin);
  head.position.y = 0.72;
  torso.add(head);
  addHeadgear(torso, variant.helmet, matCap, matAccent, matGold, matMetal);

  // —— 護肩 ——
  if (variant.pads) {
    for (const sx of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.13 * bulk, 24, 18), kind === 'boss' ? matGold : matVest);
      pad.scale.set(1.15, 0.85, 1.1);
      pad.position.set(sx * 0.33 * bulk, 0.48, 0);
      torso.add(pad);
    }
  }

  // —— 雙臂（關節化） ——
  const makeEnemyArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.32 * bulk, 0.46, 0);
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.082 * bulk, 20, 14), matUniform);
    const upper = sculptedLimb(0.072 * bulk, 0.062 * bulk, 0.26, matUniform);
    upper.position.y = -0.14;
    const fore = sculptedLimb(0.062 * bulk, 0.052 * bulk, 0.24, matVest);
    fore.position.y = -0.37;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.058 * bulk, 18, 14), matSkin);
    hand.position.y = -0.5;
    arm.add(sh, upper, fore, hand);
    return arm;
  };
  const armL = makeEnemyArm(-1);
  const armR = makeEnemyArm(1);
  torso.add(armL, armR);

  // —— 專屬武器掛載至手部 ——
  if (variant.weapon === 'rifle') {
    const rifle = new THREE.Group();
    rifle.position.set(0, -0.34, 0.25);
    const barrel = cyl(0.022, 0.028, 0.88, matMetal, 10);
    barrel.rotation.x = Math.PI / 2;
    const stock = box(0.06, 0.1, 0.36, matDark);
    stock.position.z = -0.22;
    const scope = cyl(0.032, 0.032, 0.2, matMetal, 10);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.07, 0.04);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), matAccent);
    lens.position.set(0, 0.07, 0.15);
    rifle.add(barrel, stock, scope, lens);
    armR.add(rifle);
    armR.rotation.x = -0.55;
  } else if (variant.weapon === 'shotgun') {
    const sg = new THREE.Group();
    sg.position.set(0, -0.34, 0.22);
    const barrelL = cyl(0.022, 0.022, 0.56, matMetal, 8);
    barrelL.rotation.x = Math.PI / 2;
    barrelL.position.x = -0.02;
    const barrelR = cyl(0.022, 0.022, 0.56, matMetal, 8);
    barrelR.rotation.x = Math.PI / 2;
    barrelR.position.x = 0.02;
    const pump = box(0.07, 0.07, 0.22, matPBR({color: 0x5c3a21, roughness: 0.75}));
    pump.position.set(0, -0.03, 0.05);
    sg.add(barrelL, barrelR, pump);
    armR.add(sg);
    armR.rotation.x = -0.45;
  } else if (variant.weapon === 'flamethrower') {
    const flamer = new THREE.Group();
    flamer.position.set(0.04, -0.46, 0.26);
    const body = box(0.11, 0.14, 0.52, matMetal);
    const nozzle = cyl(0.032, 0.042, 0.28, matGold, 10);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.z = 0.34;
    const pilotFlame = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 8), matAccent);
    pilotFlame.rotation.x = Math.PI / 2;
    pilotFlame.position.z = 0.52;
    flamer.add(body, nozzle, pilotFlame);
    armR.add(flamer);
  } else if (variant.weapon === 'baton') {
    const baton = cyl(0.024, 0.028, 0.44, matDark, 8);
    baton.rotation.x = Math.PI / 2.6;
    baton.position.set(0, -0.46, 0.18);
    const tip = cyl(0.026, 0.026, 0.12, matAccent, 8);
    tip.rotation.x = Math.PI / 2.6;
    tip.position.set(0, -0.42, 0.34);
    armR.add(baton, tip);
  } else if (variant.weapon === 'gauntlets') {
    for (const arm of [armL, armR]) {
      const gaunt = box(0.22, 0.24, 0.24, matMetal);
      gaunt.position.set(0, -0.48, 0.04);
      const glow = box(0.24, 0.05, 0.26, matAccent);
      glow.position.set(0, -0.46, 0.04);
      arm.add(gaunt, glow);
    }
  } else if (variant.weapon === 'clapper') {
    const board = box(0.26, 0.22, 0.03, matDark);
    board.position.set(0, -0.46, 0.14);
    const topBar = box(0.27, 0.05, 0.035, matAccent);
    topBar.position.set(0, -0.34, 0.14);
    topBar.rotation.z = 0.2;
    armR.add(board, topBar);
  } else if (variant.weapon === 'dragonFists') {
    for (const arm of [armL, armR]) {
      const fist = new THREE.Mesh(new THREE.IcosahedronGeometry(0.145, 2), matGold);
      fist.position.set(0, -0.5, 0.05);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 16, 36), matAccent);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, -0.42, 0.05);
      arm.add(fist, ring);
    }
  } else if (variant.weapon === 'twinDaggers') {
    const matBlade = matPBR({color: 0xf1f5f9, roughness: 0.16, metalness: 0.94, emissive: 0xfb7185, emissiveIntensity: 0.45});
    const makeDagger = () => {
      const d = new THREE.Group();
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.16, 8), matDark);
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.44, 4), matBlade);
      blade.position.y = 0.28;
      d.add(hilt, blade);
      return d;
    };
    const rDag = makeDagger();
    rDag.position.set(0, -0.44, 0.14);
    rDag.rotation.x = Math.PI * 0.42;
    armR.add(rDag);
    const lDag = makeDagger();
    lDag.position.set(0, -0.44, 0.14);
    lDag.rotation.x = Math.PI * 0.42;
    armL.add(lDag);
  } else if (variant.weapon === 'sonicCannon') {
    const cannon = new THREE.Group();
    cannon.position.set(0, -0.44, 0.24);
    const body = box(0.12, 0.14, 0.42, matDark);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 14, 32), matAccent);
    ring1.position.z = 0.26;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 14, 32), matAccent);
    ring2.position.z = 0.36;
    cannon.add(body, ring1, ring2);
    armR.add(cannon);
    armR.rotation.x = -0.35;
  }

  // —— 鐵盾（掛載於左臂） ——
  if (variant.shield) {
    const shieldGroup = new THREE.Group();
    shieldGroup.position.set(-0.12, -0.26, 0.26);
    const plate = box(0.56, 0.92, 0.08, matMetal);
    const viewport = box(0.32, 0.14, 0.095, matPBR({color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.45, roughness: 0.15, metalness: 0.3}));
    viewport.position.y = 0.24;
    const ledBar = box(0.48, 0.045, 0.095, matAccent);
    ledBar.position.y = -0.25;
    shieldGroup.add(plate, viewport, ledBar);
    armL.add(shieldGroup);
  }

  // —— 雙腿（關節化） ——
  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.135 * bulk, HIP_Y, 0);
    const thigh = sculptedLimb(0.09 * bulk, 0.078 * bulk, 0.36, matDark);
    thigh.position.y = -0.19;
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.078 * bulk, 18, 14), matVest);
    knee.position.set(0, -0.38, 0.02);
    const shin = sculptedLimb(0.076 * bulk, 0.064 * bulk, 0.32, matDark);
    shin.position.y = -0.55;
    const boot = sculptedBoot(0.17 * bulk, 0.14, 0.25 * bulk, matDark, matMetal);
    boot.position.set(0, -0.76, 0.03);
    leg.add(thigh, knee, shin, boot);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  bodyRoot.add(legL, legR);

  enableShadows(bodyRoot);

  // —— 前搖警示（狙擊手為真實 3D 紅色雷射瞄準線；警長為扇形光面；其餘為警示菱晶） ——
  let telegraph: THREE.Object3D | undefined = undefined;
  if (kind === 'sniper') {
    const laser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 12.0, 6),
      new THREE.MeshBasicMaterial({color: 0xff2244, transparent: true, opacity: 0.85, depthWrite: false}),
    );
    laser.rotation.x = Math.PI / 2;
    laser.position.set(0.28, 1.24, 6.2);
    laser.visible = false;
    group.add(laser);
    telegraph = laser;
  } else if (kind === 'pyro') {
    const flameCone = new THREE.Mesh(
      new THREE.CircleGeometry(3.8, 16, -Math.PI / 2 - 0.35, 0.7),
      new THREE.MeshBasicMaterial({color: 0xf97316, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false}),
    );
    flameCone.rotation.x = -Math.PI / 2;
    flameCone.position.set(0, 0.04, 0.25);
    flameCone.visible = false;
    group.add(flameCone);
    telegraph = flameCone;
  } else if (kind === 'sheriff') {
    const cone = new THREE.Mesh(
      new THREE.CircleGeometry(4.5, 16, -Math.PI / 2 - 0.3, 0.6),
      new THREE.MeshBasicMaterial({color: 0xfbbf24, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false}),
    );
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0, 0.04, 0.2);
    cone.visible = false;
    group.add(cone);
    telegraph = cone;
  } else {
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshBasicMaterial({color: 0xff3344, transparent: true, opacity: 0.92}),
    );
    beacon.position.set(0, 2.05 * variant.scale, 0);
    beacon.visible = false;
    group.add(beacon);
    telegraph = beacon;
  }

  // —— 腳下狀態光環（定身／易碎／靜音／Boss NG 破防） ——
  const statusRing = new THREE.Mesh(
    new THREE.RingGeometry(0.45 * variant.scale, 0.56 * variant.scale, 24),
    new THREE.MeshBasicMaterial({color: 0x38bdf8, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false}),
  );
  statusRing.rotation.x = -Math.PI / 2;
  statusRing.position.y = 0.03;
  statusRing.visible = false;
  group.add(statusRing);

  // —— Boss 雙層動態武指法陣氣場 ——
  let aura: THREE.Group | undefined;
  if (kind === 'boss') {
    aura = new THREE.Group();
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.06, 36),
      new THREE.MeshBasicMaterial({color: 0xff3344, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false}),
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.03;
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.66, 6),
      new THREE.MeshBasicMaterial({color: 0xfbbf24, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false}),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.04;
    aura.add(outerRing, innerRing);
    aura.visible = false;
    group.add(aura);
  }

  // —— 3D 頭頂精簡血條（滿血隱藏，受傷時浮現；Boss 額外帶 NG 破防條） ——
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.15 * variant.scale, 0);
  hpBarGroup.visible = false;
  const barW = kind === 'boss' ? 1.4 : 0.72;
  const barBg = new THREE.Mesh(
    new THREE.PlaneGeometry(barW, 0.085),
    new THREE.MeshBasicMaterial({color: 0x090d14, transparent: true, opacity: 0.78, depthTest: false}),
  );
  const barFillMat = new THREE.MeshBasicMaterial({
    color: kind === 'boss' ? 0xf5d0fe : 0xef4444,
    depthTest: false,
  });
  const barFill = new THREE.Mesh(new THREE.PlaneGeometry(barW - 0.04, 0.055), barFillMat);
  barFill.position.z = 0.005;
  hpBarGroup.add(barBg, barFill);

  let staggerFill: THREE.Mesh | null = null;
  let staggerMat: THREE.MeshBasicMaterial | null = null;
  if (kind === 'boss') {
    staggerMat = new THREE.MeshBasicMaterial({color: 0xfbbf24, depthTest: false});
    staggerFill = new THREE.Mesh(new THREE.PlaneGeometry(barW - 0.04, 0.035), staggerMat);
    staggerFill.position.set(0, -0.065, 0.005);
    hpBarGroup.add(staggerFill);
  }
  group.add(hpBarGroup);

  const setHpBar = (hpRatio: number, staggerRatio = 0, staggered = false, cameraQuat?: THREE.Quaternion) => {
    const show = (hpRatio > 0 && hpRatio < 0.999) || (kind === 'boss' && hpRatio > 0);
    hpBarGroup.visible = show;
    if (!show) return;
    const clamped = Math.max(0.01, Math.min(1, hpRatio));
    barFill.scale.x = clamped;
    barFill.position.x = -((barW - 0.04) * (1 - clamped)) / 2;
    if (staggerFill && staggerMat) {
      const sr = staggered ? 1 : Math.max(0.01, Math.min(1, staggerRatio));
      staggerFill.scale.x = sr;
      staggerFill.position.x = -((barW - 0.04) * (1 - sr)) / 2;
      staggerMat.color.setHex(staggered ? 0x38bdf8 : 0xfbbf24);
    }
    if (cameraQuat) hpBarGroup.quaternion.copy(cameraQuat);
  };

  let walkPhase = Math.random() * Math.PI * 2;
  const update = (elapsed: number, delta: number, moveSpeed = 0) => {
    const moving = moveSpeed > 0.1;
    walkPhase += delta * (moving ? 7.0 : 1.5);
    const stride = moving ? Math.sin(walkPhase) * 0.48 : 0;
    legL.rotation.x = stride;
    legR.rotation.x = -stride;
    if (variant.weapon !== 'rifle' && variant.weapon !== 'shotgun') {
      armR.rotation.x = -stride * 0.65 - 0.15;
    }
    armL.rotation.x = stride * 0.55;
    if (coatTail) {
      coatTail.rotation.x = 0.14 + (moving ? 0.25 : 0) + Math.sin(elapsed * 3.5) * 0.06;
    }
    if (aura && aura.visible) {
      aura.children[0].rotation.z += delta * 0.9;
      aura.children[1].rotation.z -= delta * 1.6;
    }
    if (acousticDish) {
      acousticDish.rotation.z += delta * 3.2;
    }
    if (shieldBubble) {
      shieldBubble.rotation.y += delta * 1.4;
      const sc = 1 + Math.sin(elapsed * 4.5) * 0.05;
      shieldBubble.scale.setScalar(sc);
    }
    if (bossCrown) {
      bossCrown.rotation.z += delta * 1.8;
      bossCrown.position.y = 1.08 + Math.sin(elapsed * 3.2) * 0.05;
    }
    if (statusRing.visible) {
      statusRing.rotation.z += delta * 2.2;
    }
    bodyRoot.rotation.z = Math.sin(elapsed * 1.3 + group.id) * 0.025;
  };

  return {
    group,
    update,
    materials: mats,
    baseEmissiveIntensity: mats.map((m) => m.emissiveIntensity),
    aura,
    telegraph,
    statusRing,
    setHpBar,
  };
}

/** 依敵人變體加掛頭盔／警帽／寬簷帽／頭帶／兜帽／龍哥白金長髮。 */
function addHeadgear(
  torso: THREE.Group,
  helmet: HelmetKind,
  matCap: THREE.Material,
  matAccent: THREE.Material,
  matGold: THREE.Material,
  matMetal: THREE.Material,
): void {
  const hy = 0.72;
  if (helmet === 'cap') {
    const cap = cyl(0.17, 0.165, 0.1, matCap, 16);
    cap.position.y = hy + 0.1;
    const brim = box(0.22, 0.028, 0.13, matCap);
    brim.position.set(0, hy + 0.06, 0.15);
    const badge = box(0.045, 0.045, 0.02, matGold);
    badge.position.set(0, hy + 0.11, 0.165);
    torso.add(cap, brim, badge);
  } else if (helmet === 'helmet') {
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.185, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.58), matMetal);
    helm.position.y = hy + 0.06;
    const visor = box(0.27, 0.075, 0.16, matAccent);
    visor.position.set(0, hy + 0.02, 0.09);
    torso.add(helm, visor);
  } else if (helmet === 'brim') {
    const crown = cyl(0.14, 0.16, 0.13, matCap, 16);
    crown.position.y = hy + 0.11;
    const brim = cyl(0.26, 0.26, 0.028, matCap, 18);
    brim.position.y = hy + 0.06;
    const band = cyl(0.165, 0.165, 0.032, matGold, 16);
    band.position.y = hy + 0.08;
    torso.add(crown, brim, band);
  } else if (helmet === 'band') {
    const band = cyl(0.168, 0.168, 0.06, matAccent, 16);
    band.position.y = hy + 0.04;
    torso.add(band);
  } else if (helmet === 'hood') {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.195, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.72), matCap);
    hood.position.set(0, hy + 0.04, -0.02);
    const eye = cyl(0.036, 0.036, 0.06, matAccent, 10);
    eye.rotation.x = Math.PI / 2;
    eye.position.set(0.055, hy + 0.01, 0.15);
    torso.add(hood, eye);
  } else if (helmet === 'dragon') {
    const matWhiteHair = matPBR({color: 0xe6edf5, roughness: 0.65, metalness: 0.12});
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.185, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.6), matWhiteHair);
    hair.position.set(0, hy + 0.05, -0.02);
    const band = cyl(0.172, 0.172, 0.05, matGold, 16);
    band.position.y = hy + 0.05;
    const ribbonL = box(0.04, 0.34, 0.02, matAccent);
    ribbonL.position.set(-0.06, hy - 0.08, -0.2);
    ribbonL.rotation.x = 0.45;
    const ribbonR = box(0.04, 0.3, 0.02, matAccent);
    ribbonR.position.set(0.06, hy - 0.06, -0.2);
    ribbonR.rotation.x = 0.35;
    torso.add(hair, band, ribbonL, ribbonR);
  } else if (helmet === 'visor') {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.185, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.65), matMetal);
    shell.position.y = hy + 0.04;
    const shieldGlass = box(0.25, 0.11, 0.14, matAccent);
    shieldGlass.position.set(0, hy + 0.01, 0.1);
    torso.add(shell, shieldGlass);
  } else if (helmet === 'headphones') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 16, 36, Math.PI), matCap);
    band.position.set(0, hy + 0.03, 0);
    const cupL = cyl(0.085, 0.085, 0.06, matAccent, 12);
    cupL.rotation.z = Math.PI / 2;
    cupL.position.set(-0.185, hy, 0);
    const cupR = cyl(0.085, 0.085, 0.06, matAccent, 12);
    cupR.rotation.z = Math.PI / 2;
    cupR.position.set(0.185, hy, 0);
    torso.add(band, cupL, cupR);
  }
}

/** v0.2.0 全息影分身模型：完整青色全息剪輯師人形（附膠片巨剪與底座光環）。 */
export function buildCloneActor(): {group: THREE.Group; mat: THREE.MeshStandardMaterial; update: (elapsed: number, delta: number) => void} {
  const group = new THREE.Group();
  const mat = matPBR({
    color: 0x2dd4bf,
    emissive: 0x14b8a6,
    emissiveIntensity: 0.7,
    roughness: 0.3,
    metalness: 0.2,
    transparent: true,
    opacity: 0.58,
  });

  const torso = sculptedTorso(0.48, 0.54, 0.28, mat);
  torso.position.y = 1.1;
  const coat = sculptedCoatTail(0.44, 0.38, 0.14, mat);
  coat.position.set(0, 0.72, -0.06);
  const head = sculptedHead(0.155, mat);
  head.position.y = 1.56;
  const armL = box(0.12, 0.46, 0.13, mat);
  armL.position.set(-0.3, 1.05, 0);
  const armR = box(0.12, 0.46, 0.13, mat);
  armR.position.set(0.3, 1.08, 0.12);
  armR.rotation.x = -0.6;
  const blade = box(0.04, 0.5, 0.02, mat);
  blade.position.set(0.3, 1.06, 0.42);
  blade.rotation.x = Math.PI / 2;
  const legL = box(0.14, 0.58, 0.16, mat);
  legL.position.set(-0.12, 0.3, 0);
  const legR = box(0.14, 0.58, 0.16, mat);
  legR.position.set(0.12, 0.3, 0);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.44, 24),
    new THREE.MeshBasicMaterial({color: 0x5eead4, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false}),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;

  group.add(torso, coat, head, armL, armR, blade, legL, legR, ring);
  const update = (elapsed: number, _delta: number) => {
    armR.rotation.x = -0.6 + Math.sin(elapsed * 8) * 0.45;
    ring.rotation.z = elapsed * 2.5;
  };
  return {group, mat, update};
}

/** v0.2.0 畫中畫精細 3D 模型（港式紅白雙層巴士／港式摺凳／紅色石油氣罐）。 */
export function buildPipModel(prefabId: string): THREE.Group {
  const group = new THREE.Group();

  if (prefabId === 'bus') {
    const matRed = matPBR({color: 0xb91c1c, roughness: 0.42, metalness: 0.25});
    const matCream = matPBR({color: 0xf1ece1, roughness: 0.48, metalness: 0.12});
    const matGlass = matPBR({color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.6});
    const matTire = matPBR({color: 0x111317, roughness: 0.9, metalness: 0.05});
    const matHeadlight = matPBR({color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 1.5});

    // 下層紅車身 + 上層奶白車身
    const lower = box(1.25, 0.62, 2.75, matRed);
    lower.position.y = 0.52;
    const upper = box(1.22, 0.64, 2.7, matCream);
    upper.position.y = 1.15;
    const roofAc = box(0.75, 0.14, 1.35, matCream);
    roofAc.position.y = 1.54;
    // 雙層發光車窗帶
    const winLow = box(1.28, 0.24, 2.35, matGlass);
    winLow.position.y = 0.62;
    const winUp = box(1.25, 0.28, 2.45, matGlass);
    winUp.position.y = 1.22;
    // 路線牌「999」
    const routeTex = neonSignTex('999', '#fbbf24');
    const routeSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.65, 0.22),
      new THREE.MeshBasicMaterial({map: routeTex}),
    );
    routeSign.position.set(0, 0.92, 1.38);
    // 雙頭燈
    for (const sx of [-0.42, 0.42]) {
      const lamp = cyl(0.08, 0.08, 0.06, matHeadlight, 10);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(sx, 0.36, 1.38);
      group.add(lamp);
    }
    // 四輪
    for (const sx of [-0.62, 0.62]) {
      for (const sz of [-0.85, 0.85]) {
        const wheel = sculptedWheel(0.24, 0.16, matTire, matCream, matRed);
        wheel.position.set(sx, 0.24, sz);
        group.add(wheel);
      }
    }
    group.add(lower, upper, roofAc, winLow, winUp, routeSign);
  } else if (prefabId === 'barrel') {
    const matRed = matPBR({color: 0xdc2626, roughness: 0.38, metalness: 0.45});
    const matBand = matPBR({color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.4, roughness: 0.5});
    const matSteel = matPBR({color: 0xcbd5e1, roughness: 0.3, metalness: 0.85});
    const matSpark = matPBR({color: 0xfef08a, emissive: 0xf97316, emissiveIntensity: 1.8});

    const tank = cyl(0.28, 0.28, 0.72, matRed, 18);
    tank.position.y = 0.42;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), matRed);
    dome.position.y = 0.78;
    const band = cyl(0.288, 0.288, 0.12, matBand, 18);
    band.position.y = 0.48;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 8, 16), matSteel);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.04;
    const valve = cyl(0.03, 0.03, 0.16, matSteel, 8);
    valve.position.y = 1.05;
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), matSpark);
    spark.position.y = 1.18;
    group.add(tank, dome, band, collar, valve, spark);
  } else {
    // 港式摺凳（金屬 X 架 + 紅漆圓/方座面）
    const matSeat = matPBR({color: 0xc22b2b, roughness: 0.4, metalness: 0.15});
    const matChrome = matPBR({color: 0xdbe3ec, roughness: 0.22, metalness: 0.9});
    const seat = box(0.48, 0.06, 0.46, matSeat);
    seat.position.y = 0.5;
    for (const sz of [-0.18, 0.18]) {
      const legA = cyl(0.02, 0.02, 0.62, matChrome, 8);
      legA.position.set(0, 0.25, sz);
      legA.rotation.z = 0.48;
      const legB = cyl(0.02, 0.02, 0.62, matChrome, 8);
      legB.position.set(0, 0.25, sz);
      legB.rotation.z = -0.48;
      group.add(legA, legB);
    }
    group.add(seat);
  }

  enableShadows(group);
  return group;
}


/** v0.3.0 空拍機鏡頭（非人形四軸懸浮電影跟拍機 + 高速旋轉槳葉 + 雲台紅點錄影燈）。 */
function buildDirectorDrone(): ActorHandle {
  const group = new THREE.Group();
  group.name = 'dummy-director_drone';

  const matBody = matPBR({color: 0x161d26, roughness: 0.35, metalness: 0.72});
  const matGlass = matPBR({color: 0x38bdf8, roughness: 0.15, metalness: 0.35, emissive: 0x0284c7, emissiveIntensity: 0.7});
  const matRec = matPBR({color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5, roughness: 0.2});
  const matRotor = matPBR({color: 0x94a3b8, roughness: 0.3, metalness: 0.4, transparent: true, opacity: 0.5});
  const mats = [matBody, matGlass, matRec, matRotor];

  const hoverRoot = new THREE.Group();
  hoverRoot.position.y = 1.45;
  group.add(hoverRoot);

  // 中央碳纖機身
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.26, 32, 22), matBody);
  core.scale.set(1.2, 0.65, 1.3);
  hoverRoot.add(core);

  // 下掛電影鏡頭雲台
  const gimbal = box(0.18, 0.16, 0.24, matBody);
  gimbal.position.set(0, -0.2, 0.12);
  const lens = sculptedLensBarrel(0.078, 0.16, matBody, matGlass, matRec);
  lens.position.set(0, -0.2, 0.22);
  const recLed = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), matRec);
  recLed.position.set(0.07, -0.14, 0.24);
  hoverRoot.add(gimbal, lens, recLed);

  // 四軸旋翼臂與高速轉盤
  const rotors: THREE.Object3D[] = [];
  for (const [ax, az] of [[-0.42, -0.38], [0.42, -0.38], [-0.42, 0.38], [0.42, 0.38]]) {
    const arm = box(0.05, 0.04, 0.52, matBody);
    arm.position.set(ax * 0.55, 0.04, az * 0.55);
    arm.rotation.y = Math.atan2(ax, az);
    const hub = cyl(0.04, 0.04, 0.07, matBody, 10);
    hub.position.set(ax, 0.08, az);
    const disc = new THREE.Group();
    disc.position.set(ax, 0.12, az);
    const blade1 = box(0.36, 0.012, 0.045, matRotor);
    const blade2 = box(0.045, 0.012, 0.36, matRotor);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.014, 14, 36), matGlass);
    ring.rotation.x = Math.PI / 2;
    disc.add(blade1, blade2, ring);
    hoverRoot.add(arm, hub, disc);
    rotors.push(disc);
  }

  // 頭頂血條與地面光環
  const hpGroup = new THREE.Group();
  hpGroup.position.set(0, 2.05, 0);
  const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.08), new THREE.MeshBasicMaterial({color: 0x090f14, transparent: true, opacity: 0.78, side: THREE.DoubleSide}));
  const hpFillMat = new THREE.MeshBasicMaterial({color: 0x38bdf8, side: THREE.DoubleSide});
  const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(0.71, 0.05), hpFillMat);
  hpFill.position.z = 0.005;
  hpGroup.add(hpBg, hpFill);
  hpGroup.visible = false;
  group.add(hpGroup);

  const statusRingMat = new THREE.MeshBasicMaterial({color: 0x38bdf8, transparent: true, opacity: 0.35, side: THREE.DoubleSide});
  const statusRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 24), statusRingMat);
  statusRing.rotation.x = -Math.PI / 2;
  statusRing.position.y = 0.02;
  group.add(statusRing);

  const telegraphMat = new THREE.MeshBasicMaterial({color: 0xef4444, transparent: true, opacity: 0.55, side: THREE.DoubleSide});
  const telegraph = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.56, 24), telegraphMat);
  telegraph.rotation.x = -Math.PI / 2;
  telegraph.position.y = 0.03;
  telegraph.visible = false;
  group.add(telegraph);

  enableShadows(group);

  const update = (elapsed: number, delta: number) => {
    hoverRoot.position.y = 1.42 + Math.sin(elapsed * 4.5) * 0.12;
    hoverRoot.rotation.z = Math.sin(elapsed * 2.4) * 0.08;
    for (let i = 0; i < rotors.length; i++) {
      rotors[i].rotation.y += (i % 2 === 0 ? 22 : -22) * delta;
    }
    recLed.visible = Math.floor(elapsed * 4) % 2 === 0;
  };

  const setHpBar = (ratio: number, _s?: number, _staggered?: boolean, camQuat?: THREE.Quaternion) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    hpGroup.visible = clamped > 0 && clamped < 0.999;
    if (hpGroup.visible && camQuat) {
      hpGroup.quaternion.copy(camQuat);
      hpFill.scale.x = Math.max(0.001, clamped);
      hpFill.position.x = -(1 - clamped) * 0.355;
    }
  };

  return {
    group,
    materials: mats,
    baseEmissiveIntensity: mats.map((m) => m.emissiveIntensity),
    update,
    setHpBar,
    telegraph,
    statusRing,
  };
}

/** v0.3.0 港式片場盒飯 3D 模型（鋁盒便當 + 紅橡筋 + 翠綠回血十字微光）。 */
export function buildLunchboxModel(): THREE.Group {
  const g = new THREE.Group();
  const matFoil = matPBR({color: 0xdbe3ea, roughness: 0.28, metalness: 0.85});
  const matBand = matPBR({color: 0xef4444, roughness: 0.5});
  const matCross = matPBR({color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 1.15, roughness: 0.25});

  const tray = box(0.42, 0.14, 0.3, matFoil);
  const lid = box(0.44, 0.04, 0.32, matFoil);
  lid.position.y = 0.085;
  const band = box(0.05, 0.18, 0.33, matBand);
  const crossH = box(0.14, 0.015, 0.04, matCross);
  crossH.position.set(0.08, 0.11, 0);
  const crossV = box(0.04, 0.015, 0.14, matCross);
  crossV.position.set(0.08, 0.11, 0);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.36, 20),
    new THREE.MeshBasicMaterial({color: 0x34d399, transparent: true, opacity: 0.55, side: THREE.DoubleSide}),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.28;
  g.add(tray, lid, band, crossH, crossV, ring);
  return g;
}


/** v0.4.0 特技飛車手（非人形特技重機＋俯身車手：雙旋轉輪胎、猩紅整流罩、琥珀頭燈光錐、雙排氣管火焰）。 */
function buildStuntCar(): ActorHandle {
  const group = new THREE.Group();
  group.name = 'dummy-stunt_car';

  const matFairing = matPBR({color: 0xb91c1c, roughness: 0.3, metalness: 0.55});
  const matChassis = matPBR({color: 0x18181b, roughness: 0.6, metalness: 0.5});
  const matChrome = matPBR({color: 0xdbe3ec, roughness: 0.22, metalness: 0.9});
  const matTire = matPBR({color: 0x0f1115, roughness: 0.9, metalness: 0.05});
  const matGold = matPBR({color: 0xf59e0b, roughness: 0.3, metalness: 0.8, emissive: 0xd97706, emissiveIntensity: 0.45});
  const matLamp = matPBR({color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.6});
  const matFlame = matPBR({color: 0xf97316, emissive: 0xf97316, emissiveIntensity: 1.5, transparent: true, opacity: 0.85});
  const mats = [matFairing, matChassis, matChrome, matTire, matGold, matLamp, matFlame];

  const bikeRoot = new THREE.Group();
  group.add(bikeRoot);

  // 前後輪胎（含輪框與旋轉軸）
  const makeWheel = (zPos: number) => {
    const w = sculptedWheel(0.32, 0.16, matTire, matChrome, matGold);
    w.position.set(0, 0.32, zPos);
    return w;
  };
  const wheelF = makeWheel(0.76);
  const wheelR = makeWheel(-0.74);
  bikeRoot.add(wheelF, wheelR);

  // 車架、猩紅流線整流罩與油箱
  const chassis = box(0.32, 0.28, 1.35, matChassis);
  chassis.position.set(0, 0.48, 0);
  const fairing = box(0.42, 0.36, 0.78, matFairing);
  fairing.position.set(0, 0.68, 0.36);
  fairing.rotation.x = 0.24;
  const tank = box(0.34, 0.22, 0.52, matFairing);
  tank.position.set(0, 0.76, -0.05);
  const stripe = box(0.08, 0.24, 0.82, matGold);
  stripe.position.set(0, 0.78, 0.2);

  // 前叉與把手
  const fork = cyl(0.035, 0.035, 0.72, matChrome, 8);
  fork.position.set(0, 0.62, 0.64);
  fork.rotation.x = -0.4;
  const handlebar = cyl(0.025, 0.025, 0.66, matChrome, 8);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 0.96, 0.44);

  // 琥珀頭燈與前方光錐
  const headlight = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), matLamp);
  headlight.position.set(0, 0.76, 0.78);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.2, 12, 1, true), beamMat);
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.68, 1.9);

  // 雙鉻排氣管與跳動火焰尾焰
  const exhaustL = cyl(0.04, 0.05, 0.56, matChrome, 8);
  exhaustL.rotation.x = Math.PI / 2 + 0.14;
  exhaustL.position.set(-0.22, 0.48, -0.78);
  const exhaustR = cyl(0.04, 0.05, 0.56, matChrome, 8);
  exhaustR.rotation.x = Math.PI / 2 + 0.14;
  exhaustR.position.set(0.22, 0.48, -0.78);
  const flameL = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.3, 20), matFlame);
  flameL.rotation.x = -Math.PI / 2;
  flameL.position.set(-0.22, 0.52, -1.16);
  const flameR = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.3, 20), matFlame);
  flameR.rotation.x = -Math.PI / 2;
  flameR.position.set(0.22, 0.52, -1.16);

  // 俯身特技車手（皮衣 + 全罩安全帽）
  const riderTorso = sculptedTorso(0.38, 0.46, 0.24, matChassis);
  riderTorso.position.set(0, 1.08, -0.18);
  riderTorso.rotation.x = 0.58;
  const riderHead = new THREE.Mesh(new THREE.SphereGeometry(0.155, 32, 24), matFairing);
  riderHead.position.set(0, 1.34, 0.06);
  const riderVisor = box(0.22, 0.08, 0.12, matGold);
  riderVisor.position.set(0, 1.34, 0.15);

  bikeRoot.add(
    chassis,
    fairing,
    tank,
    stripe,
    fork,
    handlebar,
    headlight,
    beam,
    exhaustL,
    exhaustR,
    flameL,
    flameR,
    riderTorso,
    riderHead,
    riderVisor,
  );

  // 頭頂血條、狀態光環與衝撞警示帶
  const hpGroup = new THREE.Group();
  hpGroup.position.set(0, 1.95, 0);
  const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.085), new THREE.MeshBasicMaterial({color: 0x090f14, transparent: true, opacity: 0.78, side: THREE.DoubleSide}));
  const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(0.81, 0.055), new THREE.MeshBasicMaterial({color: 0xf59e0b, side: THREE.DoubleSide}));
  hpFill.position.z = 0.005;
  hpGroup.add(hpBg, hpFill);
  hpGroup.visible = false;
  group.add(hpGroup);

  const statusRing = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.78, 24),
    new THREE.MeshBasicMaterial({color: 0xf59e0b, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false}),
  );
  statusRing.rotation.x = -Math.PI / 2;
  statusRing.position.y = 0.03;
  statusRing.visible = false;
  group.add(statusRing);

  const telegraph = new THREE.Mesh(
    new THREE.PlaneGeometry(0.65, 4.2),
    new THREE.MeshBasicMaterial({color: 0xef4444, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false}),
  );
  telegraph.rotation.x = -Math.PI / 2;
  telegraph.position.set(0, 0.035, 2.3);
  telegraph.visible = false;
  group.add(telegraph);

  enableShadows(bikeRoot);

  const update = (elapsed: number, delta: number, moveSpeed = 0) => {
    const spin = delta * (4 + moveSpeed * 3.8);
    wheelF.rotation.x += spin;
    wheelR.rotation.x += spin;
    const fScale = 0.8 + Math.abs(Math.sin(elapsed * 24)) * 0.65;
    flameL.scale.set(1, fScale, 1);
    flameR.scale.set(1, fScale, 1);
    bikeRoot.rotation.z = Math.sin(elapsed * 4.2) * (moveSpeed > 0.5 ? 0.14 : 0.03);
    if (statusRing.visible) statusRing.rotation.z += delta * 2.4;
  };

  const setHpBar = (ratio: number, _s?: number, _staggered?: boolean, camQuat?: THREE.Quaternion) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    hpGroup.visible = clamped > 0 && clamped < 0.999;
    if (hpGroup.visible && camQuat) {
      hpGroup.quaternion.copy(camQuat);
      hpFill.scale.x = Math.max(0.001, clamped);
      hpFill.position.x = -(1 - clamped) * 0.405;
    }
  };

  return {
    group,
    materials: mats,
    baseEmissiveIntensity: mats.map((m) => m.emissiveIntensity),
    update,
    setHpBar,
    telegraph,
    statusRing,
  };
}


/** v0.5.0 IMAX 攝影機甲（專屬雙足非人形重裝機甲：液壓雙腿、雙鏡頭裝甲機身、旋轉 70mm 雙肩膠捲鼓、雙束青金雷射砲）。 */
function buildCameraMech(): ActorHandle {
  const group = new THREE.Group();
  group.name = 'dummy-camera_mech';

  const matArmor = matPBR({color: 0x1e293b, roughness: 0.36, metalness: 0.78});
  const matDark = matPBR({color: 0x0f172a, roughness: 0.65, metalness: 0.55});
  const matBrass = matPBR({color: 0xf59e0b, roughness: 0.28, metalness: 0.88, emissive: 0x78350f, emissiveIntensity: 0.25});
  const matLens = matPBR({color: 0x22d3ee, roughness: 0.12, metalness: 0.9, emissive: 0x06b6d4, emissiveIntensity: 1.55});
  const matRec = matPBR({color: 0xff2a55, emissive: 0xff2a55, emissiveIntensity: 1.8});
  const matSteel = matPBR({color: 0x94a3b8, roughness: 0.25, metalness: 0.9});
  const mats = [matArmor, matDark, matBrass, matLens, matRec, matSteel];

  const root = new THREE.Group();
  group.add(root);

  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.34, 0.78, 0);
    const hip = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 12), matSteel);
    hip.rotation.z = Math.PI / 2;
    const thigh = box(0.18, 0.42, 0.22, matArmor);
    thigh.position.set(0, -0.22, 0.04);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), matBrass);
    knee.position.set(0, -0.44, 0.06);
    const shin = box(0.16, 0.38, 0.2, matDark);
    shin.position.set(0, -0.62, -0.02);
    const foot = box(0.24, 0.12, 0.38, matArmor);
    foot.position.set(0, -0.74, 0.05);
    leg.add(hip, thigh, knee, shin, foot);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  root.add(leftLeg, rightLeg);

  const pelvis = box(0.76, 0.2, 0.42, matDark);
  pelvis.position.set(0, 0.84, 0);
  root.add(pelvis);

  const chassis = new THREE.Group();
  chassis.position.set(0, 1.32, 0);
  const bodyBox = box(0.84, 0.68, 0.64, matArmor);
  chassis.add(bodyBox);

  for (const lx of [-0.2, 0.2]) {
    const lensUnit = sculptedLensBarrel(0.145, 0.26, matDark, matLens, matBrass);
    lensUnit.position.set(lx, 0.04, 0.3);
    chassis.add(lensUnit);
  }

  const topRig = box(0.42, 0.14, 0.26, matDark);
  topRig.position.set(0, 0.4, 0.04);
  const recLed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), matRec);
  recLed.position.set(0.14, 0.42, 0.18);
  chassis.add(topRig, recLed);

  const makeReelDrum = (side: number) => {
    const drum = sculptedFilmReel(0.33, 0.12, matSteel, matBrass, matDark);
    drum.rotation.y = Math.PI / 2;
    drum.position.set(side * 0.56, 0.32, -0.06);
    return drum;
  };
  const leftDrum = makeReelDrum(-1);
  const rightDrum = makeReelDrum(1);
  chassis.add(leftDrum, rightDrum);

  for (const side of [-1, 1]) {
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.58, 10), matSteel);
    gun.rotation.x = Math.PI / 2;
    gun.position.set(side * 0.52, -0.1, 0.26);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), matLens);
    muzzle.position.set(side * 0.52, -0.1, 0.56);
    chassis.add(gun, muzzle);
  }
  root.add(chassis);

  const telegraph = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({color: 0x22d3ee, transparent: true, opacity: 0.65});
  for (const side of [-0.2, 0.2]) {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 7.6, 8), beamMat);
    beam.rotation.x = Math.PI / 2;
    beam.position.set(side, 1.32, 4.2);
    telegraph.add(beam);
  }
  telegraph.visible = false;
  group.add(telegraph);

  enableShadows(root);

  let walkPhase = 0;
  const update = (elapsed: number, delta: number, moveSpeed = 0) => {
    leftDrum.rotation.x += delta * 2.8;
    rightDrum.rotation.x -= delta * 2.8;
    matRec.emissiveIntensity = 1.0 + Math.sin(elapsed * 8) * 0.8;
    if (moveSpeed > 0.1) {
      walkPhase += delta * (4.2 + moveSpeed * 0.6);
      leftLeg.rotation.x = Math.sin(walkPhase) * 0.42;
      rightLeg.rotation.x = -Math.sin(walkPhase) * 0.42;
      chassis.position.y = 1.32 + Math.abs(Math.sin(walkPhase)) * 0.06;
    } else {
      leftLeg.rotation.x *= 0.85;
      rightLeg.rotation.x *= 0.85;
      chassis.position.y = 1.32 + Math.sin(elapsed * 2.2) * 0.025;
    }
    if (telegraph.visible) {
      beamMat.opacity = 0.45 + Math.sin(elapsed * 24) * 0.3;
    }
  };

  return {
    group,
    update,
    materials: mats,
    baseEmissiveIntensity: mats.map((m) => m.emissiveIntensity),
    telegraph,
  };
}

/** v0.6.0 專屬非人形 3D 模型：杜比收音履帶砲車（boom_operator） */
function buildBoomTank(): ActorHandle {
  const group = new THREE.Group();
  group.name = 'dummy-boom_operator';
  const root = new THREE.Group();
  group.add(root);

  const matHull = matPBR({color: 0x181c2e, roughness: 0.42, metalness: 0.78});
  const matTread = matPBR({color: 0x0f172a, roughness: 0.82, metalness: 0.25});
  const matBrass = matPBR({color: 0xd9a520, roughness: 0.3, metalness: 0.86});
  const matSub = matPBR({color: 0xa855f7, emissive: 0xa855f7, emissiveIntensity: 1.35});
  const matFuzz = matPBR({color: 0x94a3b8, roughness: 0.92, metalness: 0.08});
  const mats: THREE.MeshStandardMaterial[] = [matHull, matTread, matBrass, matSub, matFuzz];

  // 左右雙履帶底盤 + 驅動輪
  const wheels: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const tread = box(0.24, 0.32, 1.18, matTread);
    tread.position.set(side * 0.46, 0.2, 0);
    root.add(tread);
    for (const wz of [-0.42, 0, 0.42]) {
      const wheel = sculptedWheel(0.15, 0.28, matTread, matHull, matBrass);
      wheel.position.set(side * 0.46, 0.18, wz);
      root.add(wheel);
      wheels.push(wheel);
    }
  }

  // 重型混音砲車車體
  const chassis = new THREE.Group();
  chassis.position.y = 0.56;
  const hull = box(0.86, 0.48, 0.98, matHull);
  const topDeck = box(0.72, 0.16, 0.78, matHull);
  topDeck.position.y = 0.3;
  chassis.add(hull, topDeck);

  // 前方雙脈衝超低音單體（Subwoofer Cones + 霓虹紫環）
  const subRings: THREE.Object3D[] = [];
  for (const side of [-0.22, 0.22]) {
    const speaker = sculptedSpeakerCone(0.18, matHull, matTread, matSub);
    speaker.position.set(side, 0.02, 0.49);
    chassis.add(speaker);
    subRings.push(speaker);
  }

  // 車頂關節化高空收音吊桿 + Zeppelin 防風罩麥克風
  const boomArm = new THREE.Group();
  boomArm.position.set(0, 0.42, -0.1);
  const mast = cyl(0.045, 0.055, 0.65, matBrass, 10);
  mast.position.y = 0.32;
  const pole = cyl(0.028, 0.032, 1.35, matHull, 10);
  pole.rotation.x = 0.92;
  pole.position.set(0, 0.88, 0.48);
  const blimp = cyl(0.11, 0.11, 0.48, matFuzz, 14);
  blimp.rotation.x = Math.PI / 2;
  blimp.position.set(0, 1.24, 1.06);
  const micRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 6, 16), matSub);
  micRing.position.set(0, 1.24, 1.06);
  boomArm.add(mast, pole, blimp, micRing);
  chassis.add(boomArm);
  root.add(chassis);

  const telegraph = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({color: 0xa855f7, transparent: true, opacity: 0.65, side: THREE.DoubleSide});
  const warnRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.05, 24), ringMat);
  warnRing.rotation.x = -Math.PI / 2;
  warnRing.position.y = 0.06;
  telegraph.add(warnRing);
  telegraph.visible = false;
  group.add(telegraph);

  enableShadows(root);

  const update = (elapsed: number, delta: number, moveSpeed = 0) => {
    const pulse = 1 + Math.sin(elapsed * 9) * 0.14;
    for (const r of subRings) r.scale.setScalar(pulse);
    matSub.emissiveIntensity = 1.1 + Math.sin(elapsed * 9) * 0.55;
    boomArm.rotation.y = Math.sin(elapsed * 1.9) * 0.35;
    chassis.position.y = 0.56 + Math.sin(elapsed * 7) * (moveSpeed > 0.1 ? 0.03 : 0.012);
    if (moveSpeed > 0.1) {
      for (const w of wheels) w.rotation.x += delta * moveSpeed * 2.6;
    }
    if (telegraph.visible) {
      warnRing.scale.setScalar(1 + Math.sin(elapsed * 18) * 0.16);
    }
  };

  return {
    group,
    update,
    materials: mats,
    baseEmissiveIntensity: mats.map((m) => m.emissiveIntensity),
    telegraph,
  };
}

/** v0.6.0 專屬非人形 3D 模型：懸浮三聯燈架陣列（lighting_rig） */
function buildLightingRig(): ActorHandle {
  const group = new THREE.Group();
  group.name = 'dummy-lighting_rig';
  const root = new THREE.Group();
  root.position.y = 1.48;
  group.add(root);

  const matTruss = matPBR({color: 0x1e293b, roughness: 0.35, metalness: 0.85});
  const matCore = matPBR({color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 1.6});
  const matLens = matPBR({color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 1.75});
  const mats: THREE.MeshStandardMaterial[] = [matTruss, matCore, matLens];

  // 懸浮三角桁架環
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.055, 18, 48), matTruss);
  halo.rotation.x = Math.PI / 2;
  root.add(halo);

  // 旋轉稜鏡核心
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 2), matCore);
  root.add(core);

  // 三聯菲涅爾聚光燈艙 + 體積光錐
  const podsGroup = new THREE.Group();
  const coneMat = new THREE.MeshBasicMaterial({color: 0x67e8f9, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false});
  for (let i = 0; i < 3; i += 1) {
    const angle = (i * Math.PI * 2) / 3;
    const pod = new THREE.Group();
    pod.position.set(Math.cos(angle) * 0.58, -0.08, Math.sin(angle) * 0.58);
    pod.rotation.y = -angle + Math.PI / 2;
    const lamp = sculptedFresnelLamp(0.13, 0.26, matTruss, matLens, matCore);
    lamp.rotation.x = 0.45;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.1, 28, 1, true), coneMat);
    cone.rotation.x = -Math.PI / 2.6;
    cone.position.set(0, -0.42, 0.42);
    pod.add(lamp, cone);
    podsGroup.add(pod);
  }
  root.add(podsGroup);

  const telegraph = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({color: 0x67e8f9, transparent: true, opacity: 0.65});
  for (const offset of [-0.22, 0, 0.22]) {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 7.2, 6), beamMat);
    beam.rotation.x = Math.PI / 2;
    beam.rotation.z = -offset;
    beam.position.set(Math.sin(offset) * 3.6, 1.38, Math.cos(offset) * 3.6);
    telegraph.add(beam);
  }
  telegraph.visible = false;
  group.add(telegraph);

  enableShadows(root);

  const update = (elapsed: number, delta: number) => {
    root.position.y = 1.48 + Math.sin(elapsed * 3.1) * 0.14;
    halo.rotation.z += delta * 0.9;
    podsGroup.rotation.y -= delta * 1.1;
    core.rotation.y += delta * 3.2;
    core.rotation.x += delta * 1.8;
    matCore.emissiveIntensity = 1.35 + Math.sin(elapsed * 10) * 0.45;
    if (telegraph.visible) {
      beamMat.opacity = 0.45 + Math.sin(elapsed * 26) * 0.35;
    }
  };

  return {
    group,
    update,
    materials: mats,
    baseEmissiveIntensity: mats.map((m) => m.emissiveIntensity),
    telegraph,
  };
}

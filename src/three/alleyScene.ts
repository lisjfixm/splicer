import * as THREE from 'three';
import {
  barBetween,
  box,
  cableTube,
  cyl,
  sculptedFilmReel,
  sculptedFresnelLamp,
  sculptedLensBarrel,
  sculptedCoatTail,
  sculptedSpeakerCone,
  sculptedWheel,
  matPBR,
  neonSignTex,
  weatheredWallTex,
  wetAsphaltTex,
} from './venueKit';
import {disposeSceneRoot} from './disposeUtils';

/**
 * 第一幕 基礎片場舞台 + 四大節點專屬 3D 佈景（v0.2.0 全面細節強化）。
 * 空間約 14m（X）× 18m（Z），牆高 4.2m。
 */
export interface AlleySceneHandle {
  root: THREE.Group;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
}

const FLOOR_W = 14;
const FLOOR_D = 18;
const WALL_H = 4.2;

export function buildAlleyScene(scene: THREE.Scene): AlleySceneHandle {
  const root = new THREE.Group();
  root.name = 'act1-alley';

  const asphalt = wetAsphaltTex();
  const wallLeftTex = weatheredWallTex('#1b2230', '#0c1018');
  const wallRightTex = weatheredWallTex('#221a24', '#120c14');

  const matFloor = matPBR({color: 0x161d2b, roughness: 0.28, metalness: 0.24, map: asphalt});
  const matWallL = matPBR({color: 0x2a3345, roughness: 0.9, metalness: 0.06, map: wallLeftTex});
  const matWallR = matPBR({color: 0x3a2834, roughness: 0.9, metalness: 0.06, map: wallRightTex});
  const matWood = matPBR({color: 0x4a3527, roughness: 0.78, metalness: 0.04});
  const matRust = matPBR({color: 0x3a2f28, roughness: 0.65, metalness: 0.65, envMapIntensity: 0.5});
  const matIron = matPBR({color: 0x2c3138, roughness: 0.45, metalness: 0.78, envMapIntensity: 0.6});
  const matClothRed = matPBR({color: 0x821d1d, roughness: 0.85, metalness: 0});
  const matTape = matPBR({color: 0xe6b422, roughness: 0.65, metalness: 0.08});
  const matBronze = matPBR({color: 0x9c6e2c, roughness: 0.35, metalness: 0.8});
  const matEmber = matPBR({color: 0xff5a2a, emissive: 0xff4500, emissiveIntensity: 1.4});

  // ---------- 地坪（接收陰影） ----------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR_W, FLOOR_D), matFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  root.add(floor);

  // ---------- 圍牆與建築邊飾 ----------
  const wallL = box(FLOOR_W * 0.08, WALL_H, FLOOR_D, matWallL);
  wallL.position.set(-FLOOR_W / 2, WALL_H / 2, 0);
  wallL.receiveShadow = true;
  root.add(wallL);

  const wallR = box(FLOOR_W * 0.08, WALL_H, FLOOR_D, matWallR);
  wallR.position.set(FLOOR_W / 2, WALL_H / 2, 0);
  wallR.receiveShadow = true;
  root.add(wallR);

  const wallBack = box(FLOOR_W, WALL_H, FLOOR_D * 0.08, matWallL);
  wallBack.position.set(0, WALL_H / 2, -FLOOR_D / 2);
  wallBack.receiveShadow = true;
  root.add(wallBack);

  // 牆面管線與高面數冷氣室外機（含散熱格柵環＋彎曲銅管冷媒線）
  for (const sz of [-5.5, 0.5, 4.5]) {
    const ac = box(0.46, 0.54, 0.74, matIron);
    ac.position.set(-FLOOR_W / 2 + 0.75, 2.75, sz);
    const fan = sculptedSpeakerCone(0.2, matRust, matIron, matRust);
    fan.rotation.y = Math.PI / 2;
    fan.position.set(-FLOOR_W / 2 + 0.97, 2.75, sz);
    const hose = cableTube(
      [
        new THREE.Vector3(-FLOOR_W / 2 + 0.65, 2.52, sz + 0.25),
        new THREE.Vector3(-FLOOR_W / 2 + 0.55, 2.25, sz + 0.42),
        new THREE.Vector3(-FLOOR_W / 2 + 0.52, 1.85, sz + 0.35),
      ],
      0.024,
      matBronze,
      18,
      10,
    );
    root.add(ac, fan, hose);
  }
  // 高空九龍後巷垂掛電纜（4 條懸鏈線 CatmullRomCurve3）
  for (const [z1, z2, yTop, sag] of [
    [-6.2, -5.0, 3.95, 0.55],
    [-2.4, -1.2, 4.05, 0.68],
    [1.5, 2.8, 3.9, 0.52],
    [5.2, 4.4, 4.0, 0.6],
  ]) {
    const wire = cableTube(
      [
        new THREE.Vector3(-FLOOR_W / 2 + 0.55, yTop, z1),
        new THREE.Vector3(-2.0, yTop - sag * 0.85, (z1 + z2) * 0.5),
        new THREE.Vector3(2.0, yTop - sag, (z1 + z2) * 0.5),
        new THREE.Vector3(FLOOR_W / 2 - 0.55, yTop, z2),
      ],
      0.022,
      matIron,
      28,
      10,
    );
    root.add(wire);
  }
  const pipe = cyl(0.055, 0.055, FLOOR_D - 1, matRust, 8);
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(FLOOR_W / 2 - 0.62, 3.3, 0);
  root.add(pipe);

  // 牆頂壓條
  const capL = box(0.14, 0.09, FLOOR_D, matIron);
  capL.position.set(-FLOOR_W / 2, WALL_H + 0.04, 0);
  root.add(capL);
  const capR = box(0.14, 0.09, FLOOR_D, matIron);
  capR.position.set(FLOOR_W / 2, WALL_H + 0.04, 0);
  root.add(capR);

  // ---------- 黃色標位膠帶（地面取景線） ----------
  const tapeGroup = new THREE.Group();
  for (let i = -2; i <= 2; i++) {
    const strip = box(0.08, 0.012, 2.4, matTape);
    strip.position.set(i * 1.6, 0.008, 2.5);
    tapeGroup.add(strip);
  }
  const tapeCross = box(3.2, 0.012, 0.08, matTape);
  tapeCross.position.set(0, 0.008, 2.5);
  tapeGroup.add(tapeCross);
  root.add(tapeGroup);

  // ---------- 紅布拜神桌（香爐 + 三支燃燒線香） ----------
  const altar = new THREE.Group();
  const tableTop = box(1.85, 0.08, 0.92, matWood);
  tableTop.position.y = 0.82;
  altar.add(tableTop);
  for (const sx of [-0.82, 0.82]) {
    for (const sz of [-0.36, 0.36]) {
      const leg = box(0.08, 0.82, 0.08, matWood);
      leg.position.set(sx, 0.41, sz);
      altar.add(leg);
    }
  }
  const cloth = sculptedCoatTail(1.88, 0.58, 0.96, matClothRed);
  cloth.position.y = 0.54;
  altar.add(cloth);
  // 36 邊雕塑雙耳銅香爐（LatheGeometry 圓腹收口）+ 三支燃香
  const censerPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.09, 0),
    new THREE.Vector2(0.135, 0.05),
    new THREE.Vector2(0.14, 0.1),
    new THREE.Vector2(0.105, 0.14),
    new THREE.Vector2(0.125, 0.165),
    new THREE.Vector2(0.095, 0.165),
  ];
  const censerGeo = new THREE.LatheGeometry(censerPts, 36);
  censerGeo.computeVertexNormals();
  const censer = new THREE.Mesh(censerGeo, matBronze);
  censer.position.set(-0.55, 0.86, 0.18);
  for (const earX of [-0.14, 0.14]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 12, 24), matBronze);
    ear.position.set(-0.55 + earX, 0.96, 0.18);
    altar.add(ear);
  }
  altar.add(censer);
  for (const ix of [-0.04, 0, 0.04]) {
    const stick = cyl(0.006, 0.006, 0.24, matWood, 12);
    stick.position.set(-0.55 + ix, 1.08, 0.18);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.015, 16, 12), matEmber);
    tip.position.set(-0.55 + ix, 1.2, 0.18);
    altar.add(stick, tip);
  }
  altar.position.set(-3.2, 0, -4.5);
  root.add(altar);

  // ---------- 片場攝影機軌道車（穿幫細節） ----------
  const dolly = new THREE.Group();
  for (const sx of [-0.35, 0.35]) {
    const rail = cyl(0.025, 0.025, 4.2, matIron, 8);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(sx, 0.04, 0);
    dolly.add(rail);
  }
  const cart = box(0.85, 0.12, 0.95, matIron);
  cart.position.set(0, 0.14, 0.5);
  const tripod = cyl(0.04, 0.08, 1.15, matRust, 10);
  tripod.position.set(0, 0.72, 0.5);
  for (const wx of [-0.36, 0.36]) {
    for (const wz of [0.15, 0.85]) {
      const dw = sculptedWheel(0.09, 0.06, matRust, matIron, matBronze);
      dw.position.set(wx, 0.09, wz);
      dolly.add(dw);
    }
  }
  const camBody = box(0.3, 0.26, 0.44, matIron);
  camBody.position.set(0, 1.38, 0.45);
  const camLens = sculptedLensBarrel(0.095, 0.26, matIron, matEmber, matBronze);
  camLens.rotation.y = Math.PI;
  camLens.position.set(0, 1.38, 0.24);
  const camReelA = sculptedFilmReel(0.14, 0.045, matIron, matBronze, matRust);
  camReelA.rotation.y = Math.PI / 2;
  camReelA.position.set(0, 1.59, 0.34);
  const camReelB = sculptedFilmReel(0.14, 0.045, matIron, matBronze, matRust);
  camReelB.rotation.y = Math.PI / 2;
  camReelB.position.set(0, 1.59, 0.58);
  const recDot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 18, 14), matEmber);
  recDot.position.set(0.16, 1.44, 0.3);
  const dollyCable = cableTube(
    [
      new THREE.Vector3(0.1, 1.26, 0.62),
      new THREE.Vector3(0.28, 0.65, 0.88),
      new THREE.Vector3(0.45, 0.05, 1.25),
      new THREE.Vector3(0.95, 0.04, 1.65),
    ],
    0.018,
    matIron,
    22,
    10,
  );
  dolly.add(cart, tripod, camBody, camLens, camReelA, camReelB, recDot, dollyCable);
  dolly.position.set(4.8, 0, 3.2);
  dolly.rotation.y = 0.45;
  root.add(dolly);

  // ---------- 聚光燈架 ----------
  const lightRig = new THREE.Group();
  const baseL = cyl(0.05, 0.08, 2.6, matRust, 12);
  baseL.position.set(-0.5, 1.3, 0);
  const baseR = cyl(0.05, 0.08, 2.6, matRust, 12);
  baseR.position.set(0.5, 1.3, 0);
  lightRig.add(baseL, baseR);
  lightRig.add(barBetween(new THREE.Vector3(-0.5, 2.6, 0), new THREE.Vector3(0.5, 2.6, 0), 0.03, matRust));
  lightRig.add(barBetween(new THREE.Vector3(-0.5, 0.6, 0), new THREE.Vector3(0.5, 2.2, 0), 0.025, matRust));
  const lampHead = sculptedFresnelLamp(0.22, 0.38, matIron, matEmber, matBronze);
  lampHead.rotation.x = 0.42;
  lampHead.position.set(0, 2.62, 0.12);
  lightRig.add(lampHead);
  lightRig.position.set(4.2, 0, -3.5);
  root.add(lightRig);

  // ---------- 造雨灑水架 ----------
  const rainRig = new THREE.Group();
  const rainBar = cyl(0.04, 0.04, 3.0, matRust, 12);
  rainBar.rotation.z = Math.PI / 2;
  rainBar.position.y = 2.4;
  rainRig.add(rainBar);
  for (const sx of [-1.3, 1.3]) {
    const post = cyl(0.04, 0.06, 2.4, matRust, 12);
    post.position.set(sx, 1.2, 0);
    const nozzle = cyl(0.03, 0.05, 0.12, matIron, 10);
    nozzle.position.set(sx, 2.4, 0);
    rainRig.add(post, nozzle);
  }
  rainRig.position.set(-4.0, 0, 2.0);
  root.add(rainRig);

  // ---------- 鐵閘 ----------
  const gate = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const bar = box(0.06, 3.2, 0.06, matIron);
    bar.position.set(-1.6 + i * 0.4, 1.6, 0);
    gate.add(bar);
  }
  const gateTop = box(3.4, 0.1, 0.08, matIron);
  gateTop.position.y = 3.2;
  const gateMid = box(3.4, 0.08, 0.08, matIron);
  gateMid.position.y = 1.6;
  gate.add(gateTop, gateMid);
  gate.position.set(0, 0, -FLOOR_D / 2 + 0.12);
  root.add(gate);

  // ---------- 左右牆霓虹燈牌 ----------
  const neonPinkTex = neonSignTex('押', '#ff2d95');
  const neonPink = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    new THREE.MeshStandardMaterial({map: neonPinkTex, emissive: 0xff2d95, emissiveIntensity: 0.65, roughness: 0.4}),
  );
  neonPink.position.set(-FLOOR_W / 2 + 0.64, 2.4, -1.5);
  neonPink.rotation.y = Math.PI / 2;
  const pinkFrame = box(0.1, 1.5, 1.5, matIron);
  pinkFrame.position.set(-FLOOR_W / 2 + 0.57, 2.4, -1.5);
  root.add(
    neonPink,
    pinkFrame,
    barBetween(new THREE.Vector3(-FLOOR_W / 2 + 0.1, 3.1, -1.5), new THREE.Vector3(-FLOOR_W / 2 + 0.58, 3.1, -1.5), 0.025, matRust),
    barBetween(new THREE.Vector3(-FLOOR_W / 2 + 0.1, 1.7, -1.5), new THREE.Vector3(-FLOOR_W / 2 + 0.58, 1.7, -1.5), 0.025, matRust),
  );

  const neonGreenTex = neonSignTex('檔', '#2de08a');
  const neonGreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 1.25),
    new THREE.MeshStandardMaterial({map: neonGreenTex, emissive: 0x2de08a, emissiveIntensity: 0.65, roughness: 0.4}),
  );
  neonGreen.position.set(FLOOR_W / 2 - 0.64, 2.25, 1.0);
  neonGreen.rotation.y = -Math.PI / 2;
  const greenFrame = box(0.1, 1.35, 1.35, matIron);
  greenFrame.position.set(FLOOR_W / 2 - 0.57, 2.25, 1.0);
  root.add(
    neonGreen,
    greenFrame,
    barBetween(new THREE.Vector3(FLOOR_W / 2 - 0.1, 2.9, 1.0), new THREE.Vector3(FLOOR_W / 2 - 0.58, 2.9, 1.0), 0.025, matRust),
    barBetween(new THREE.Vector3(FLOOR_W / 2 - 0.1, 1.6, 1.0), new THREE.Vector3(FLOOR_W / 2 - 0.58, 1.6, 1.0), 0.025, matRust),
  );

  // ---------- 燈光（啟用主光源陰影） ----------
  const hemi = new THREE.HemisphereLight(0x8fb4e8, 0x1e293b, 1.45);
  root.add(hemi);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
  rimLight.position.set(-7, 9, -8);
  root.add(rimLight);
  const keyWarm = new THREE.DirectionalLight(0xfde68a, 0.72);
  keyWarm.position.set(6, 10, 7);
  root.add(keyWarm);
  const moon = new THREE.DirectionalLight(0xa5c4f5, 1.45);
  moon.position.set(-4, 9, 5);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 28;
  moon.shadow.camera.left = -9;
  moon.shadow.camera.right = 9;
  moon.shadow.camera.top = 10;
  moon.shadow.camera.bottom = -10;
  moon.shadow.bias = -0.001;
  root.add(moon);

  const keySpot = new THREE.SpotLight(0xffd9a0, 1.65, 24, Math.PI / 4.8, 0.55, 1.15);
  keySpot.position.set(4.2, 3.1, -3.5);
  keySpot.target.position.set(-1, 0, -2);
  root.add(keySpot, keySpot.target);

  const pinkNeon = new THREE.PointLight(0xff2d95, 0.75, 9, 1.4);
  pinkNeon.position.set(-5.2, 2.4, -1.5);
  root.add(pinkNeon);

  const greenNeon = new THREE.PointLight(0x2de08a, 0.65, 9, 1.4);
  greenNeon.position.set(5.2, 2.2, 1.0);
  root.add(greenNeon);

  // ---------- 地面薄霧 ----------
  const fogTex = makeFogSprite();
  const fogPlumes: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const fogMat = new THREE.MeshBasicMaterial({
      map: fogTex,
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
      color: 0x8aa0c0,
    });
    const plume = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), fogMat);
    plume.rotation.x = -Math.PI / 2;
    plume.position.set(-4.5 + i * 1.8, 0.14, -3 + (i % 2) * 4.5);
    plume.userData.phase = i * 1.25;
    fogPlumes.push(plume);
    root.add(plume);
  }

  // ---------- v0.4.0 雙座高空金像獎探照燈光束（片場夜空掃描，不干擾地面戰鬥視線） ----------
  const searchlightMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.075,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const makeSearchlight = (x: number, z: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, WALL_H + 0.1, z);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.65, 11.5, 36, 1, true), searchlightMat);
    beam.position.y = 5.75;
    beam.rotation.x = Math.PI;
    pivot.add(beam);
    root.add(pivot);
    return pivot;
  };
  const searchlightL = makeSearchlight(-FLOOR_W / 2 + 0.4, -FLOOR_D / 2 + 0.8);
  const searchlightR = makeSearchlight(FLOOR_W / 2 - 0.4, -FLOOR_D / 2 + 0.8);

  // ---------- 雨絲粒子（強化為真實細線段雨滴） ----------
  const RAIN_COUNT = 160;
  const rainPos = new Float32Array(RAIN_COUNT * 6);
  const rainSpeed = new Float32Array(RAIN_COUNT);
  for (let i = 0; i < RAIN_COUNT; i++) {
    const rx = (Math.random() - 0.5) * FLOOR_W;
    const ry = Math.random() * WALL_H;
    const rz = (Math.random() - 0.5) * FLOOR_D;
    rainPos[i * 6] = rx;
    rainPos[i * 6 + 1] = ry;
    rainPos[i * 6 + 2] = rz;
    rainPos[i * 6 + 3] = rx - 0.04;
    rainPos[i * 6 + 4] = ry - 0.38;
    rainPos[i * 6 + 5] = rz;
    rainSpeed[i] = 7 + Math.random() * 5;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({color: 0x9db8d8, transparent: true, opacity: 0.34});
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  root.add(rain);

  // ---------- 動態 ----------
  const update = (elapsed: number, delta: number) => {
    for (const plume of fogPlumes) {
      const phase = plume.userData.phase as number;
      const m = plume.material as THREE.MeshBasicMaterial;
      m.opacity = 0.09 + Math.sin(elapsed * 0.5 + phase) * 0.035;
      plume.position.x += Math.sin(elapsed * 0.22 + phase) * 0.002;
    }
    pinkNeon.intensity = 0.7 + Math.sin(elapsed * 2.4) * 0.12;
    greenNeon.intensity = 0.6 + Math.cos(elapsed * 1.9) * 0.1;
    // 攝影機 REC 紅燈閃爍 & 高空探照燈掃描
    recDot.visible = Math.floor(elapsed * 2) % 2 === 0;
    searchlightL.rotation.z = -0.35 + Math.sin(elapsed * 0.45) * 0.32;
    searchlightL.rotation.x = 0.22 + Math.cos(elapsed * 0.33) * 0.12;
    searchlightR.rotation.z = 0.35 + Math.cos(elapsed * 0.42) * 0.32;
    searchlightR.rotation.x = 0.22 + Math.sin(elapsed * 0.36) * 0.12;

    const pos = rainGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const dy = rainSpeed[i] * delta;
      pos[i * 6 + 1] -= dy;
      pos[i * 6 + 4] -= dy;
      if (pos[i * 6 + 1] < 0) {
        const rx = (Math.random() - 0.5) * FLOOR_W;
        const rz = (Math.random() - 0.5) * FLOOR_D;
        pos[i * 6] = rx;
        pos[i * 6 + 1] = WALL_H;
        pos[i * 6 + 2] = rz;
        pos[i * 6 + 3] = rx - 0.04;
        pos[i * 6 + 4] = WALL_H - 0.38;
        pos[i * 6 + 5] = rz;
      }
    }
    rainGeo.attributes.position.needsUpdate = true;
  };

  const dispose = () => {
    disposeSceneRoot(root, scene);
  };

  scene.add(root);
  return {root, update, dispose};
}

/** v0.2.0 四大節點專屬 3D 佈景套件。 */
export function buildStageDecor(stageId: string): THREE.Group {
  const decor = new THREE.Group();
  decor.name = `decor-${stageId}`;

  const theme: Record<string, {label: string; neon: string; light: number}> = {
    'act1-1': {label: '後巷', neon: '#ff2d95', light: 0xff2d95},
    'act1-2': {label: '大排檔', neon: '#2de08a', light: 0x2de08a},
    'act1-3': {label: '鷹架', neon: '#7dd3fc', light: 0x38bdf8},
    'act1-6': {label: '片場', neon: '#f5d0fe', light: 0xff4d6d},
  };
  const t = theme[stageId] ?? theme['act1-1'];
  const tex = neonSignTex(t.label, t.neon);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 2.1),
    new THREE.MeshStandardMaterial({map: tex, emissive: new THREE.Color(t.neon), emissiveIntensity: 0.72, roughness: 0.4}),
  );
  sign.position.set(0, 2.55, -8.2);
  decor.add(sign);

  const light = new THREE.PointLight(t.light, 1.1, 13, 1.4);
  light.position.set(0, 2.8, -5.8);
  decor.add(light);

  if (stageId === 'act1-2') {
    // 1-2 霓虹大排檔：紅燈籠串 + 摺疊圓桌 + 紅膠凳
    const matLantern = matPBR({color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 0.75, roughness: 0.5});
    const matGold = matPBR({color: 0xfbbf24, roughness: 0.3, metalness: 0.8});
    const matTable = matPBR({color: 0x94a3b8, roughness: 0.35, metalness: 0.7});
    const matStool = matPBR({color: 0xc22b2b, roughness: 0.55});
    for (let i = -2; i <= 2; i++) {
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.21, 28, 20), matLantern);
      lantern.scale.set(1, 1.2, 1);
      lantern.position.set(i * 1.9, 2.95 + Math.abs(i) * 0.08, -5.4);
      const cap = cyl(0.08, 0.08, 0.05, matGold, 8);
      cap.position.set(i * 1.9, 3.18 + Math.abs(i) * 0.08, -5.4);
      decor.add(lantern, cap);
    }
    for (const [tx, tz] of [[-4.8, -0.5], [4.8, -1.8]]) {
      const top = cyl(0.55, 0.55, 0.05, matTable, 16);
      top.position.set(tx, 0.75, tz);
      const leg = cyl(0.05, 0.08, 0.75, matTable, 8);
      leg.position.set(tx, 0.375, tz);
      const st = cyl(0.18, 0.2, 0.42, matStool, 12);
      st.position.set(tx + 0.72, 0.21, tz);
      decor.add(top, leg, st);
    }
  } else if (stageId === 'act1-3') {
    // 1-3 暴雨竹棚鷹架：立體交錯港式竹棚 + 黃色警示閃燈
    const matBamboo = matPBR({color: 0x7c653e, roughness: 0.85, metalness: 0.05});
    const matAmber = matPBR({color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 1.3});
    for (const sx of [-5.2, 5.2]) {
      for (let z = -6; z <= 4; z += 2.5) {
        const vPole = cyl(0.045, 0.05, 3.8, matBamboo, 8);
        vPole.position.set(sx, 1.9, z);
        decor.add(vPole);
      }
      for (const y of [1.2, 2.4, 3.5]) {
        const hPole = cyl(0.04, 0.04, 10.5, matBamboo, 8);
        hPole.rotation.x = Math.PI / 2;
        hPole.position.set(sx, y, -1);
        decor.add(hPole);
      }
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 18), matAmber);
      beacon.position.set(sx, 2.55, -3.5);
      decor.add(beacon);
    }
  } else if (stageId === 'act1-6') {
    // 1-6 假牆武打攝影棚：頂部燈光桁架 + 木支撐假牆 + 雙追光燈
    const matTruss = matPBR({color: 0x334155, roughness: 0.4, metalness: 0.82});
    const matWood = matPBR({color: 0x6b4f35, roughness: 0.85});
    const truss = box(11.5, 0.24, 0.24, matTruss);
    truss.position.set(0, 3.85, -5.5);
    decor.add(truss);
    for (const sx of [-4.6, 4.6]) {
      const flatWall = box(1.8, 2.8, 0.14, matWood);
      flatWall.position.set(sx, 1.4, -6.5);
      flatWall.rotation.y = sx < 0 ? 0.32 : -0.32;
      const brace = barBetween(new THREE.Vector3(sx, 2.2, -6.6), new THREE.Vector3(sx, 0, -7.6), 0.04, matWood);
      decor.add(flatWall, brace);
    }
    const bossSpot = new THREE.SpotLight(0xff4d6d, 1.8, 18, Math.PI / 5, 0.4, 1.2);
    bossSpot.position.set(0, 3.7, -5.2);
    bossSpot.target.position.set(0, 0, -5.5);
    decor.add(bossSpot, bossSpot.target);
  }

  return decor;
}

/** v0.2.0 場上可互動道具 3D 模型（乳豬／油桶／聚光燈）與發光互動圈。 */
export function buildInteractivePropModel(kind: 'foam_pig' | 'barrel' | 'spotlight' | 'boom_mic' | 'film_crane' | 'imax_projector' | 'dolby_console'): {group: THREE.Group; ring: THREE.Mesh; update?: (elapsed: number, delta: number) => void} {
  let update: ((elapsed: number, delta: number) => void) | undefined;
  const group = new THREE.Group();
  if (kind === 'foam_pig') {
    const matFoam = matPBR({color: 0xe6d4b0, roughness: 0.85});
    const matNose = matPBR({color: 0xe08d8d, roughness: 0.75});
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 32, 24), matFoam);
    body.scale.set(1.38, 0.86, 0.82);
    body.position.y = 0.36;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 28, 20), matFoam);
    head.position.set(0.34, 0.4, 0);
    const snout = cyl(0.055, 0.068, 0.085, matNose, 28);
    snout.rotation.z = Math.PI / 2;
    snout.position.set(0.47, 0.39, 0);
    for (const sz of [-0.085, 0.085]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 18), matNose);
      ear.position.set(0.31, 0.54, sz);
      ear.rotation.x = sz < 0 ? -0.35 : 0.35;
      group.add(ear);
    }
    for (const [lx, lz] of [[-0.2, -0.11], [-0.2, 0.11], [0.18, -0.11], [0.18, 0.11]]) {
      const leg = cyl(0.042, 0.032, 0.24, matFoam, 20);
      leg.position.set(lx, 0.12, lz);
      group.add(leg);
    }
    const tail = cableTube(
      [
        new THREE.Vector3(-0.36, 0.38, 0),
        new THREE.Vector3(-0.44, 0.44, 0.04),
        new THREE.Vector3(-0.48, 0.4, -0.03),
        new THREE.Vector3(-0.52, 0.46, 0.02),
      ],
      0.016,
      matNose,
      18,
      10,
    );
    group.add(body, head, snout, tail);
  } else if (kind === 'barrel') {
    const matRed = matPBR({color: 0xb91c1c, roughness: 0.42, metalness: 0.5});
    const matBand = matPBR({color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.35});
    const drumPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.305, 0),
      new THREE.Vector2(0.315, 0.03),
      new THREE.Vector2(0.295, 0.06),
      new THREE.Vector2(0.295, 0.27),
      new THREE.Vector2(0.322, 0.3),
      new THREE.Vector2(0.295, 0.33),
      new THREE.Vector2(0.295, 0.57),
      new THREE.Vector2(0.322, 0.6),
      new THREE.Vector2(0.295, 0.63),
      new THREE.Vector2(0.295, 0.84),
      new THREE.Vector2(0.315, 0.87),
      new THREE.Vector2(0.305, 0.9),
      new THREE.Vector2(0, 0.9),
    ];
    const drumGeo = new THREE.LatheGeometry(drumPts, 36);
    drumGeo.computeVertexNormals();
    const cylBody = new THREE.Mesh(drumGeo, matRed);
    const band = cyl(0.31, 0.31, 0.14, matBand, 36);
    band.position.y = 0.45;
    group.add(cylBody, band);
  } else if (kind === 'boom_mic') {
    const matPole = matPBR({color: 0x1e293b, roughness: 0.4, metalness: 0.75});
    const matFuzz = matPBR({color: 0x94a3b8, roughness: 0.92, metalness: 0.05});
    const matWave = matPBR({color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.1});
    const stand = cyl(0.03, 0.04, 1.35, matPole, 8);
    stand.position.y = 0.68;
    const base = cyl(0.28, 0.32, 0.05, matPole, 12);
    base.position.y = 0.03;
    const boom = cyl(0.022, 0.026, 1.25, matPole, 8);
    boom.position.set(0.32, 1.52, 0);
    boom.rotation.z = -1.05;
    const blimp = cyl(0.075, 0.075, 0.34, matFuzz, 12);
    blimp.rotation.z = Math.PI / 2;
    blimp.position.set(0.84, 1.82, 0);
    const tip = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 14, 36), matWave);
    tip.position.set(0.84, 1.82, 0);
    group.add(stand, base, boom, blimp, tip);
  } else if (kind === 'film_crane') {
    // v0.4.0 片場搖臂攝影機（三輪底座 + 桁架長臂 + 黃銅配重塊 + 電影機頭 + 紅光錄影燈）
    const matTruss = matPBR({color: 0x1e293b, roughness: 0.38, metalness: 0.8});
    const matBrass = matPBR({color: 0xd9a520, roughness: 0.3, metalness: 0.85});
    const matCam = matPBR({color: 0x0f172a, roughness: 0.45, metalness: 0.6});
    const matTally = matPBR({color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.6});
    const baseHub = cyl(0.34, 0.42, 0.12, matTruss, 12);
    baseHub.position.y = 0.08;
    const post = cyl(0.06, 0.08, 1.15, matTruss, 10);
    post.position.y = 0.66;
    const boom = box(0.11, 0.11, 2.05, matTruss);
    boom.position.set(0, 1.42, 0.12);
    boom.rotation.x = -0.34;
    const counterWeight = box(0.28, 0.22, 0.28, matBrass);
    counterWeight.position.set(0, 1.1, -0.82);
    const camHead = box(0.24, 0.22, 0.36, matCam);
    camHead.position.set(0, 1.72, 1.02);
    const lens = sculptedLensBarrel(0.088, 0.22, matCam, matTally, matBrass);
    lens.position.set(0, 1.72, 1.18);
    const tally = new THREE.Mesh(new THREE.SphereGeometry(0.038, 20, 16), matTally);
    tally.position.set(0, 1.88, 1.08);
    group.add(baseHub, post, boom, counterWeight, camHead, lens, tally);
    update = (elapsed) => {
      matTally.emissiveIntensity = 0.9 + Math.sin(elapsed * 7.5) * 0.85;
      boom.rotation.x = -0.34 + Math.sin(elapsed * 1.4) * 0.045;
    };
  } else if (kind === 'imax_projector') {
    // v0.5.0 IMAX 70mm 放映機（重型三腳架＋雙水平 70mm 膠片盤＋藍金發光鏡頭＋放映光錐）
    const matBody = matPBR({color: 0x0f172a, roughness: 0.4, metalness: 0.72});
    const matBrass = matPBR({color: 0xf59e0b, roughness: 0.28, metalness: 0.88});
    const matLens = matPBR({color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.75});
    const matReel = matPBR({color: 0x334155, roughness: 0.35, metalness: 0.85});
    const base = cyl(0.32, 0.44, 0.14, matBody, 8);
    base.position.y = 0.08;
    const pillar = cyl(0.08, 0.1, 0.92, matBody, 10);
    pillar.position.y = 0.56;
    const head = box(0.46, 0.34, 0.56, matBody);
    head.position.set(0, 1.16, 0);
    const lensUnit = sculptedLensBarrel(0.125, 0.3, matBody, matLens, matBrass);
    lensUnit.position.set(0, 1.16, 0.28);
    const beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.68, 2.2, 32, 1, true),
      new THREE.MeshBasicMaterial({color: 0x38bdf8, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false}),
    );
    beamCone.rotation.x = -Math.PI / 2;
    beamCone.position.set(0, 1.16, 1.62);
    // 雙高面數五孔鏤空 70mm 膠片盤
    const reelA = sculptedFilmReel(0.31, 0.065, matReel, matBrass, matBody);
    reelA.rotation.x = Math.PI / 2;
    reelA.position.set(-0.28, 1.46, -0.06);
    const reelB = sculptedFilmReel(0.31, 0.065, matReel, matBrass, matBody);
    reelB.rotation.x = Math.PI / 2;
    reelB.position.set(0.28, 1.46, -0.06);
    group.add(base, pillar, head, lensUnit, beamCone, reelA, reelB);
    update = (elapsed, delta) => {
      reelA.rotation.y += delta * 2.6;
      reelB.rotation.y -= delta * 2.6;
      matLens.emissiveIntensity = 1.45 + Math.sin(elapsed * 14) * 0.4;
      (beamCone.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(elapsed * 16) * 0.06;
    };
  } else if (kind === 'dolby_console') {
    // v0.6.0 杜比全景聲混音台（傾斜廣播控台＋電動推桿＋即時跳動 VU 燈柱＋雙監聽喇叭＋聲波弧）
    const matDesk = matPBR({color: 0x0f172a, roughness: 0.4, metalness: 0.75});
    const matTrim = matPBR({color: 0x334155, roughness: 0.35, metalness: 0.85});
    const matFader = matPBR({color: 0xf8fafc, roughness: 0.3, metalness: 0.6});
    const matArc = matPBR({color: 0xa855f7, emissive: 0xa855f7, emissiveIntensity: 1.55});
    const standL = box(0.12, 0.82, 0.56, matTrim);
    standL.position.set(-0.52, 0.41, 0);
    const standR = box(0.12, 0.82, 0.56, matTrim);
    standR.position.set(0.52, 0.41, 0);
    const desk = box(1.26, 0.18, 0.72, matDesk);
    desk.position.set(0, 0.86, 0.04);
    desk.rotation.x = 0.22;
    const bridge = box(1.22, 0.24, 0.14, matDesk);
    bridge.position.set(0, 1.06, -0.26);
    group.add(standL, standR, desk, bridge);

    // 6 支電動推桿與動態跳動 VU 燈條
    const vuBars: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i += 1) {
      const fx = -0.44 + i * 0.176;
      const knob = box(0.055, 0.045, 0.08, matFader);
      knob.position.set(fx, 0.96, 0.1 + (i % 2 === 0 ? 0.06 : -0.05));
      group.add(knob);
      const vuColor = i >= 4 ? 0xf43f5e : i >= 2 ? 0xa855f7 : 0x22d3ee;
      const vuMat = matPBR({color: vuColor, emissive: vuColor, emissiveIntensity: 1.4});
      const bar = box(0.09, 0.18, 0.04, vuMat);
      bar.position.set(fx, 1.06, -0.18);
      group.add(bar);
      vuBars.push(bar);
    }

    // 雙側工作室監聽喇叭
    for (const side of [-0.74, 0.74]) {
      const monGroup = new THREE.Group();
      monGroup.position.set(side, 1.12, -0.16);
      monGroup.rotation.y = side < 0 ? 0.28 : -0.28;
      const mon = box(0.26, 0.36, 0.24, matDesk);
      const woofer = sculptedSpeakerCone(0.09, matTrim, matDesk, matArc);
      woofer.position.set(0, -0.04, 0.11);
      const tweeter = sculptedSpeakerCone(0.045, matTrim, matDesk, matFader);
      tweeter.position.set(0, 0.1, 0.11);
      monGroup.add(mon, woofer, tweeter);
      group.add(monGroup);
    }

    // 懸浮高面數全景聲波弧
    const waveArc = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.025, 18, 48, Math.PI), matArc);
    waveArc.position.set(0, 1.32, -0.14);
    group.add(waveArc);

    update = (elapsed) => {
      for (let i = 0; i < vuBars.length; i += 1) {
        const s = 0.35 + Math.abs(Math.sin(elapsed * (5.2 + i * 1.1) + i * 0.9)) * 1.15;
        vuBars[i].scale.y = s;
      }
      waveArc.scale.setScalar(1 + Math.sin(elapsed * 4.5) * 0.08);
      matArc.emissiveIntensity = 1.2 + Math.sin(elapsed * 6) * 0.5;
    };
  } else {
    const matIron = matPBR({color: 0x334155, roughness: 0.4, metalness: 0.8});
    const matBulb = matPBR({color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 1.5});
    const stand = cyl(0.035, 0.055, 1.35, matIron, 24);
    stand.position.y = 0.675;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const leg = barBetween(new THREE.Vector3(0, 0.24, 0), new THREE.Vector3(Math.cos(a) * 0.34, 0.02, Math.sin(a) * 0.34), 0.022, matIron);
      group.add(leg);
    }
    const lamp = sculptedFresnelLamp(0.16, 0.32, matIron, matBulb, matBulb);
    lamp.rotation.x = 0.35;
    lamp.position.set(0, 1.4, 0.06);
    group.add(stand, lamp);
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.66, 64),
    new THREE.MeshBasicMaterial({color: 0x34d399, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false}),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  return {group, ring, update};
}

/** 薄霧貼圖：柔邊圓形灰度。 */
function makeFogSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

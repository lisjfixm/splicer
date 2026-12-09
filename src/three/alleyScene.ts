import * as THREE from 'three';
import {
  barBetween,
  box,
  cyl,
  matPBR,
  neonSignTex,
  weatheredWallTex,
  wetAsphaltTex,
} from './venueKit';
import {disposeSceneRoot} from './disposeUtils';

/**
 * 第一幕 場景 1-1《開鏡拜神後巷》（GDD §9.2）。
 * 80 年代港產警匪片雨夜後巷：紅布拜神桌、發泡膠乳豬、黃色標位膠帶、
 * 聚光燈架、造雨灑水架、鐵閘、霓虹與片場穿幫道具。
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

  // ---------- 材質 ----------
  const asphalt = wetAsphaltTex();
  const wallLeftTex = weatheredWallTex('#1b2230', '#0c1018');
  const wallRightTex = weatheredWallTex('#221a24', '#120c14');

  const matFloor = matPBR({color: 0x141a26, roughness: 0.32, metalness: 0.2, map: asphalt});
  const matWallL = matPBR({color: 0x2a3345, roughness: 0.92, metalness: 0.05, map: wallLeftTex});
  const matWallR = matPBR({color: 0x3a2834, roughness: 0.92, metalness: 0.05, map: wallRightTex});
  const matWood = matPBR({color: 0x4a3527, roughness: 0.8, metalness: 0.02});
  const matRust = matPBR({color: 0x3a2f28, roughness: 0.7, metalness: 0.6, envMapIntensity: 0.45});
  const matIron = matPBR({color: 0x2c3138, roughness: 0.55, metalness: 0.7, envMapIntensity: 0.5});
  const matFoam = matPBR({color: 0xd8c9a8, roughness: 0.95, metalness: 0});
  const matClothRed = matPBR({color: 0x7a1f1f, roughness: 0.85, metalness: 0});
  const matTape = matPBR({color: 0xd9a520, roughness: 0.7, metalness: 0.05});
  const matNeonPink = matPBR({color: 0xff2d95, emissive: 0xff2d95, emissiveIntensity: 0.9, roughness: 0.4});
  const matNeonGreen = matPBR({color: 0x2de08a, emissive: 0x2de08a, emissiveIntensity: 0.8, roughness: 0.4});

  // ---------- 地坪 ----------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR_W, FLOOR_D), matFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  root.add(floor);

  // ---------- 圍牆 ----------
  const wallL = box(FLOOR_W * 0.08, WALL_H, FLOOR_D, matWallL);
  wallL.position.set(-FLOOR_W / 2, WALL_H / 2, 0);
  root.add(wallL);
  const wallR = box(FLOOR_W * 0.08, WALL_H, FLOOR_D, matWallR);
  wallR.position.set(FLOOR_W / 2, WALL_H / 2, 0);
  root.add(wallR);
  const wallBack = box(FLOOR_W, WALL_H, FLOOR_D * 0.08, matWallL);
  wallBack.position.set(0, WALL_H / 2, -FLOOR_D / 2);
  root.add(wallBack);

  // 牆頂壓條
  const capL = box(0.12, 0.08, FLOOR_D, matIron);
  capL.position.set(-FLOOR_W / 2, WALL_H + 0.04, 0);
  root.add(capL);
  const capR = box(0.12, 0.08, FLOOR_D, matIron);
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

  // ---------- 紅布拜神桌 ----------
  const altar = new THREE.Group();
  const tableTop = box(1.8, 0.08, 0.9, matWood);
  tableTop.position.y = 0.82;
  altar.add(tableTop);
  // 桌腳
  for (const sx of [-0.8, 0.8]) {
    for (const sz of [-0.35, 0.35]) {
      const leg = box(0.08, 0.82, 0.08, matWood);
      leg.position.set(sx, 0.41, sz);
      altar.add(leg);
    }
  }
  // 紅布垂幔
  const cloth = box(1.84, 0.55, 0.94, matClothRed);
  cloth.position.y = 0.55;
  altar.add(cloth);
  altar.position.set(-3.2, 0, -4.5);
  root.add(altar);

  // ---------- 發泡膠乳豬（可投擲道具，§9.2.4） ----------
  const pig = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 16), matFoam);
  body.scale.set(1.35, 0.85, 0.8);
  body.position.y = 0.28;
  pig.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), matFoam);
  head.position.set(0.34, 0.32, 0);
  pig.add(head);
  const snout = cyl(0.06, 0.07, 0.08, matFoam, 12);
  snout.rotation.z = Math.PI / 2;
  snout.position.set(0.46, 0.32, 0);
  pig.add(snout);
  // 四腳
  for (const sx of [-0.18, 0.18]) {
    for (const sz of [-0.12, 0.12]) {
      const foot = cyl(0.05, 0.05, 0.16, matFoam, 10);
      foot.position.set(sx, 0.08, sz);
      pig.add(foot);
    }
  }
  pig.position.set(-3.2, 0.86, -4.5);
  root.add(pig);

  // ---------- 聚光燈架（片場穿幫，§8.3） ----------
  const lightRig = new THREE.Group();
  const baseL = cyl(0.05, 0.08, 2.6, matRust, 12);
  baseL.position.set(-0.5, 1.3, 0);
  lightRig.add(baseL);
  const baseR = cyl(0.05, 0.08, 2.6, matRust, 12);
  baseR.position.set(0.5, 1.3, 0);
  lightRig.add(baseR);
  lightRig.add(barBetween(new THREE.Vector3(-0.5, 2.6, 0), new THREE.Vector3(0.5, 2.6, 0), 0.03, matRust));
  lightRig.add(barBetween(new THREE.Vector3(-0.5, 0.6, 0), new THREE.Vector3(0.5, 2.2, 0), 0.025, matRust));
  // 燈頭
  const lampHead = cyl(0.18, 0.14, 0.3, matIron, 16);
  lampHead.rotation.x = Math.PI / 2.4;
  lampHead.position.set(0, 2.6, 0.1);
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
    rainRig.add(post);
    const nozzle = cyl(0.03, 0.05, 0.12, matIron, 10);
    nozzle.position.set(sx, 2.4, 0);
    rainRig.add(nozzle);
  }
  rainRig.position.set(-4.0, 0, 2.0);
  root.add(rainRig);

  // ---------- 鐵閘（過場，§9.2.2.6） ----------
  const gate = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const bar = box(0.06, 3.2, 0.06, matIron);
    bar.position.set(-1.6 + i * 0.4, 1.6, 0);
    gate.add(bar);
  }
  const gateTop = box(3.4, 0.1, 0.08, matIron);
  gateTop.position.y = 3.2;
  gate.add(gateTop);
  const gateMid = box(3.4, 0.08, 0.08, matIron);
  gateMid.position.y = 1.6;
  gate.add(gateMid);
  gate.position.set(0, 0, -FLOOR_D / 2 + 0.1);
  root.add(gate);

  // ---------- 霓虹燈牌（左牆） ----------
  const neonPinkTex = neonSignTex('押', '#ff2d95');
  const neonPink = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    new THREE.MeshStandardMaterial({map: neonPinkTex, emissive: 0xff2d95, emissiveIntensity: 0.5, roughness: 0.5}),
  );
  neonPink.position.set(-FLOOR_W / 2 + 0.06, 2.4, -1.5);
  neonPink.rotation.y = Math.PI / 2;
  root.add(neonPink);

  const neonGreenTex = neonSignTex('檔', '#2de08a');
  const neonGreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 1.2),
    new THREE.MeshStandardMaterial({map: neonGreenTex, emissive: 0x2de08a, emissiveIntensity: 0.5, roughness: 0.5}),
  );
  neonGreen.position.set(FLOOR_W / 2 - 0.06, 2.2, 1.0);
  neonGreen.rotation.y = -Math.PI / 2;
  root.add(neonGreen);

  // ---------- 散落道具：油桶、摺凳、報紙 ----------
  const propGroup = new THREE.Group();
  const barrel = cyl(0.28, 0.28, 0.85, matRust, 18);
  barrel.position.set(2.6, 0.425, -1.5);
  propGroup.add(barrel);
  const barrelRingTop = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.02, 8, 18), matIron);
  barrelRingTop.rotation.x = Math.PI / 2;
  barrelRingTop.position.set(2.6, 0.8, -1.5);
  propGroup.add(barrelRingTop);

  // 摺凳（港片經典，§5.5）
  const stool = new THREE.Group();
  const seat = box(0.42, 0.05, 0.42, matWood);
  seat.position.y = 0.45;
  stool.add(seat);
  for (const sx of [-0.16, 0.16]) {
    for (const sz of [-0.16, 0.16]) {
      const leg = box(0.05, 0.45, 0.05, matWood);
      leg.position.set(sx, 0.225, sz);
      stool.add(leg);
    }
  }
  stool.position.set(1.8, 0, 3.0);
  propGroup.add(stool);

  root.add(propGroup);

  // ---------- 燈光 ----------
  const hemi = new THREE.HemisphereLight(0x3a4a6a, 0x0a0c12, 0.5);
  root.add(hemi);

  const moon = new THREE.DirectionalLight(0x6a86c0, 0.6);
  moon.position.set(-4, 8, 4);
  root.add(moon);

  const keySpot = new THREE.SpotLight(0xffd9a0, 1.4, 22, Math.PI / 5, 0.5, 1.2);
  keySpot.position.set(4.2, 3.0, -3.5);
  keySpot.target.position.set(-1, 0, -2);
  root.add(keySpot);
  root.add(keySpot.target);

  const pinkNeon = new THREE.PointLight(0xff2d95, 0.6, 8, 1.5);
  pinkNeon.position.set(-5.5, 2.4, -1.5);
  root.add(pinkNeon);

  const greenNeon = new THREE.PointLight(0x2de08a, 0.5, 8, 1.5);
  greenNeon.position.set(5.5, 2.2, 1.0);
  root.add(greenNeon);

  // ---------- 地面薄霧 ----------
  const fogTex = makeFogSprite();
  const fogPlumes: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const fogMat = new THREE.MeshBasicMaterial({
      map: fogTex,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      color: 0x8aa0c0,
    });
    const plume = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), fogMat);
    plume.rotation.x = -Math.PI / 2;
    plume.position.set(-4 + i * 2.0, 0.15, -2 + (i % 2) * 4);
    plume.userData.phase = i * 1.3;
    fogPlumes.push(plume);
    root.add(plume);
  }

  // ---------- 雨絲粒子 ----------
  const RAIN_COUNT = 120;
  const rainPos = new Float32Array(RAIN_COUNT * 3);
  const rainSpeed = new Float32Array(RAIN_COUNT);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * FLOOR_W;
    rainPos[i * 3 + 1] = Math.random() * WALL_H;
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * FLOOR_D;
    rainSpeed[i] = 6 + Math.random() * 4;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({color: 0x9db8d8, transparent: true, opacity: 0.35});
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  root.add(rain);

  // ---------- 動態 ----------
  const update = (elapsed: number, delta: number) => {
    // 薄霧漂移呼吸
    for (const plume of fogPlumes) {
      const phase = plume.userData.phase as number;
      const m = plume.material as THREE.MeshBasicMaterial;
      m.opacity = 0.1 + Math.sin(elapsed * 0.5 + phase) * 0.04;
      plume.position.x += Math.sin(elapsed * 0.2 + phase) * 0.002;
    }
    // 霓虹輕微脈動
    pinkNeon.intensity = 0.55 + Math.sin(elapsed * 2.2) * 0.1;
    greenNeon.intensity = 0.45 + Math.cos(elapsed * 1.8) * 0.08;
    // 雨絲下落
    const pos = rainGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < RAIN_COUNT; i++) {
      pos[i * 3 + 1] -= rainSpeed[i] * delta;
      if (pos[i * 3 + 1] < 0) {
        pos[i * 3] = (Math.random() - 0.5) * FLOOR_W;
        pos[i * 3 + 1] = WALL_H;
        pos[i * 3 + 2] = (Math.random() - 0.5) * FLOOR_D;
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

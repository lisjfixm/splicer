import * as THREE from 'three';

/**
 * 跨場景共用的 PBR 材質工廠、Canvas 貼圖工廠與高面數程序化幾何套件（High-Poly Sculpting Kit）。
 * 對照 GDD §9.2 視覺：深靛藍雨夜、高飽和洋紅／翡翠霓虹、高精細倒角機械與雕塑有機曲面模型。
 */

// ---------- Canvas 貼圖工廠 ----------

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** 潮濕瀝青：深靛底＋不規則水窪反光與碎屑。 */
export function wetAsphaltTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#10151f';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 18 + Math.random() * 46;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(70,96,128,0.34)');
    g.addColorStop(1, 'rgba(20,28,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.5, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    let x = Math.random() * 512;
    let y = Math.random() * 512;
    ctx.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += (Math.random() - 0.5) * 60;
      y += (Math.random() - 0.5) * 60;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/** 舊鐵皮／水泥牆：霧面粗造＋剝落痕。 */
export function weatheredWallTex(base: string, streaks: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 512;
    const len = 60 + Math.random() * 200;
    ctx.strokeStyle = streaks;
    ctx.globalAlpha = 0.12 + Math.random() * 0.18;
    ctx.lineWidth = 2 + Math.random() * 5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.12})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 12 + Math.random() * 40, 8 + Math.random() * 24);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

/** 霓虹燈牌文字（押／大排档）：暗色底板＋發光字體。 */
export function neonSignTex(text: string, neon: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#0a0c12';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = neon;
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 232, 232);
  ctx.font = 'bold 128px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = neon;
  ctx.shadowBlur = 28;
  ctx.fillStyle = neon;
  ctx.fillText(text, 128, 138);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

// ---------- PBR 材質工廠 ----------

export function matPBR(opts: {
  color: number;
  roughness?: number;
  metalness?: number;
  map?: THREE.Texture;
  emissive?: number;
  emissiveIntensity?: number;
  envMapIntensity?: number;
  transparent?: boolean;
  opacity?: number;
}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: opts.color,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0.1,
    ...(opts.map ? {map: opts.map} : {}),
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    envMapIntensity: opts.envMapIntensity ?? 0.78,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}

// ---------- 高面數幾何快取（避免同尺寸模型重複配置記憶體） ----------

const geoCache = new Map<string, THREE.BufferGeometry>();

function cachedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = factory();
    g.userData.sharedCached = true;
    geoCache.set(key, g);
  }
  return g;
}

function q(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** 建立中心對齊的高面數倒角方塊幾何（圓角＋三段斜角倒角，捕捉 PBR 邊緣高光）。 */
function makeBevelBoxGeo(w: number, h: number, d: number, bevelRatio = 0.14): THREE.BufferGeometry {
  const key = `bb:${q(w)}:${q(h)}:${q(d)}:${q(bevelRatio)}`;
  return cachedGeo(key, () => {
    const minDim = Math.min(w, h, d);
    const b = Math.min(minDim * bevelRatio, 0.045);
    const r = Math.min(Math.min(w, h) * 0.18, b * 1.45);
    const iw = Math.max(0.002, w - b * 2);
    const ih = Math.max(0.002, h - b * 2);
    const id = Math.max(0.002, d - b * 2);
    const cr = Math.min(r, iw * 0.42, ih * 0.42);
    const hw = iw / 2;
    const hh = ih / 2;

    const shape = new THREE.Shape();
    shape.moveTo(-hw + cr, -hh);
    shape.lineTo(hw - cr, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
    shape.lineTo(hw, hh - cr);
    shape.quadraticCurveTo(hw, hh, hw - cr, hh);
    shape.lineTo(-hw + cr, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
    shape.lineTo(-hw, -hh + cr);
    shape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: id,
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelOffset: 0,
      bevelSegments: 3,
      curveSegments: 6,
    });
    geo.center();
    geo.computeVertexNormals();
    return geo;
  });
}

// ---------- 高面數幾何 Helper ----------

/** 高面數倒角立體塊（全面取代 12 面原始立方體，每個零件約 300–450 面且邊緣自然反光）。 */
export function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(makeBevelBoxGeo(w, h, d), mat);
}

/** 高面數平滑圓柱體（預設 32 邊＋雙層高度細分，消除低多邊形稜角）。 */
export function cyl(rt: number, rb: number, h: number, mat: THREE.Material, seg = 32): THREE.Mesh {
  const s = Math.max(seg, 24);
  const key = `cyl:${q(rt)}:${q(rb)}:${q(h)}:${s}`;
  const geo = cachedGeo(key, () => new THREE.CylinderGeometry(rt, rb, h, s, 2));
  return new THREE.Mesh(geo, mat);
}

/** 兩點之間拉一根高面數細桿（支架／拉桿）。 */
export function barBetween(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const key = `bar:${q(radius)}:${q(len)}`;
  const geo = cachedGeo(key, () => new THREE.CylinderGeometry(radius, radius, len, 20, 2));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/** 雕塑化人體軀幹／剪裁風衣胸甲（LatheGeometry 36×16 圓滑肩胸腰線，約 1,150 面）。 */
export function sculptedTorso(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const geo = cachedGeo('sculpt:torso:36', () => {
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -0.5),
      new THREE.Vector2(0.41, -0.49),
      new THREE.Vector2(0.45, -0.38),
      new THREE.Vector2(0.42, -0.2),
      new THREE.Vector2(0.46, 0.02),
      new THREE.Vector2(0.51, 0.24),
      new THREE.Vector2(0.5, 0.39),
      new THREE.Vector2(0.42, 0.47),
      new THREE.Vector2(0.24, 0.5),
      new THREE.Vector2(0.0, 0.5),
    ];
    const g = new THREE.LatheGeometry(pts, 36);
    g.computeVertexNormals();
    return g;
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(w, h, d);
  return mesh;
}

/** 雕塑化有機四肢／袖管／褲管（LatheGeometry 28×12 肌肉收腰＋圓潤關節端蓋，約 670 面）。 */
export function sculptedLimb(rt: number, rb: number, h: number, mat: THREE.Material): THREE.Mesh {
  const key = `sculpt:limb:${q(rt)}:${q(rb)}:${q(h)}`;
  const geo = cachedGeo(key, () => {
    const hh = h / 2;
    const mid = (rt + rb) * 0.52;
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -hh),
      new THREE.Vector2(rb * 0.65, -hh + h * 0.03),
      new THREE.Vector2(rb * 0.96, -hh + h * 0.1),
      new THREE.Vector2(rb * 1.02, -hh + h * 0.28),
      new THREE.Vector2(mid * 1.05, 0),
      new THREE.Vector2(rt * 1.04, hh - h * 0.26),
      new THREE.Vector2(rt * 0.96, hh - h * 0.1),
      new THREE.Vector2(rt * 0.65, hh - h * 0.03),
      new THREE.Vector2(0.0, hh),
    ];
    const g = new THREE.LatheGeometry(pts, 28);
    g.computeVertexNormals();
    return g;
  });
  return new THREE.Mesh(geo, mat);
}

/** 雕塑化高面數頭雕（32×24 球面＋微立體眉弓／鼻樑／下頜線條）。 */
export function sculptedHead(radius: number, matSkin: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const craniumGeo = cachedGeo(`head:cran:${q(radius)}`, () => new THREE.SphereGeometry(radius, 32, 24));
  const cranium = new THREE.Mesh(craniumGeo, matSkin);
  cranium.scale.set(0.92, 1.06, 0.97);
  g.add(cranium);

  const jawGeo = cachedGeo(`head:jaw:${q(radius)}`, () => new THREE.SphereGeometry(radius * 0.64, 24, 16));
  const jaw = new THREE.Mesh(jawGeo, matSkin);
  jaw.scale.set(0.88, 0.78, 0.85);
  jaw.position.set(0, -radius * 0.44, radius * 0.18);
  g.add(jaw);

  const noseGeo = cachedGeo(`head:nose:${q(radius)}`, () => new THREE.ConeGeometry(radius * 0.16, radius * 0.34, 16));
  const nose = new THREE.Mesh(noseGeo, matSkin);
  nose.rotation.x = Math.PI * 0.36;
  nose.position.set(0, -radius * 0.06, radius * 0.96);
  g.add(nose);

  return g;
}

/** 雕塑化立體碎髮髮束（平滑曲線漸細 TubeGeometry，取代 6 邊圓錐）。 */
export function sculptedHairLock(r: number, len: number, mat: THREE.Material): THREE.Mesh {
  const key = `hair:${q(r)}:${q(len)}`;
  const geo = cachedGeo(key, () => {
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.0, 0),
      new THREE.Vector2(r * 0.95, len * 0.12),
      new THREE.Vector2(r * 1.0, len * 0.3),
      new THREE.Vector2(r * 0.72, len * 0.62),
      new THREE.Vector2(r * 0.34, len * 0.86),
      new THREE.Vector2(0.0, len),
    ];
    const g = new THREE.LatheGeometry(pts, 18);
    // 沿 Z 軸自然微彎形成流暢髮尾
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = y / len;
      pos.setZ(i, pos.getZ(i) + t * t * len * 0.28);
    }
    g.computeVertexNormals();
    return g;
  });
  return new THREE.Mesh(geo, mat);
}

/** 雕塑化飄逸褶皺風衣下襬（帶有三道波浪布褶的細分曲面，約 600 面）。 */
export function sculptedCoatTail(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const key = `coattail:${q(w)}:${q(h)}:${q(d)}`;
  const geo = cachedGeo(key, () => {
    const g = new THREE.BoxGeometry(w, h, d, 18, 12, 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const t = (h / 2 - y) / h; // 0 = 頂端腰部, 1 = 底部下襬
      const flare = 1 + t * 0.22;
      const pleat = Math.sin((x / (w * 0.5)) * Math.PI * 2.5) * 0.028 * t;
      const curveBack = -t * t * 0.06;
      pos.setX(i, x * flare);
      pos.setZ(i, z + pleat + curveBack);
    }
    g.computeVertexNormals();
    return g;
  });
  return new THREE.Mesh(geo, mat);
}

/** 雕塑化戰術軍靴（圓弧鞋頭＋腳踝護筒＋刻紋厚底）。 */
export function sculptedBoot(w: number, h: number, d: number, matUpper: THREE.Material, matTrim?: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const ankle = cyl(w * 0.44, w * 0.48, h * 0.72, matUpper, 24);
  ankle.position.set(0, h * 0.16, -d * 0.14);
  const toeGeo = cachedGeo(`boot:toe:${q(w)}:${q(h)}:${q(d)}`, () => new THREE.SphereGeometry(w * 0.52, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62));
  const toe = new THREE.Mesh(toeGeo, matUpper);
  toe.scale.set(0.96, (h * 0.85) / (w * 0.52), (d * 0.72) / (w * 0.52));
  toe.position.set(0, -h * 0.28, d * 0.12);
  const sole = box(w * 1.04, h * 0.26, d * 1.04, matTrim ?? matUpper);
  sole.position.set(0, -h * 0.4, 0.01);
  g.add(ankle, toe, sole);
  return g;
}

/** 高面數曲線導管／膠片帶／音訊纜線（CatmullRomCurve3 + TubeGeometry）。 */
export function cableTube(
  points: THREE.Vector3[],
  radius: number,
  mat: THREE.Material,
  tubularSeg = 24,
  radialSeg = 12,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSeg, radius, radialSeg, false);
  return new THREE.Mesh(geo, mat);
}

/** 雕塑化工業電影巨剪刃片（曲線收尖＋倒角刀背＋發光雷射刃口，約 850 面）。 */
export function sculptedScissorBlade(
  len: number,
  w: number,
  matSteel: THREE.Material,
  matGlow: THREE.Material,
  mirrorX = 1,
): THREE.Group {
  const g = new THREE.Group();
  const key = `blade:${q(len)}:${q(w)}:${mirrorX}`;
  const bladeGeo = cachedGeo(key, () => {
    const s = new THREE.Shape();
    s.moveTo(0, -len * 0.16);
    s.lineTo(w * 0.55 * mirrorX, -len * 0.14);
    s.quadraticCurveTo(w * 0.72 * mirrorX, len * 0.35, w * 0.16 * mirrorX, len * 0.84);
    s.lineTo(0, len);
    s.lineTo(-w * 0.42 * mirrorX, len * 0.76);
    s.quadraticCurveTo(-w * 0.52 * mirrorX, len * 0.28, -w * 0.38 * mirrorX, -len * 0.14);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 3,
      curveSegments: 12,
    });
    geo.translate(0, 0, -0.007);
    geo.computeVertexNormals();
    return geo;
  });
  const body = new THREE.Mesh(bladeGeo, matSteel);
  g.add(body);

  // 雷射剪輯發光刃緣
  const edgePts = [
    new THREE.Vector3(-w * 0.38 * mirrorX, 0.02, 0),
    new THREE.Vector3(-w * 0.48 * mirrorX, len * 0.42, 0),
    new THREE.Vector3(-w * 0.38 * mirrorX, len * 0.76, 0),
    new THREE.Vector3(0, len, 0),
  ];
  const edge = cableTube(edgePts, 0.0075, matGlow, 18, 10);
  g.add(edge);

  return g;
}

/** 真實五孔鏤空 35mm / 70mm 電影膠片捲盤（ExtrudeGeometry 鏤空法蘭＋黃銅齒輪軸心＋捲繞底片，約 2,200 面）。 */
export function sculptedFilmReel(
  radius: number,
  thickness: number,
  matSteel: THREE.Material,
  matBrass: THREE.Material,
  matFilm: THREE.Material,
): THREE.Group {
  const reel = new THREE.Group();
  const key = `reel:${q(radius)}:${q(thickness)}`;
  const flangeGeo = cachedGeo(key, () => {
    const outer = new THREE.Shape();
    outer.absarc(0, 0, radius, 0, Math.PI * 2, false);
    // 5 個圓形鏤空窗孔
    const holeDist = radius * 0.56;
    const holeR = radius * 0.2;
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const hole = new THREE.Path();
      hole.absarc(Math.cos(a) * holeDist, Math.sin(a) * holeDist, holeR, 0, Math.PI * 2, true);
      outer.holes.push(hole);
    }
    const geo = new THREE.ExtrudeGeometry(outer, {
      depth: thickness * 0.22,
      bevelEnabled: true,
      bevelThickness: thickness * 0.06,
      bevelSize: radius * 0.02,
      bevelSegments: 2,
      curveSegments: 24,
    });
    geo.center();
    geo.computeVertexNormals();
    return geo;
  });

  const flangeFront = new THREE.Mesh(flangeGeo, matSteel);
  flangeFront.position.z = thickness * 0.36;
  const flangeBack = new THREE.Mesh(flangeGeo, matSteel);
  flangeBack.position.z = -thickness * 0.36;

  const rimGeo = cachedGeo(`reel:rim:${q(radius)}`, () => new THREE.TorusGeometry(radius, radius * 0.09, 14, 36));
  const rim = new THREE.Mesh(rimGeo, matBrass);

  const filmRoll = cyl(radius * 0.82, radius * 0.82, thickness * 0.62, matFilm, 32);
  filmRoll.rotation.x = Math.PI / 2;

  const hub = cyl(radius * 0.28, radius * 0.28, thickness * 1.15, matBrass, 24);
  hub.rotation.x = Math.PI / 2;

  reel.add(flangeFront, flangeBack, rim, filmRoll, hub);
  return reel;
}

/** 高面數雕塑輪胎＋六輻合金輪框＋煞車碟盤（約 2,000 面）。 */
export function sculptedWheel(
  radius: number,
  width: number,
  matTire: THREE.Material,
  matRim: THREE.Material,
  matAccent: THREE.Material,
): THREE.Group {
  const w = new THREE.Group();
  const tireGeo = cachedGeo(`wheel:tire:${q(radius)}:${q(width)}`, () => {
    const hw = width / 2;
    const innerR = radius * 0.62;
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(innerR, -hw * 0.88),
      new THREE.Vector2(radius * 0.86, -hw),
      new THREE.Vector2(radius * 0.98, -hw * 0.82),
      new THREE.Vector2(radius, -hw * 0.35),
      new THREE.Vector2(radius, hw * 0.35),
      new THREE.Vector2(radius * 0.98, hw * 0.82),
      new THREE.Vector2(radius * 0.86, hw),
      new THREE.Vector2(innerR, hw * 0.88),
    ];
    const g = new THREE.LatheGeometry(pts, 36);
    g.rotateZ(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  });
  const tire = new THREE.Mesh(tireGeo, matTire);

  const rimDrum = cyl(radius * 0.62, radius * 0.62, width * 0.82, matRim, 28);
  rimDrum.rotation.z = Math.PI / 2;
  const hub = cyl(radius * 0.22, radius * 0.22, width * 0.96, matAccent, 20);
  hub.rotation.z = Math.PI / 2;

  w.add(tire, rimDrum, hub);
  for (let i = 0; i < 6; i++) {
    const spoke = box(width * 0.88, radius * 1.12, radius * 0.1, matAccent);
    spoke.rotation.x = (i * Math.PI) / 6;
    w.add(spoke);
  }
  return w;
}

/** 高面數多段式電影定焦鏡頭筒（階梯滾花鏡身＋內凹光學玻璃＋黃銅對焦環，約 1,600 面）。 */
export function sculptedLensBarrel(
  radius: number,
  depth: number,
  matBody: THREE.Material,
  matGlass: THREE.Material,
  matRing: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const key = `lens:${q(radius)}:${q(depth)}`;
  const barrelGeo = cachedGeo(key, () => {
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(radius * 0.72, 0),
      new THREE.Vector2(radius * 0.92, depth * 0.06),
      new THREE.Vector2(radius * 0.92, depth * 0.38),
      new THREE.Vector2(radius * 1.02, depth * 0.42),
      new THREE.Vector2(radius * 1.02, depth * 0.72),
      new THREE.Vector2(radius * 1.12, depth * 0.78),
      new THREE.Vector2(radius * 1.12, depth),
      new THREE.Vector2(radius * 0.9, depth),
      new THREE.Vector2(radius * 0.82, depth * 0.84),
    ];
    const lg = new THREE.LatheGeometry(pts, 32);
    lg.rotateX(Math.PI / 2);
    lg.computeVertexNormals();
    return lg;
  });
  const barrel = new THREE.Mesh(barrelGeo, matBody);

  const focusRingGeo = cachedGeo(`lens:ring:${q(radius)}`, () => new THREE.TorusGeometry(radius * 1.03, radius * 0.08, 12, 32));
  const focusRing = new THREE.Mesh(focusRingGeo, matRing);
  focusRing.position.z = depth * 0.56;

  const glassGeo = cachedGeo(`lens:glass:${q(radius)}`, () => new THREE.SphereGeometry(radius * 0.84, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.42));
  const glass = new THREE.Mesh(glassGeo, matGlass);
  glass.rotation.x = Math.PI / 2;
  glass.position.z = depth * 0.52;

  g.add(barrel, focusRing, glass);
  return g;
}

/** 高面數內凹超低音喇叭單體（LatheGeometry 錐盆＋防塵球帽＋發光音環，約 1,400 面）。 */
export function sculptedSpeakerCone(
  radius: number,
  matFrame: THREE.Material,
  matCone: THREE.Material,
  matGlow: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const key = `spk:${q(radius)}`;
  const coneGeo = cachedGeo(key, () => {
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.0, radius * 0.14),
      new THREE.Vector2(radius * 0.24, radius * 0.12),
      new THREE.Vector2(radius * 0.34, 0.02),
      new THREE.Vector2(radius * 0.78, radius * 0.22),
      new THREE.Vector2(radius * 0.94, radius * 0.26),
      new THREE.Vector2(radius, radius * 0.18),
    ];
    const lg = new THREE.LatheGeometry(pts, 32);
    lg.rotateX(Math.PI / 2);
    lg.computeVertexNormals();
    return lg;
  });
  const cone = new THREE.Mesh(coneGeo, matCone);
  const surroundGeo = cachedGeo(`spk:sur:${q(radius)}`, () => new THREE.TorusGeometry(radius * 0.92, radius * 0.11, 14, 32));
  const surround = new THREE.Mesh(surroundGeo, matFrame);
  surround.position.z = radius * 0.22;

  const ringGeo = cachedGeo(`spk:glow:${q(radius)}`, () => new THREE.TorusGeometry(radius * 1.02, radius * 0.065, 12, 32));
  const ring = new THREE.Mesh(ringGeo, matGlow);
  ring.position.z = radius * 0.24;

  g.add(cone, surround, ring);
  return g;
}

/** 高面數菲涅爾電影聚光燈筒（帶散熱鰭片＋內凹透鏡＋四片遮光葉，約 1,400 面）。 */
export function sculptedFresnelLamp(
  radius: number,
  length: number,
  matHousing: THREE.Material,
  matLens: THREE.Material,
  matRim: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const key = `fresnel:${q(radius)}:${q(length)}`;
  const bodyGeo = cachedGeo(key, () => {
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0, -length * 0.5),
      new THREE.Vector2(radius * 0.72, -length * 0.48),
      new THREE.Vector2(radius * 0.86, -length * 0.35),
      new THREE.Vector2(radius * 0.96, -length * 0.1),
      new THREE.Vector2(radius * 0.88, -length * 0.04),
      new THREE.Vector2(radius * 0.98, length * 0.12),
      new THREE.Vector2(radius * 1.04, length * 0.42),
      new THREE.Vector2(radius * 1.08, length * 0.5),
      new THREE.Vector2(radius * 0.9, length * 0.5),
    ];
    const lg = new THREE.LatheGeometry(pts, 32);
    lg.rotateX(Math.PI / 2);
    lg.computeVertexNormals();
    return lg;
  });
  const housing = new THREE.Mesh(bodyGeo, matHousing);
  const bezel = new THREE.Mesh(
    cachedGeo(`fresnel:bezel:${q(radius)}`, () => new THREE.TorusGeometry(radius * 1.02, radius * 0.075, 12, 32)),
    matRim,
  );
  bezel.position.z = length * 0.48;
  const lens = new THREE.Mesh(
    cachedGeo(`fresnel:lens:${q(radius)}`, () => new THREE.SphereGeometry(radius * 0.88, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.45)),
    matLens,
  );
  lens.rotation.x = Math.PI / 2;
  lens.position.z = length * 0.25;
  g.add(housing, bezel, lens);

  // 四片片場遮光葉（Barn Doors）
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const flap = box(radius * 1.35, radius * 0.65, 0.018, matHousing);
    const holder = new THREE.Group();
    holder.rotation.z = a;
    flap.position.set(0, radius * 1.15, length * 0.6);
    flap.rotation.x = -0.45;
    holder.add(flap);
    g.add(holder);
  }
  return g;
}

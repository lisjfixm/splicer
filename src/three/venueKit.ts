import * as THREE from 'three';

/**
 * 跨場景共用的 PBR 材質工廠、Canvas 貼圖工廠與幾何 helper。
 * 對照 GDD §9.2 視覺：深靛藍雨夜、高飽和洋紅／翡翠霓虹、刻意穿幫的片場道具。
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
  // 水窪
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
  // 碎屑與裂縫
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
  // 垂直雨痕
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
  // 剝落塊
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
    map: opts.map,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    envMapIntensity: opts.envMapIntensity ?? 0.5,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}

// ---------- 幾何 helper ----------

export function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

export function cyl(rt: number, rb: number, h: number, mat: THREE.Material, seg = 16): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
}

/** 兩點之間拉一根細桿（支架／拉桿）。 */
export function barBetween(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 10), mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

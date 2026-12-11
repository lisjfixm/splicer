import * as THREE from 'three';

/**
 * 輕量戰鬥特效池：命中粒子爆發、揮砍弧形軌跡、拾取消散光環。
 * 粒子以單一 THREE.Points 緩衝池管理；弧光與光環走固定 Mesh 槽位池，
 * 共享幾何快取，避免每次出手重建 geometry／material。
 */

const MAX_PARTICLES = 256;
const MAX_ARCS = 12;
const MAX_RINGS = 8;

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  r: number; g: number; b: number;
}

interface ArcSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface RingSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
}

/** 三段普攻弧光：半徑／管粗／張角／基礎色／傾角（對照 §4.3 連段手感）。 */
const SLASH_STAGE = [
  {radius: 0.95, tube: 0.028, arc: Math.PI * 0.75, color: 0x9be8ff, tilt: -0.4},
  {radius: 1.05, tube: 0.034, arc: Math.PI * 0.9, color: 0xcdf3ff, tilt: -0.25},
  {radius: 1.18, tube: 0.046, arc: Math.PI * 1.05, color: 0xffb46a, tilt: -0.5},
] as const;

const CRIT_COLOR = 0xffd166;

export class FxPool {
  private points: THREE.Points;
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private col: Float32Array;
  private particles: Particle[] = [];

  private arcs: ArcSlot[] = [];
  private arcGeos = new Map<string, THREE.TorusGeometry>();

  private rings: RingSlot[] = [];
  private ringGeo: THREE.RingGeometry | null = null;

  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX_PARTICLES * 3);
    this.col = new Float32Array(MAX_PARTICLES * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.09,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    // 弧光槽位池：預設隱藏，出手時取用
    for (let i = 0; i < MAX_ARCS; i++) {
      const m = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(undefined, m);
      mesh.visible = false;
      scene.add(mesh);
      this.arcs.push({mesh, mat: m, active: false, life: 0, maxLife: 1, baseScale: 1});
    }

    // 拾取消散光環槽位池
    for (let i = 0; i < MAX_RINGS; i++) {
      const m = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(undefined, m);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({mesh, mat: m, active: false, life: 0, maxLife: 1});
    }
  }

  /** 於指定位置爆出一團粒子。 */
  burst(
    x: number,
    y: number,
    z: number,
    color: number,
    count: number,
    speed = 3,
    upward = 0.8,
  ): void {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      const v = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y, z,
        vx: Math.sin(phi) * Math.cos(theta) * v,
        vy: Math.cos(phi) * v * upward,
        vz: Math.sin(phi) * Math.sin(theta) * v,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        r: c.r, g: c.g, b: c.b,
      });
    }
  }

  /** 落地／拾取消散光環：短暫擴張淡出。 */
  burstRing(x: number, y: number, z: number, color: number, maxRadius = 1.0): void {
    const slot = this.rings.find((r) => !r.active) ?? this.rings[0];
    if (!slot) return;
    if (!this.ringGeo) this.ringGeo = new THREE.RingGeometry(0.28, 0.36, 64);
    slot.mesh.geometry = this.ringGeo;
    slot.mesh.position.set(x, y, z);
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.85;
    slot.mesh.scale.setScalar(0.4);
    slot.mesh.visible = true;
    slot.active = true;
    slot.life = 0.28;
    slot.maxLife = 0.28;
    slot.mesh.userData.maxRadius = maxRadius;
  }

  /**
   * 揮砍弧光：面向角度的半圓弧，短暫淡出。
   * @param sequence 普攻三段編號 0／1／2
   * @param combo 目前連擊層級（影響弧光放大倍率）
   */
  spawnSlash(
    x: number,
    y: number,
    z: number,
    facing: number,
    crit: boolean,
    sequence: 0 | 1 | 2 = 0,
    combo = 0,
  ): void {
    const stage = SLASH_STAGE[sequence] ?? SLASH_STAGE[0];
    const geoKey = `${sequence}-${crit ? 1 : 0}`;
    let geo = this.arcGeos.get(geoKey);
    if (!geo) {
      geo = new THREE.TorusGeometry(
        stage.radius,
        stage.tube + (crit ? 0.012 : 0),
        18,
        48,
        stage.arc,
      );
      this.arcGeos.set(geoKey, geo);
    }

    const slot = this.arcs.find((a) => !a.active) ?? this.arcs[0];
    if (!slot) return;
    slot.mesh.geometry = geo;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.y = facing;
    slot.mesh.rotation.z = stage.tilt;
    slot.mat.color.setHex(crit ? CRIT_COLOR : stage.color);
    slot.mat.opacity = 0.9;
    // 連擊層級：10 層以上略放大，20 層以上更明顯（§4.5 連擊評級）
    const comboScale = combo >= 20 ? 1.15 : combo >= 10 ? 1.08 : 1;
    slot.baseScale = comboScale;
    slot.mesh.scale.setScalar(comboScale);
    slot.mesh.visible = true;
    slot.active = true;
    slot.maxLife = 0.18 + sequence * 0.02;
    slot.life = slot.maxLife;
  }

  update(dt: number): void {
    // 粒子
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 4 * dt;
      const k = p.life / p.maxLife;
      const idx = i * 3;
      this.pos[idx] = p.x;
      this.pos[idx + 1] = p.y;
      this.pos[idx + 2] = p.z;
      this.col[idx] = p.r * k;
      this.col[idx + 1] = p.g * k;
      this.col[idx + 2] = p.b * k;
    }
    // 填滿剩餘槽位避免殘留
    for (let i = this.particles.length; i < MAX_PARTICLES; i++) {
      this.pos[i * 3 + 1] = -999;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;

    // 弧光淡出
    for (const arc of this.arcs) {
      if (!arc.active) continue;
      arc.life -= dt;
      const k = Math.max(0, arc.life / arc.maxLife);
      arc.mat.opacity = k * 0.9;
      arc.mesh.scale.setScalar(arc.baseScale * (1 + (1 - k) * 0.3));
      if (arc.life <= 0) {
        arc.active = false;
        arc.mesh.visible = false;
      }
    }

    // 光環擴張淡出
    for (const ring of this.rings) {
      if (!ring.active) continue;
      ring.life -= dt;
      const k = Math.max(0, ring.life / ring.maxLife);
      const target = 0.4 + (ring.mesh.userData.maxRadius as number) * (1 - k);
      ring.mesh.scale.setScalar(target);
      ring.mat.opacity = k * 0.85;
      if (ring.life <= 0) {
        ring.active = false;
        ring.mesh.visible = false;
      }
    }
  }

  dispose(): void {
    for (const g of this.arcGeos.values()) g.dispose();
    this.arcGeos.clear();
    this.ringGeo?.dispose();
    this.ringGeo = null;
    for (const arc of this.arcs) {
      this.scene.remove(arc.mesh);
      arc.mat.dispose();
    }
    this.arcs = [];
    for (const ring of this.rings) {
      this.scene.remove(ring.mesh);
      ring.mat.dispose();
    }
    this.rings = [];
    this.scene.remove(this.points);
    this.geo.dispose();
    const mat = this.points.material as THREE.Material;
    mat.dispose();
  }
}

import * as THREE from 'three';
import {disposeSceneRoot} from './disposeUtils';

/**
 * 輕量戰鬥特效池：命中粒子爆發、揮砍弧形軌跡。
 * 粒子以單一 THREE.Points 緩衝池管理，避免每幀重建物件；弧光為暫時 Mesh。
 */

const MAX_PARTICLES = 256;

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  r: number; g: number; b: number;
}

export class FxPool {
  private points: THREE.Points;
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private col: Float32Array;
  private particles: Particle[] = [];
  private arcs: {mesh: THREE.Mesh; life: number; maxLife: number}[] = [];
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
  }

  /** 於指定位置爆出一團粒子。 */
  burst(x: number, y: number, z: number, color: number, count: number, speed = 3): void {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      const v = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y, z,
        vx: Math.sin(phi) * Math.cos(theta) * v,
        vy: Math.cos(phi) * v * 0.8,
        vz: Math.sin(phi) * Math.sin(theta) * v,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        r: c.r, g: c.g, b: c.b,
      });
    }
  }

  /** 揮砍弧光：面向角度的半圓弧，短暫淡出。 */
  spawnSlash(x: number, y: number, z: number, facing: number, crit: boolean): void {
    const geo = new THREE.TorusGeometry(0.95, crit ? 0.045 : 0.028, 8, 24, Math.PI * 0.75);
    const mat = new THREE.MeshBasicMaterial({
      color: crit ? 0xffd166 : 0x9be8ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = facing;
    mesh.rotation.z = -0.4;
    this.scene.add(mesh);
    this.arcs.push({mesh, life: 0.18, maxLife: 0.18});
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
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const arc = this.arcs[i];
      arc.life -= dt;
      const k = Math.max(0, arc.life / arc.maxLife);
      const mat = arc.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = k * 0.9;
      arc.mesh.scale.setScalar(1 + (1 - k) * 0.3);
      if (arc.life <= 0) {
        disposeSceneRoot(arc.mesh, this.scene);
        this.arcs.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const arc of this.arcs) disposeSceneRoot(arc.mesh, this.scene);
    this.arcs = [];
    disposeSceneRoot(this.points, this.scene);
  }
}

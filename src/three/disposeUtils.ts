import * as THREE from 'three';

const TEXTURE_KEYS = [
  'map',
  'lightMap',
  'bumpMap',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'displacementMap',
  'alphaMap',
  'envMap',
  'specularMap',
] as const;

/** Dispose a material's textures once per sweep; shared GPU buffers released only first time. */
export function disposeMaterialTexturesOnce(mat: THREE.Material, disposedTex: Set<THREE.Texture>): void {
  const record = mat as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    const tex = record[key];
    if (tex instanceof THREE.Texture && !disposedTex.has(tex)) {
      disposedTex.add(tex);
      tex.dispose();
    }
  }
}

/** Release InstancedMesh per-instance matrix/color buffers (geometry dispose does not cover them). */
export function disposeInstancedAttributes(mesh: THREE.InstancedMesh): void {
  mesh.instanceMatrix?.dispose();
  if (mesh.instanceColor) mesh.instanceColor.dispose();
}

interface Traversable {
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
}

/** Traverse an object tree and release owned geometries/materials (shared within tree safe). */
export function disposeObjectTree(root: THREE.Object3D): void {
  const disposedGeo = new Set<THREE.BufferGeometry>();
  const disposedMat = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const node = obj as unknown as Traversable;
    if (obj instanceof THREE.InstancedMesh) disposeInstancedAttributes(obj);

    if (!(obj instanceof THREE.Sprite) && node.geometry && !node.geometry.userData?.sharedCached && !disposedGeo.has(node.geometry)) {
      disposedGeo.add(node.geometry);
      node.geometry.dispose();
    }

    const material = node.material;
    if (!material) return;
    const mats = Array.isArray(material) ? material : [material];
    for (const m of mats) {
      if (!m || disposedMat.has(m)) continue;
      disposedMat.add(m);
      disposeMaterialTexturesOnce(m, disposedTex);
      m.dispose();
    }
  });
}

/** Dispose the whole mounted root, then detach it from the scene graph. */
export function disposeSceneRoot(root: THREE.Object3D, scene: THREE.Scene): void {
  disposeObjectTree(root);
  scene.remove(root);
}

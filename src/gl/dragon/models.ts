// 纸龙与石峰的成品模型。载入时摆正朝向、换成骨架用的尺寸，再补一层焊接法线给墨线外壳。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { publicURL } from '../../core/assets';

export type Part = 'head' | 'body' | 'claw' | 'arm' | 'tail' | 'peak';
export interface Model { geometry: THREE.BufferGeometry; hull: THREE.BufferGeometry; map: THREE.Texture | null; rough: THREE.Texture | null; box: THREE.Box3 }
export type Models = Record<Part, Model>;

/**
 * turn 把模型转到骨架坐标：z 朝前（吻部、爪尖、龙尾末端），y 朝背脊。
 * size 是 axis 方向上的总长，at 是原点落在包围盒里的比例位置。
 */
const FIT: Record<Part, { turn: [number, number, number]; axis: 'x' | 'y' | 'z'; size: number; at: [number, number, number]; stretch?: [number, number, number] }> = {
  head: { turn: [0, 0, 0], axis: 'x', size: 232, at: [.5, .52, .42] },
  body: { turn: [0, Math.PI, 0], axis: 'z', size: 118, at: [.5, .44, .5], stretch: [1.36, 1.26, 1] },
  claw: { turn: [-Math.PI / 2, 0, 0], axis: 'z', size: 128, at: [.5, .5, .06] },
  arm: { turn: [0, 0, 0], axis: 'z', size: 74, at: [.5, .42, .12], stretch: [1.35, 1.35, 1] },
  tail: { turn: [-Math.PI / 2, 0, 0], axis: 'z', size: 215, at: [.5, .5, .04], stretch: [1, .55, 1] },
  peak: { turn: [-.28, 0, 0], axis: 'x', size: 232, at: [.5, .80, .5], stretch: [1, 1.22, 1] },
};

function bake(mesh: THREE.Mesh, part: Part): Model {
  const fit = FIT[part], g = mesh.geometry.clone();
  g.applyMatrix4(mesh.matrixWorld);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...fit.turn, 'YXZ')));
  g.computeBoundingBox();
  const s = g.boundingBox!.getSize(new THREE.Vector3()), k = fit.size / s[fit.axis], q = fit.stretch ?? [1, 1, 1], b = g.boundingBox!.min;
  g.translate(-b.x - s.x * fit.at[0], -b.y - s.y * fit.at[1], -b.z - s.z * fit.at[2]);
  g.scale(k * q[0], k * q[1], k * q[2]);
  g.computeBoundingBox();
  const p = new THREE.BufferGeometry();
  p.setAttribute('position', g.getAttribute('position').clone());
  if (g.index) p.setIndex(g.index.clone());
  const hull = mergeVertices(p, .12);
  hull.computeVertexNormals();
  const m = mesh.material as THREE.MeshStandardMaterial;
  return { geometry: part === 'peak' ? shards(g) : g, hull, map: m.map, rough: m.roughnessMap, box: g.boundingBox! };
}

/** 二十六块崩石。大小不一，棱角分明，和山体的碎片共用落点。 */
export function boulders(peak: Model) {
  const out: THREE.BufferGeometry[] = [], v = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.55; return s - Math.floor(s); };
  seedsOf(peak.box).forEach((s, i) => {
    const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), p = g.getAttribute('position'), r = 13 + 24 * v(i, 5) ** 1.6;
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j), y = p.getY(j), z = p.getZ(j), k = r * (.72 + .5 * Math.abs(Math.sin(x * 3.1 + i) * Math.cos(y * 2.7 - i) + .4 * Math.sin(z * 4.3 + i * 2)));
      p.setXYZ(j, s[0] + x * k * (1 + .5 * v(i, 6)), s[1] + y * k * 1.25, s[2] + z * k);
    }
    g.computeVertexNormals(); g.deleteAttribute('uv');
    const a = new Float32Array(p.count * 4);
    for (let j = 0; j < p.count; j++) a.set(s, j * 4);
    g.setAttribute('shard', new THREE.BufferAttribute(a, 4));
    out.push(g);
  });
  return mergeGeometries(out);
}

function seedsOf(box: THREE.Box3) {
  const v = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.55; return s - Math.floor(s); };
  return Array.from({ length: 26 }, (_, i) => [
    THREE.MathUtils.lerp(box.min.x, box.max.x, .15 + .7 * v(i, 1)), THREE.MathUtils.lerp(box.min.y, box.max.y, i / 30), THREE.MathUtils.lerp(box.min.z, box.max.z, .15 + .7 * v(i, 2)), v(i, 3)]);
}

/** 石峰碎开时按块飞。每个三角记住自己属于哪一块、那一块的中心在哪。 */
function shards(source: THREE.BufferGeometry) {
  const g = source.index ? source.toNonIndexed() : source, p = g.getAttribute('position'), box = source.boundingBox!;
  const seeds = seedsOf(box);
  const out = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    let best = seeds[0], d = Infinity;
    for (const s of seeds) { const e = (s[0] - x) ** 2 + (s[1] - y) ** 2 + (s[2] - z) ** 2; if (e < d) { d = e; best = s; } }
    for (let k = 0; k < 3; k++) out.set(best, (i + k) * 4);
  }
  g.setAttribute('shard', new THREE.BufferAttribute(out, 4));
  g.computeBoundingBox();
  return g;
}

export async function loadModels(): Promise<Models> {
  const loader = new GLTFLoader(), out = {} as Models;
  await Promise.all((Object.keys(FIT) as Part[]).map(async part => {
    const { scene } = await loader.loadAsync(publicURL(`art/dragon3d/${part}.glb`));
    scene.updateMatrixWorld(true);
    let mesh: THREE.Mesh | undefined;
    scene.traverse(o => { if ((o as THREE.Mesh).isMesh) mesh ??= o as THREE.Mesh; });
    out[part] = bake(mesh!, part);
    for (const t of [out[part].map, out[part].rough]) if (t) t.anisotropy = 8;
  }));
  return out;
}

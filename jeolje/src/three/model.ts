// GLB 읽기, 형식 확인, 크기·방향 정규화, 메모리 정리
import { Box3, BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshStandardMaterial, Texture, Vector3, type Material, type Object3D } from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { MuscleId } from '@/types';
import { autoMode, meshToMuscle } from './anchors';

export const DEFAULT_MODEL_URL = `${import.meta.env.BASE_URL}models/muscle_body.glb?v=${__MODEL_V__}`;
export type PartKind = 'muscle' | 'other' | 'still';
export interface Part { name: string; kind: PartKind; muscle: MuscleId | null; geometry: BufferGeometry; map: Texture | null; normalMap: Texture | null; axis: Vector3; flat: Vector3; center: Vector3; side: 1 | -1 }
export interface LoadedModel { parts: Part[]; auto: 'mesh' | 'anchor'; triangles: number; yawDeg: number; baked: boolean; sourceSize: Vector3; dispose: () => void }
export class ModelError extends Error {
  constructor(public code: 'missing' | 'offline' | 'format' | 'parse', message: string) { super(message); }
}
/** 없는 파일에 HTML을 돌려주는 서버가 있어 앞 4바이트를 직접 본다. */
export const isGlb = (b: ArrayBuffer) => b.byteLength > 20 && String.fromCharCode(...new Uint8Array(b, 0, 4)) === 'glTF';

export async function fetchDefault(): Promise<ArrayBuffer> {
  let r: Response;
  try { r = await fetch(DEFAULT_MODEL_URL); } catch { throw new ModelError('offline', '3D 모델은 처음 한 번 인터넷에 연결해야 받을 수 있음'); }
  const b = r.ok ? await r.arrayBuffer() : new ArrayBuffer(0);
  if (!isGlb(b)) throw new ModelError('missing', '기본 3D 모델 파일이 없음');
  return b;
}
async function fetchShade(glbBytes: number): Promise<Uint8Array | null> {
  try {
    const r = await fetch(DEFAULT_MODEL_URL.replace(/\.glb/, '.shade.bin'));
    if (!r.ok) return null;
    const b = await r.arrayBuffer(); const v = new DataView(b);
    if (b.byteLength < 12 || String.fromCharCode(...new Uint8Array(b, 0, 4)) !== 'JSH1' || v.getUint32(4, true) !== glbBytes) return null;
    return new Uint8Array(b, 12);
  } catch { return null; }
}

const STILL = /^body_(bone|skin)/i;
const toFloat = (a: BufferAttribute | { count: number; getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number }) => {
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return new BufferAttribute(out, 3);
};
/** 근육이 가장 길게 뻗은 방향(axis)과 가장 얇은 방향(flat). 결 무늬의 방향으로 쓴다. */
function mainAxis(g: BufferGeometry): { axis: Vector3; flat: Vector3; center: Vector3 } {
  const p = g.getAttribute('position'); const n = p.count; const step = Math.max(1, Math.floor(n / 800));
  const c = new Vector3(); const v = new Vector3(); let k = 0;
  for (let i = 0; i < n; i += step) { c.add(v.fromBufferAttribute(p, i)); k++; }
  c.divideScalar(k);
  const m = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i += step) { v.fromBufferAttribute(p, i).sub(c); m[0] += v.x * v.x; m[1] += v.x * v.y; m[2] += v.x * v.z; m[3] += v.y * v.y; m[4] += v.y * v.z; m[5] += v.z * v.z; }
  const mul = (a: Vector3) => new Vector3(m[0] * a.x + m[1] * a.y + m[2] * a.z, m[1] * a.x + m[3] * a.y + m[4] * a.z, m[2] * a.x + m[4] * a.y + m[5] * a.z);
  let axis = new Vector3(0.3, 1, 0.2); let flat = new Vector3(0.4, 0.1, 1); const tr = m[0] + m[3] + m[5];
  for (let i = 0; i < 24; i++) axis = mul(axis).normalize();
  for (let i = 0; i < 48; i++) flat = flat.clone().multiplyScalar(tr).sub(mul(flat)).normalize();
  return { axis, flat, center: c };
}

export async function parseModel(buffer: ArrayBuffer, yawDeg = 0, shade: Uint8Array | null = null): Promise<LoadedModel> {
  if (!isGlb(buffer)) throw new ModelError('format', 'GLB 파일이 아님');
  const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
  let root: Object3D;
  try { root = (await loader.parseAsync(buffer, '')).scene; } catch (e) { throw new ModelError('parse', `모델을 읽지 못함: ${e instanceof Error ? e.message : String(e)}`); } finally { draco.dispose(); }
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse((o) => { if ((o as Mesh).isMesh && (o as Mesh).geometry.getAttribute('position')) meshes.push(o as Mesh); });
  if (!meshes.length) throw new ModelError('parse', '모델 안에 표면이 없음');

  const box = new Box3(); const keep = new Set<Texture>();
  const parts = meshes.map((mesh): Part => {
    const src = mesh.geometry; const g = new BufferGeometry();
    // 압축·양자화된 좌표도 실수로 풀어 두어야 정규화할 때 값이 잘리지 않는다.
    g.setAttribute('position', toFloat(src.getAttribute('position') as BufferAttribute));
    if (src.getAttribute('normal')) g.setAttribute('normal', toFloat(src.getAttribute('normal') as BufferAttribute));
    if (src.getAttribute('uv')) g.setAttribute('uv', src.getAttribute('uv'));
    if (src.getAttribute('color')) g.setAttribute('color', src.getAttribute('color'));
    if (src.index) g.setIndex(src.index);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.applyMatrix4(mesh.matrixWorld);
    g.computeBoundingBox(); box.union(g.boundingBox!);
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshStandardMaterial;
    const name = mesh.name || mesh.parent?.name || '';
    const muscle = meshToMuscle(name) ?? meshToMuscle(mesh.parent?.name ?? '');
    [mat.map, mat.normalMap].forEach((t) => t && keep.add(t));
    return { name, muscle, kind: muscle ? 'muscle' : STILL.test(name) ? 'still' : 'other', geometry: g, map: mat.map ?? null, normalMap: mat.normalMap ?? null, axis: new Vector3(0, 1, 0), flat: new Vector3(0, 0, 1), center: new Vector3(), side: 1 };
  });
  for (const m of meshes) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) disposeMaterial(mat, keep);

  const size = box.getSize(new Vector3());
  const count = parts.reduce((a, p) => a + p.geometry.getAttribute('position').count, 0);
  const baked = !!shade && shade.length === count * 2;
  const metres = 1 / Math.max(size.y, 1e-6);
  let o = 0;
  for (const p of parts) {
    const n = p.geometry.getAttribute('position').count; const s = new Float32Array(n * 2);
    // 피부는 여러 조각이 겹쳐 있어 경계에 검은 점이 생기지 않게 바닥값을 둔다.
    const floor = /skin/i.test(p.name) ? 0.6 : 0;
    for (let i = 0; i < n; i++) { s[i * 2] = baked ? Math.max(floor, shade![(o + i) * 2] / 255) : 1; s[i * 2 + 1] = baked ? (shade![(o + i) * 2 + 1] / 10000) * metres : 0.012; }
    p.geometry.setAttribute('aShade', new BufferAttribute(s, 2)); o += n;
  }
  const model: LoadedModel = {
    parts, auto: autoMode(parts.map((p) => p.muscle ?? p.name)), yawDeg: 0, baked, sourceSize: size,
    triangles: Math.round(parts.reduce((a, p) => a + (p.geometry.index?.count ?? p.geometry.getAttribute('position').count) / 3, 0)),
    dispose: () => { parts.forEach((p) => p.geometry.dispose()); keep.forEach((t) => t.dispose()); },
  };
  normalize(model, yawDeg);
  return model;
}
function disposeMaterial(m: Material, keep: Set<Texture>) {
  for (const v of Object.values(m)) if (v instanceof Texture && !keep.has(v)) v.dispose();
  m.dispose();
}

/** 키 1.0, 발바닥 y=0, 중심 x=z=0, 정면 +Z로 맞춘다. 회전만 바꿀 때도 다시 쓴다. */
export function normalize(m: LoadedModel, yawDeg: number) {
  const turn = new Matrix4().makeRotationY(((yawDeg - m.yawDeg) * Math.PI) / 180);
  const box = new Box3();
  for (const p of m.parts) { p.geometry.applyMatrix4(turn); p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox!); }
  const c = box.getCenter(new Vector3()); const k = 1 / Math.max(box.max.y - box.min.y, 1e-6);
  const fit = new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  for (const p of m.parts) {
    p.geometry.applyMatrix4(fit); p.geometry.computeBoundingBox(); p.geometry.computeBoundingSphere();
    Object.assign(p, mainAxis(p.geometry)); p.side = p.center.x >= 0 ? 1 : -1;
  }
  m.yawDeg = yawDeg;
}

// 탭을 오갈 때마다 다시 해석하지 않도록 마지막 모델 하나만 기억한다. GPU 버퍼는 화면을 떠날 때 따로 비운다.
let cached: { key: string; load: Promise<LoadedModel> } | null = null;
export async function getModel(key: string, blob: Blob | null, yawDeg: number): Promise<LoadedModel> {
  if (cached?.key !== key) {
    const old = cached;
    const load = (async () => {
      const buffer = blob ? await blob.arrayBuffer() : await fetchDefault();
      return parseModel(buffer, yawDeg, blob ? null : await fetchShade(buffer.byteLength));
    })();
    cached = { key, load };
    load.then(() => old?.load.then((m) => m.dispose(), () => {}), () => { if (cached?.load === load) cached = null; });
  }
  const model = await cached!.load;
  if (model.yawDeg !== yawDeg) normalize(model, yawDeg);
  return model;
}

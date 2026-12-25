#!/usr/bin/env node
// 기본 모델의 정점마다 (1) 골의 어두움과 (2) 안쪽으로 움직일 수 있는 여유를 미리 계산한다.
// 원본 GLB는 바꾸지 않는다. 사용: node scripts/bake-body-shade.mjs [public/models/muscle_body.glb]
// 출력 .shade.bin: 'JSH1', GLB 바이트 수(u32), 정점 수(u32), 정점마다 [밝기 0~255, 여유 0.1mm 단위 0~255]
import { readFile, writeFile } from 'node:fs/promises';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const file = process.argv[2] ?? 'public/models/muscle_body.glb';
const RAYS = 48; const REACH = 0.22; // m
const buf = await readFile(file);
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString());
const bin = buf.subarray(20 + jsonLen + 8);
const TYPES = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array };
const N = { SCALAR: 1, VEC3: 3, VEC4: 4 };
const read = (i) => {
  const a = gltf.accessors[i]; const v = gltf.bufferViews[a.bufferView]; const T = TYPES[a.componentType];
  if (v.byteStride && v.byteStride !== N[a.type] * T.BYTES_PER_ELEMENT) throw new Error('끼워 넣은 버퍼는 지원하지 않음');
  const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); const len = a.count * N[a.type] * T.BYTES_PER_ELEMENT;
  return new T(new Uint8Array(bin.subarray(at, at + len)).buffer);
};
const parts = gltf.nodes.filter((n) => n.mesh != null).map((n) => {
  const p = gltf.meshes[n.mesh].primitives[0];
  if (n.matrix || n.rotation || n.scale || n.translation) throw new Error('노드 변환이 있는 모델은 지원하지 않음');
  return { name: n.name, pos: read(p.attributes.POSITION), nor: read(p.attributes.NORMAL), idx: Uint32Array.from(read(p.indices)) };
});
const bvh = (list) => {
  const count = list.reduce((a, p) => a + p.pos.length, 0);
  const pos = new Float32Array(count); const idx = [];
  let o = 0;
  for (const p of list) { pos.set(p.pos, o); for (const i of p.idx) idx.push(i + o / 3); o += p.pos.length; }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(new BufferAttribute(Uint32Array.from(idx), 1));
  return new MeshBVH(g);
};
const all = bvh(parts); const bone = bvh(parts.filter((p) => p.name === 'body_bone'));

// 코사인 분포 반구 표본
const golden = Math.PI * (3 - Math.sqrt(5));
const dirs = Array.from({ length: RAYS }, (_, i) => { const u = (i + 0.5) / RAYS; const r = Math.sqrt(u); const a = i * golden; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]; });
const ray = new Ray(); const n = new Vector3(); const t = new Vector3(); const b = new Vector3(); const p = new Vector3();
const smooth = (part, v, rounds, keepMin) => {
  let cur = Float32Array.from(v);
  for (let k = 0; k < rounds; k++) {
    const sum = Float32Array.from(cur); const c = new Float32Array(cur.length).fill(1);
    for (let i = 0; i < part.idx.length; i += 3) for (const [x, y] of [[0, 1], [1, 2], [2, 0]]) { const A = part.idx[i + x]; const B = part.idx[i + y]; sum[A] += cur[B]; sum[B] += cur[A]; c[A]++; c[B]++; }
    cur = cur.map((_, i) => (keepMin ? Math.min(v[i], sum[i] / c[i]) : sum[i] / c[i]));
  }
  return cur;
};
const chunks = [];
const t0 = Date.now();
for (const part of parts) {
  const count = part.pos.length / 3; const own = bvh([part]);
  const ao = new Float32Array(count); const room = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    p.fromArray(part.pos, i * 3); n.fromArray(part.nor, i * 3).normalize();
    t.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize(); b.crossVectors(n, t);
    let open = 0;
    for (const [x, y, z] of dirs) {
      ray.direction.set(t.x * x + b.x * y + n.x * z, t.y * x + b.y * y + n.y * z, t.z * x + b.z * y + n.z * z);
      ray.origin.copy(p).addScaledVector(n, 0.0006);
      const h = all.raycastFirst(ray, DoubleSide, 0, REACH);
      open += h ? Math.min(1, (h.distance / REACH) ** 0.6) : 1;
    }
    ao[i] = open / RAYS;
    ray.direction.copy(n).negate(); ray.origin.copy(p).addScaledVector(n, -0.0004);
    const self = own.raycastFirst(ray, DoubleSide, 0, 0.2); const hit = bone.raycastFirst(ray, DoubleSide, 0, 0.2);
    room[i] = Math.max(0, Math.min(0.025, self ? self.distance * 0.42 : 0.025, part.name !== 'body_bone' && hit ? hit.distance - 0.002 : 0.025));
  }
  // 겹친 피부 조각 사이에 숨은 정점이 검은 점으로 보이지 않게 피부와 뼈는 더 넓게 고른다.
  const still = /^body_(skin|bone)/.test(part.name);
  const A = still ? smooth(part, ao, 3, false).map((v, i) => Math.max(v, ao[i])) : smooth(part, ao, 2, false); const R = smooth(part, room, 4, true);
  const out = Buffer.alloc(count * 2);
  for (let i = 0; i < count; i++) { out[i * 2] = Math.round(Math.min(1, A[i]) * 255); out[i * 2 + 1] = Math.min(255, Math.floor(R[i] * 10000)); }
  chunks.push(out);
}
const head = Buffer.alloc(12); head.write('JSH1', 0, 'ascii'); head.writeUInt32LE(buf.length, 4); head.writeUInt32LE(chunks.reduce((a, c) => a + c.length / 2, 0), 8);
const out = file.replace(/\.glb$/, '.shade.bin');
await writeFile(out, Buffer.concat([head, ...chunks]));
console.log(`${out}: 정점 ${head.readUInt32LE(8)}개, ${((Date.now() - t0) / 1000).toFixed(0)}초`);

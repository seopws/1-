import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { anchorArea, autoMode, DEFAULT_ANCHORS, meshToMuscle, mirrored, parseAnchors, stringifyAnchors } from '@/three/anchors';
import { isGlb, ModelError, normalize, parseModel } from '@/three/model';
import type { Anchor } from '@/types';

const file = (p: string) => { const b = readFileSync(new URL(`../public/models/${p}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

describe('앵커', () => {
  it('복사한 JSON을 그대로 다시 읽는다', () => expect(parseAnchors(stringifyAnchors(DEFAULT_ANCHORS))).toEqual(DEFAULT_ANCHORS));
  it('좌우로 복제하고 64개를 넘기지 않는다', () => {
    expect(mirrored(DEFAULT_ANCHORS)).toHaveLength(42);
    expect(mirrored(Array.from({ length: 40 }, () => DEFAULT_ANCHORS[0]))).toHaveLength(64);
  });
  it('잘못된 JSON은 몇 번째가 틀렸는지 알려준다', () => {
    expect(() => parseAnchors('{')).toThrow('JSON 형식이 아님');
    expect(() => parseAnchors('{}')).toThrow('배열이 아님');
    const bad = (p: object) => JSON.stringify([DEFAULT_ANCHORS[0], { ...DEFAULT_ANCHORS[1], ...p }]);
    expect(() => parseAnchors(bad({ muscle: 'tail' }))).toThrow('2번째');
    expect(() => parseAnchors(bad({ p: [1, 2] }))).toThrow('좌표');
    expect(() => parseAnchors(bad({ r: 0 }))).toThrow('반경');
    expect(() => parseAnchors(bad({ side: 'up' }))).toThrow('방향');
  });
  it('면적은 π(반경×키)²의 좌우 합이고 등 가운데는 두 앵커를 합친다', () => {
    expect(anchorArea('chest', 167)).toBeCloseTo(2 * Math.PI * (0.055 * 167) ** 2, 6);
    expect(anchorArea('upper_back', 167)).toBeCloseTo(4 * Math.PI * (0.055 * 167) ** 2, 6);
    expect(anchorArea('traps', 167)).toBe(anchorArea('upper_back', 167));
    expect(anchorArea('chest', 167, [] as Anchor[])).toBe(anchorArea('chest', 167));
  });
});

describe('메시 이름', () => {
  it('접미사를 떼어 부위로 바꾼다', () => {
    expect(meshToMuscle('quads_l')).toBe('quads'); expect(meshToMuscle('chest_upper_r')).toBe('chest_upper'); expect(meshToMuscle('abs')).toBe('abs');
    expect(meshToMuscle('body_bone')).toBeNull(); expect(meshToMuscle('Mesh_0')).toBeNull();
  });
  it('서로 다른 근육이 6개 이상이면 분리 메시', () => {
    const six = ['quads_l', 'quads_r', 'abs', 'chest_l', 'lats_l', 'biceps_l'];
    expect(autoMode(six)).toBe('anchor'); expect(autoMode([...six, 'triceps_r'])).toBe('mesh');
  });
});

describe('GLB', () => {
  it('앞 4바이트로 형식을 확인한다', async () => {
    const html = new TextEncoder().encode('<!doctype html><html><body></body></html>').buffer as ArrayBuffer;
    expect(isGlb(html)).toBe(false); expect(isGlb(new ArrayBuffer(0))).toBe(false); expect(isGlb(file('muscle_body.glb'))).toBe(true);
    await expect(parseModel(html)).rejects.toBeInstanceOf(ModelError);
  });
  it('기본 모델은 메시 42개이고 키 1.0, 발바닥 0, 가운데로 맞춰진다', async () => {
    const shade = new Uint8Array(file('muscle_body.shade.bin'), 12);
    const m = await parseModel(file('muscle_body.glb'), 0, shade);
    expect(m.parts).toHaveLength(42); expect(m.auto).toBe('mesh'); expect(m.baked).toBe(true);
    expect(m.triangles).toBeGreaterThan(240_000); expect(m.triangles).toBeLessThan(280_000); expect(m.sourceSize.y).toBeCloseTo(1.71, 1);
    const range = () => {
      const lo = [9, 9, 9]; const hi = [-9, -9, -9];
      for (const p of m.parts) { const b = p.geometry.boundingBox!; b.min.toArray().forEach((v, i) => { lo[i] = Math.min(lo[i], v); }); b.max.toArray().forEach((v, i) => { hi[i] = Math.max(hi[i], v); }); }
      return { lo, hi };
    };
    const { lo, hi } = range();
    expect(lo[1]).toBeCloseTo(0, 5); expect(hi[1]).toBeCloseTo(1, 5); expect(lo[0] + hi[0]).toBeCloseTo(0, 5); expect(lo[2] + hi[2]).toBeCloseTo(0, 5);
    // 몸의 왼쪽이 +X, 정면이 +Z
    expect(m.parts.find((p) => p.name === 'chest_l')!.center.x).toBeGreaterThan(0);
    expect(m.parts.find((p) => p.name === 'chest_l')!.center.z).toBeGreaterThan(m.parts.find((p) => p.name === 'lats_l')!.center.z);
    normalize(m, 90); normalize(m, 180);
    const turned = range();
    expect(turned.hi[1] - turned.lo[1]).toBeCloseTo(1, 5); expect(turned.hi[0]).toBeCloseTo(hi[0], 4);
    expect(m.parts.filter((p) => p.kind === 'still').map((p) => p.name).sort()).toEqual(['body_bone', 'body_skin']);
  });
});

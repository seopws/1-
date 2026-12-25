// 단일 메시 모델용 부위 앵커. 좌표는 키 1.0, 발바닥 y=0, 정면 +Z로 맞춘 공간이다.
import { ALL_MUSCLES } from '@/data/muscles';
import type { Anchor, MuscleId } from '@/types';

export const MAX_ANCHORS = 64;
const A = (muscle: MuscleId, p: [number, number, number], r: number, side: Anchor['side']): Anchor => ({ muscle, p, r, side });
export const DEFAULT_ANCHORS: Anchor[] = [
  A('chest_upper', [0.058, 0.795, 0.06], 0.05, 'front'), A('chest', [0.06, 0.765, 0.065], 0.055, 'front'),
  A('delt_front', [0.115, 0.79, 0.04], 0.045, 'front'), A('delt_side', [0.145, 0.78, 0], 0.045, 'any'), A('delt_rear', [0.12, 0.785, -0.045], 0.045, 'back'),
  A('biceps', [0.14, 0.7, 0.03], 0.05, 'front'), A('triceps', [0.15, 0.705, -0.03], 0.055, 'back'), A('forearms', [0.2, 0.61, 0], 0.06, 'any'),
  A('lats', [0.085, 0.69, -0.045], 0.07, 'back'), A('traps', [0.045, 0.83, -0.045], 0.055, 'any'), A('upper_back', [0.035, 0.76, -0.065], 0.055, 'back'),
  A('abs', [0.018, 0.65, 0.065], 0.05, 'front'), A('abs', [0.015, 0.585, 0.06], 0.045, 'front'), A('lower_back', [0.025, 0.6, -0.055], 0.045, 'back'),
  A('glutes', [0.05, 0.52, -0.075], 0.07, 'back'), A('abductors', [0.105, 0.54, 0], 0.045, 'any'),
  A('quads', [0.08, 0.43, 0.045], 0.075, 'front'), A('quads', [0.085, 0.35, 0.04], 0.055, 'front'), A('adductors', [0.03, 0.44, 0.01], 0.045, 'any'),
  A('hamstrings', [0.07, 0.4, -0.05], 0.075, 'back'), A('calves', [0.085, 0.215, -0.04], 0.065, 'back'),
];
/** x 부호를 뒤집어 좌우로 복제한다. 셰이더 배열 크기를 넘으면 뒤에서 자른다. */
export const mirrored = (xs: Anchor[]): Anchor[] => xs.flatMap((a) => (Math.abs(a.p[0]) < 1e-4 ? [a] : [a, { ...a, p: [-a.p[0], a.p[1], a.p[2]] as Anchor['p'] }])).slice(0, MAX_ANCHORS);

/** 부위의 앵커 면적 합(cm², 좌우 포함). 등 가운데는 traps와 upper_back을 합친다. */
export function anchorArea(m: MuscleId, heightCm: number, anchors: Anchor[] = DEFAULT_ANCHORS): number {
  const shared = m === 'upper_back' || m === 'traps' ? ['upper_back', 'traps'] : [m];
  const area = (xs: Anchor[]) => mirrored(xs).filter((a) => shared.includes(a.muscle)).reduce((s, a) => s + Math.PI * (a.r * heightCm) ** 2, 0);
  // 편집하다가 부위 앵커를 모두 지웠으면 기본 면적을 쓴다.
  return area(anchors) || area(DEFAULT_ANCHORS);
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** 붙여넣은 JSON을 확인한다. 잘못된 곳이 있으면 몇 번째 줄인지 알려준다. */
export function parseAnchors(text: string): Anchor[] {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('JSON 형식이 아님'); }
  if (!Array.isArray(raw)) throw new Error('앵커 목록이 배열이 아님');
  if (raw.length > MAX_ANCHORS / 2) throw new Error(`앵커는 ${MAX_ANCHORS / 2}개까지`);
  return raw.map((x: Partial<Anchor>, i) => {
    if (!x || !ALL_MUSCLES.includes(x.muscle as MuscleId)) throw new Error(`${i + 1}번째 앵커의 부위 이름을 알 수 없음`);
    if (!Array.isArray(x.p) || x.p.length !== 3 || !x.p.every(fin)) throw new Error(`${i + 1}번째 앵커의 좌표가 잘못됨`);
    if (!fin(x.r) || x.r <= 0 || x.r > 0.5) throw new Error(`${i + 1}번째 앵커의 반경이 잘못됨`);
    if (x.side !== 'front' && x.side !== 'back' && x.side !== 'any') throw new Error(`${i + 1}번째 앵커의 방향이 잘못됨`);
    return { muscle: x.muscle as MuscleId, p: [...x.p] as Anchor['p'], r: x.r, side: x.side };
  });
}
export const stringifyAnchors = (xs: Anchor[]) => `[\n${xs.map((a) => `  ${JSON.stringify(a)}`).join(',\n')}\n]`;

/** quads_l → quads. 부위와 관계없는 이름은 null */
export function meshToMuscle(name: string): MuscleId | null {
  const base = name.toLowerCase().replace(/\.\d+$/, '').replace(/[_.\s-](l|r|left|right)$/, '');
  return ALL_MUSCLES.includes(base as MuscleId) ? (base as MuscleId) : null;
}
/** 서로 다른 근육이 6개 이상 연결되면 분리 메시로 본다. */
export const autoMode = (names: string[]): 'mesh' | 'anchor' => (new Set(names.map(meshToMuscle).filter(Boolean)).size >= 6 ? 'mesh' : 'anchor');

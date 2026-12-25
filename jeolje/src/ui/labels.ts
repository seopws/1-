import { EXERCISES } from '../domain/exercises';
import type { WeekContext } from '../domain/program';
import type { SetLog } from '../domain/types';
import type { PlannedExercise } from '../domain/program';

/** 받침에 맞는 조사를 붙인다. 숫자와 영문은 읽는 소리로 고른다. */
export function josa(word: string, pair: '을/를' | '으로/로'): string {
  const [closed, open] = pair.split('/');
  const last = word.replace(/\s*\([^)]*\)$/, '').slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  const hangul = code >= 0 && code < 11172;
  const batchim = hangul ? code % 28 !== 0 : /[lmnr013678]/i.test(last);
  const rieul = hangul ? code % 28 === 8 : /[lr178]/i.test(last);
  return word + (batchim && !(rieul && open === '로') ? closed : open);
}

export const kgText = (kg: number | null, perSide?: boolean) => (kg === null || kg === 0 ? '맨몸' : `${perSide ? '한쪽 ' : ''}${kg}kg`);

export function rxText(x: PlannedExercise): string {
  const ex = EXERCISES[x.exerciseId];
  if (x.test) return x.exerciseId === 'pullup' ? '최대 연속 반복' : '1회 최대 측정';
  if (x.totalReps) return `총 ${x.totalReps}회 (${x.sets}×${x.reps})`;
  return `${kgText(x.weightKg, ex.perSide)} ${x.sets}×${x.reps}`;
}

/** 연속으로 같은 세트는 묶는다. 예: 60kg 5·5·5·4 */
export function setsText(sets: readonly SetLog[], perSide?: boolean): string {
  const done = sets.filter((s) => s.done);
  if (!done.length) return '기록 없음';
  const groups: { kg: number; reps: number[] }[] = [];
  for (const s of done) {
    const g = groups[groups.length - 1];
    if (g && g.kg === s.weightKg) g.reps.push(s.reps);
    else groups.push({ kg: s.weightKg, reps: [s.reps] });
  }
  return groups.map((g) => `${kgText(g.kg, perSide)} ${g.reps.join('·')}회`).join(', ');
}

const TYPE_KO = { build: '', recovery: '회복 주', test: '측정 주', light: '가볍게' } as const;
export function weekLabel(ctx: WeekContext): string {
  const kind = ctx.exam ? '시험 주' : TYPE_KO[ctx.type];
  return `${ctx.pos.phase.name} ${ctx.pos.week}주차${kind ? ` · ${kind}` : ''}`;
}

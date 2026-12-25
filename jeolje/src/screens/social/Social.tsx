import { Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from '@/components/toast';
import { Button, Empty, ScreenTitle, Section, Segmented } from '@/components/ui';
import { MUSCLE_KO, MUSCLE_ORDER } from '@/data/muscles';
import { routineById } from '@/data/routines';
import { shareOrDownload } from '@/db/backup';
import { fmtDate, fmtShort } from '@/domain/date';
import { phaseAt, weekIndexOf } from '@/domain/roadmap';
import { finished, muscleSets, stimulus, workingSets, workoutPrs, workoutVolume } from '@/domain/training';
import { CARD_SIZE, drawCard, type CardData, type CardSize } from '@/state/card';
import { bodyKgAt, useCalc } from '@/state/derived';
import { go } from '@/state/router';
import type { SetLog } from '@/types';

/** 같은 무게면 '60kg 4×5', 다르면 가장 무거운 세트 */
export function liftText(sets: SetLog[], body: boolean) {
  const top = Math.max(...sets.map((s) => s.weightKg)); const kg = body ? (top ? `+${top}kg ` : '') : `${top}kg `;
  if (body) return `${kg}${sets.reduce((a, s) => a + s.reps, 0)}회`;
  const same = sets.filter((s) => s.weightKg === top);
  return `${kg}${same.length}×${Math.min(...same.map((s) => s.reps))}`;
}

export function Social() {
  const d = useCalc();
  const list = useMemo(() => d.workouts.filter((w) => finished(w) && w.exercises.some((e) => workingSets(e).some((s) => s.done))).slice(-10).reverse(), [d.workouts]);
  const [id, setId] = useState<string>();
  const [size, setSize] = useState<CardSize>('post');
  const [img, setImg] = useState<{ blob: Blob; url: string; key: string } | null>(null);
  const w = list.find((x) => x.id === id) ?? list[0];
  const card = useMemo<CardData | null>(() => {
    if (!w) return null;
    const prs = new Set(workoutPrs(w, d.workouts.filter((x) => finished(x) && x.id !== w.id && x.startedAt < w.startedAt), d.phases).map((p) => p.exerciseId));
    const sets = muscleSets([w], d.exerciseBy);
    const phase = phaseAt(d.phases, w.date);
    const done = w.exercises.map((e) => ({ e, s: workingSets(e).filter((s) => s.done) })).filter((x) => x.s.length);
    return {
      date: fmtDate(w.date), routine: routineById(w.routineId)?.name ?? '운동', minutes: Math.max(1, Math.round((Date.parse(w.endedAt!) - Date.parse(w.startedAt)) / 60000)),
      volume: Math.round(workoutVolume(w, d.exerciseBy, bodyKgAt(d, w.date))), sets: done.reduce((a, x) => a + x.s.length, 0), phase: phase && `${phase.name} ${weekIndexOf(phase, w.date) + 1}주차`,
      lifts: done.map(({ e, s }) => ({ name: d.exerciseBy.get(e.exerciseId)?.name ?? '', text: liftText(s, d.exerciseBy.get(e.exerciseId)?.loadType === 'bodyweight'), pr: prs.has(e.exerciseId) })),
      muscles: MUSCLE_ORDER.map((m) => ({ name: MUSCLE_KO[m], sets: stimulus(sets[m]) })).filter((m) => m.sets > 0).sort((a, b) => b.sets - a.sets),
    };
  }, [w, d]);
  const key = card ? `${size}${JSON.stringify(card)}` : '';

  // 공유 버튼을 누르는 순간 바로 공유 시트를 열 수 있게 이미지를 미리 만든다.
  useEffect(() => {
    if (!key) return;
    let on = true; let url = '';
    const c = JSON.parse(key.slice(key.indexOf('{'))) as CardData;
    drawCard(c, size).then((blob) => { if (!on) return; url = URL.createObjectURL(blob); setImg({ blob, url, key }); }).catch(() => toast('이미지를 만들지 못함'));
    return () => { on = false; if (url) URL.revokeObjectURL(url); };
  }, [key, size]);
  const ready = img?.key === key ? img : null;
  const share = async () => {
    if (!ready || !w) return;
    const r = await shareOrDownload(ready.blob, `jeolje-${w.date}.png`);
    if (r === 'downloaded') toast('이미지를 저장함');
  };
  if (!w || !card) return <><ScreenTitle title="소셜" sub="운동 요약 카드" /><Section><Empty>운동을 마치면 요약 카드를 만들 수 있음</Empty><Button variant="primary" className="mt-4 w-full" onClick={() => go('record/workout')}>운동하러 가기</Button></Section></>;
  const [cw, ch] = CARD_SIZE[size];
  return (
    <>
      <ScreenTitle title="소셜" sub="운동 요약 카드" />
      <Section>
        {list.length > 1 && (
          <label className="mb-3 block"><span className="sr-only">운동 고르기</span>
            <select value={w.id} onChange={(e) => setId(e.target.value)} className="num min-h-12 w-full rounded-xl bg-raised px-3">{list.map((x) => <option key={x.id} value={x.id}>{x.date === d.today ? '오늘' : fmtShort(x.date)}, {routineById(x.routineId)?.name}</option>)}</select>
          </label>
        )}
        <Segmented label="크기" value={size} onChange={setSize} options={[{ value: 'post', label: '게시물 4:5' }, { value: 'story', label: '스토리 9:16' }]} />
        <div className="mx-auto mt-4 overflow-hidden rounded-xl border border-line" style={{ aspectRatio: `${cw} / ${ch}`, width: size === 'story' ? '68%' : '100%' }}>
          {ready && <img src={ready.url} alt={`${card.date} ${card.routine} 요약. ${card.minutes}분, 볼륨 ${card.volume.toLocaleString()}kg, ${card.sets}세트`} className="size-full" />}
        </div>
        <Button variant="primary" className="mt-4 min-h-14 w-full text-lg" disabled={!ready} onClick={() => void share()}><Share2 size={20} />공유</Button>
        <p className="mt-3 text-sm text-sub">카드에는 운동 기록만 들어감. 체중, 식단, 피부, 사진은 넣지 않음</p>
      </Section>
    </>
  );
}

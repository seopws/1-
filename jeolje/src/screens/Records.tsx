import { useState } from 'react';
import { deleteWorkout, saveCycle, saveWorkout, usePhotos } from '../data/store';
import { addDays, addMonths, formatKo, mondayOf, monthOf } from '../domain/date';
import { avgWeight, dayTarget, latestMeasure } from '../domain/nutrition';
import { LIFT_KO } from '../domain/program';
import { overlaps, weeklyLesions } from '../domain/skin';
import { e1rmSeries, monthReport, pullupSeries, ratios, recoveryCheck, STALL_TEXT, stalls, weeklyBest } from '../domain/stats';
import { MUSCLE_KO } from '../domain/exercises';
import { girthStatus, goalProgress } from '../domain/targets';
import { TEMPLATES } from '../domain/templates';
import { useApp } from '../ui/app-context';
import { Chart } from '../ui/Chart';
import { BackHeader, Bar, Button, fmt, Icon, PageTitle, Section, Segmented, Sheet, toast } from '../ui/kit';
import { Camera, Compare } from '../ui/photos';
import { RoadmapBar } from './Roadmap';
import { SetTable } from './Workout';
import { GirthForm } from './Today';

type Period = 'month' | 'quarter' | 'all';

export function startMax(plans: ReturnType<typeof useApp>['s']['plans'], firstId: string) {
  const b = plans.find((p) => p.id === firstId)?.baseMax;
  return { benchKg: b?.bench ?? 75, squatKg: b?.squat ?? 75, pullupReps: b?.pullupReps ?? 8 };
}

export function Records() {
  const { s, data, today, tl, gauge: g } = useApp();
  const [period, setPeriod] = useState<Period>('quarter');
  const [camera, setCamera] = useState(false);
  const [girth, setGirth] = useState(false);
  const skinPhotos = usePhotos('skin');
  const bodyPhotos = usePhotos('body');
  const first = [data.settings.createdAt, ...data.dailyLogs.map((d) => d.date), ...data.workouts.map((w) => w.date)].sort()[0]!;
  const from = period === 'month' ? addDays(today, -27) : period === 'quarter' ? addDays(today, -90) : first;
  const start = from < first ? first : from;
  const weightDays = [...new Set(data.dailyLogs.filter((d) => d.weightKg !== undefined).map((d) => d.date))].sort();
  const weight = weightDays.flatMap((d) => { const v = avgWeight(data.dailyLogs, d); return v === null ? [] : [{ date: d, value: v }]; });
  const goals = goalProgress(data.settings.goals, data.maxTests, data.workouts, startMax(s.plans, s.phases[0]!.id), today);
  const target = (k: string) => goals.find((x) => x.key === k)!.goal;
  const r = ratios(s);
  const chart = { from: start, to: today };
  const lift = (id: 'bench' | 'squat') => {
    const tests = data.maxTests.flatMap((t) => { const v = id === 'bench' ? t.benchKg : t.squatKg; return v ? [{ date: t.date, value: v }] : []; });
    const est = weeklyBest(s, tl, e1rmSeries(data.workouts, id)).filter((p) => !tests.some((t) => t.date === p.date));
    return [...est, ...tests].sort((a, b) => a.date.localeCompare(b.date));
  };

  return (
    <>
      <PageTitle>기록</PageTitle>

      <Section title="방학 목표">
        <div className="space-y-4">
          {goals.map((x) => (
            <div key={x.key}>
              <div className="mb-1 flex items-baseline justify-between"><span className="font-semibold">{x.name}</span><span><b className="text-2xl font-extrabold">{fmt(x.now, 1)}</b><span className="text-sub"> / {x.goal}{x.unit}</span></span></div>
              <Bar label={`${x.name} 달성률`} pct={x.pct} />
              <p className="mt-1 flex justify-between text-sm text-sub"><span>{x.measured ? '측정값' : x.now > x.start ? '최근 세트로 추정' : '시작값'}</span><span>{x.pct}%</span></p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="60주 로드맵" action={<a href="#/roadmap" className="inline-flex min-h-12 items-center font-semibold text-accent">자세히</a>}><RoadmapBar /></Section>

      <StallNotice />

      <Section>
        <Segmented<Period> label="기간" value={period} onChange={setPeriod} options={[{ value: 'month', label: '4주' }, { value: 'quarter', label: '3개월' }, { value: 'all', label: '전체' }]} />
        <div className="mt-2 divide-y divide-line">
          <Chart {...chart} title="테스토스테론 게이지" unit="" digits={0} range={[0, 100]} points={g.history.map((h) => ({ date: h.date, value: h.level }))} empty="계획을 시작하면 매일 한 점씩 쌓입니다." />
          <Chart {...chart} title="체중 7일 평균" unit="kg" points={weight} empty="7일 중 4일 이상 체중을 적으면 평균이 나옵니다." />
          <Chart {...chart} title="벤치프레스 1회 최대 (추정)" unit="kg" points={lift('bench')} goal={{ value: target('benchKg'), label: '목표' }} empty="벤치프레스를 기록하면 추정값이 나옵니다." />
          <Chart {...chart} title="스쿼트 1회 최대 (추정)" unit="kg" points={lift('squat')} goal={{ value: target('squatKg'), label: '목표' }} empty="스쿼트를 기록하면 추정값이 나옵니다." />
          <Chart {...chart} title="풀업 한 세트 최다" unit="회" digits={0} points={weeklyBest(s, tl, pullupSeries(data.workouts))} goal={{ value: target('pullupReps'), label: '목표' }} empty="풀업을 기록하면 나옵니다." />
          <Chart {...chart} from={weeklyLesions(data.skinLogs).map((w) => w.week).filter((w) => w >= addDays(start, -6))[0] ?? start} title="붉은 트러블 주 평균" unit="개" points={weeklyLesions(data.skinLogs).map((w) => ({ date: w.week, value: w.avg }))} empty="피부 탭에서 트러블 수를 적으면 주별 평균이 나옵니다." />
        </div>
        <p className="border-t border-line pt-3 text-sub">추정값은 회복 주를 빼고 주마다 가장 좋은 세트로 계산합니다. 여유를 남긴 세트로 계산해서 실제 1회 최대보다 낮게 나옵니다.</p>
      </Section>

      <Section title="균형">
        <dl className="divide-y divide-line">
          <Ratio label="인클라인 ÷ 플랫 벤치" value={r.inclineFlat} goal="목표 80%" percent />
          <Ratio label="스쿼트 ÷ 벤치" value={r.squatBench} goal="목표 1.2배 이상" />
          <Ratio label="어깨둘레 ÷ 허리둘레" value={r.shoulderWaist} goal="커질수록 프레임이 넓어진 것" />
        </dl>
      </Section>

      <Girths onAdd={() => setGirth(true)} />
      <Overlaps />

      <section className="bg-photo text-black sm:overflow-hidden sm:rounded-2xl">
        <h2 className="px-5 pt-5 text-lg font-extrabold">피부 전후</h2>
        <Compare kind="skin" photos={skinPhotos ?? []} />
        <div className="flex items-center justify-between px-5 pt-5"><h2 className="text-lg font-extrabold">몸 전후</h2><button type="button" className="min-h-12 font-semibold underline" onClick={() => setCamera(true)}>몸 사진 찍기</button></div>
        <Compare kind="body" photos={bodyPhotos ?? []} />
      </section>

      <Section title="리포트와 백업">
        <ul className="divide-y divide-line">
          <NavRow to={`#/review/${mondayOf(today)}`} label="이번 주 점검" />
          <NavRow to={`#/month/${monthOf(today)}`} label="월간 리포트" />
          <NavRow to="#/history" label="지난 운동 기록" />
          <NavRow to="#/settings/backup" label="백업과 복원" />
        </ul>
      </Section>

      {camera && <Camera kind="body" date={today} photos={bodyPhotos ?? []} onSaved={() => {}} onClose={() => setCamera(false)} />}
      <Sheet open={girth} onClose={() => setGirth(false)} title="둘레 재기"><GirthForm date={today} close={() => setGirth(false)} /></Sheet>
    </>
  );
}

const NavRow = ({ to, label }: { to: string; label: string }) => (
  <li><a href={to} className="flex min-h-14 items-center justify-between">{label}<Icon name="next" size={20} className="text-sub" /></a></li>
);

function Ratio({ label, value, goal, percent }: { label: string; value: number | null; goal: string; percent?: boolean }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3">
      <dt>{label}<span className="block text-sm text-sub">{goal}</span></dt>
      <dd className="text-xl font-extrabold">{value === null ? <span className="text-base font-normal text-sub">기록 필요</span> : percent ? `${Math.round(value * 100)}%` : value.toFixed(2)}</dd>
    </div>
  );
}

function Girths({ onAdd }: { onAdd: () => void }) {
  const { s, data, today, ctx } = useApp();
  const rows = [['waistCm', '허리'], ['shoulderCm', '어깨'], ['chestCm', '가슴'], ['armCm', '팔']] as const;
  const plan = s.plans.find((p) => p.id === ctx?.pos.phase.id);
  const cutting = !!ctx && !!plan && dayTarget(plan, ctx.pos.phase, today).mode === 'cut';
  return (
    <Section title="둘레" action={<Button variant="quiet" className="-mr-4" onClick={onAdd}>재기</Button>}>
      {cutting && <p className="mb-2 text-sub">감량 중에는 어깨, 가슴, 팔 둘레가 유지되기만 해도 정상입니다.</p>}
      <dl className="divide-y divide-line">
        {rows.map(([k, name]) => {
          const now = latestMeasure(data.dailyLogs, k, today);
          const before = now && latestMeasure(data.dailyLogs, k, addDays(now.date, -7));
          return (
            <div key={k} className="flex min-h-14 items-center justify-between">
              <dt>{name}</dt>
              <dd className="text-right">{now ? <><b className="text-xl font-extrabold">{fmt(now.value, 1)}cm</b>{before && <span className="block text-sm text-sub">{now.value === before.value ? '그대로' : `${now.value > before.value ? '+' : '−'}${Math.abs(now.value - before.value).toFixed(1)}cm`}{k !== 'waistCm' && `, ${girthStatus(before.value, now.value, cutting)}`}</span>}</> : <span className="text-sub">기록 필요</span>}</dd>
            </div>
          );
        })}
      </dl>
    </Section>
  );
}

function Overlaps() {
  const { data } = useApp();
  const days = new Set(data.skinLogs.map((l) => l.date)).size;
  const list = overlaps(data.skinLogs, data.dailyLogs, data.products);
  return (
    <Section title="트러블이 많던 때와 겹친 것">
      {days < 21 ? <p className="text-sub">피부 기록이 3주 쌓이면 보여줍니다. 지금 {days}일 모였습니다.</p>
        : !list.length ? <p className="text-sub">뚜렷하게 겹치는 항목이 없습니다.</p>
          : <>
            <ul className="divide-y divide-line">{list.map((o) => <li key={o.label} className="flex min-h-14 items-center justify-between gap-3"><span>{o.label}<span className="block text-sm text-sub">{o.days}일</span></span><span className="text-right"><b>{o.withAvg.toFixed(1)}개</b><span className="block text-sm text-sub">그 밖의 날 {o.withoutAvg.toFixed(1)}개</span></span></li>)}</ul>
            <p className="mt-2 text-sub">함께 나타났다는 뜻이고, 원인이라고 할 수는 없습니다. 하나씩 2주 이상 바꿔 보고 확인하세요.</p>
          </>}
    </Section>
  );
}

function StallNotice() {
  const { s, data, tl } = useApp();
  const list = stalls(tl);
  if (!list.length) return null;
  const check = recoveryCheck(s, data.meals);
  return (
    <Section title="정체 대응">
      {list.map((x) => {
        const c = x.target?.cycle;
        const applied = x.step === 2 ? !!c?.extraSets?.[x.lift] : false;
        const flip = c && c.kind !== 'final' ? (tl.cycles.find((y) => y.cycle.phaseId === c.phaseId && y.index === x.target!.index - 1)?.cycle.kind === 'muscle' ? 'strength' : 'muscle') : null;
        return (
          <div key={x.lift} className="border-b border-line py-3 last:border-0">
            <p><b>{LIFT_KO[x.lift]}</b> 기준값이 {x.cycles}주기 연속 그대로입니다. {STALL_TEXT[x.step](x.lift)}</p>
            {x.step === 1 && <p className="mt-1 text-sub">최근 4주: 수면 평균 {check.sleepAvg === null ? '기록 없음' : `${check.sleepAvg.toFixed(1)}시간`}, 식사 기록 {check.days}일 중 단백질 {check.proteinDays}일, 열량 {check.kcalDays}일 채움</p>}
            {x.step === 2 && c && <Button className="mt-2" disabled={applied} onClick={() => void saveCycle({ id: c.id, phaseId: c.phaseId, kind: c.kind, startDate: c.startDate, baseKg: c.baseKg, extraSets: { ...c.extraSets, [x.lift]: 2 } })}>{applied ? '이번 주기에 적용함' : '이번 주기에 2세트 더하기'}</Button>}
            {x.step === 3 && c && flip && <Button className="mt-2" disabled={c.kind === flip} onClick={() => void saveCycle({ id: c.id, phaseId: c.phaseId, kind: flip, startDate: c.startDate, baseKg: c.baseKg, extraSets: c.extraSets })}>{c.kind === flip ? '이미 지난 주기와 다른 방식입니다' : flip === 'muscle' ? '이번 주기를 근육 주기로' : '이번 주기를 근력 주기로'}</Button>}
          </div>
        );
      })}
      <p className="mt-2 text-sub">한 번에 하나만 바꾸고 한 주기 뒤에 비교합니다.</p>
    </Section>
  );
}

// ───────────────────────── 지난 운동

export function History() {
  const { data, today } = useApp();
  const list = [...data.workouts].filter((w) => w.finishedAt).reverse();
  return (
    <>
      <BackHeader title="지난 운동 기록" to="#/records" />
      {!list.length && <Section><p className="text-sub">끝낸 운동이 여기에 쌓입니다.</p></Section>}
      {list.map((w) => (
        <Section key={w.id} title={`${formatKo(w.date)} ${TEMPLATES[w.templateId].name}`} action={w.date !== today && <Button variant="quiet" className="-mr-4" onClick={() => { void deleteWorkout(w.id); toast('운동 기록을 지웠습니다', () => void saveWorkout(w)); }}>지우기</Button>}>
          <SetTable w={w} />
          {w.cardio && <p className="mt-2 text-sub">{w.cardio.type === 'run' ? '러닝' : '천국의 계단'} {w.cardio.minutes}분{w.cardio.distanceKm ? `, ${w.cardio.distanceKm}km` : ''}</p>}
        </Section>
      ))}
    </>
  );
}

// ───────────────────────── 월간 리포트

export function Month({ month }: { month: string }) {
  const { s, data } = useApp();
  const photos = usePhotos('skin');
  const r = monthReport(s, data.skinLogs, month);
  const f = (n: number | null, d: number, u: string) => (n === null ? '—' : `${n.toFixed(d)}${u}`);
  const label = (m: string) => `${Number(m.slice(5))}월`;
  return (
    <>
      <BackHeader title={`${month.slice(0, 4)}년 ${label(month)} 리포트`} to="#/records" />
      <div className="flex justify-between px-5"><a className="inline-flex min-h-12 items-center font-semibold text-accent" href={`#/month/${addMonths(month, -1)}`}>이전 달</a><a className="inline-flex min-h-12 items-center font-semibold text-accent" href={`#/month/${addMonths(month, 1)}`}>다음 달</a></div>
      <Section title="3개월 전과 비교">
        <table className="w-full"><thead><tr className="text-left text-sm text-sub"><th className="font-normal">항목</th><th className="text-right font-normal">{label(r.compare)}</th><th className="text-right font-normal">{label(month)}</th></tr></thead>
          <tbody>{r.rows.map((x) => <tr key={x.label} className="border-t border-line"><td className="py-3">{x.label}</td><td className="py-3 text-right text-sub">{f(x.before, x.digits, x.unit)}</td><td className="py-3 text-right font-semibold">{f(x.now, x.digits, x.unit)}</td></tr>)}</tbody></table>
      </Section>
      <Section title="부위별 주간 세트">
        <table className="w-full"><thead><tr className="text-left text-sm text-sub"><th className="font-normal">부위</th><th className="text-right font-normal">{label(r.compare)}</th><th className="text-right font-normal">{label(month)}</th></tr></thead><tbody>{r.sets.map((x) => <tr key={x.muscle} className="border-t border-line first:border-0"><td className="py-3">{MUSCLE_KO[x.muscle]}</td><td className="py-3 text-right text-sub">{f(x.before, 1, '')}</td><td className="py-3 text-right font-semibold">{f(x.now, 1, '')}</td></tr>)}</tbody></table>
      </Section>
      <section className="bg-photo text-black sm:overflow-hidden sm:rounded-2xl"><h2 className="px-5 pt-5 text-lg font-extrabold">같은 각도 비교</h2><Compare kind="skin" photos={(photos ?? []).filter((p) => p.date <= `${month}-31`)} from={`${r.compare}-01`} /></section>
    </>
  );
}

import { Camera, Check, ChevronDown, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { SafetyBanner } from '@/components/Safety';
import { BlobImage } from '@/components/Photo';
import { toast } from '@/components/toast';
import { Button, Chip, Empty, Notice, Row, Section, Segmented, Sheet, Stepper, TextInput, Toggle } from '@/components/ui';
import { OTC, SKIN_LINKS } from '@/data/skin';
import { patchSettings, remove, save, setTask, uid, useRows } from '@/db/storage';
import { addDays, diffDays, fmtDate, fmtShort } from '@/domain/date';
import { phaseAt } from '@/domain/roadmap';
import { activeProducts, EMERGENCY, isPhotoDay, kindOf, lifeFactors, lockUntil, pillowCount, PRODUCT_KIND, RED_FLAGS, SCHEDULE, skinRoutine, STAGE_KO, stageCheck, type Step } from '@/domain/skin';
import { useApp } from '@/state/app';
import { flagPatch, patchSkin, skinId } from '@/state/skin';
import type { Product, SkinLog, SkinPhoto } from '@/types';
import { SKIN_ANGLES, SkinCamera } from './Camera';

const LEVELS = ['없음', '약함', '보통', '심함'];
const SCORES = [['oil', '번들거림'], ['sting', '따가움'], ['itch', '가려움']] as const;
const LIFE = [['shaved', '면도'], ['dairy', '유제품'], ['whey', '유청 단백질']] as const;

export function SkinPanel({ date }: { date: string }) {
  const d = useApp();
  const { settings, products, today } = d;
  if (date > today) return <Section><Empty>아직 오지 않은 날</Empty></Section>;
  const editable = diffDays(date, today) <= 2;
  const st = settings.skinStage ?? { stage: 1 as const, startedOn: d.start };
  const logged = d.skinLogs.find((l) => l.id === skinId(date));
  const stage = logged?.stage ?? st.stage;
  return (
    <>
      <SafetyBanner className="px-5 pt-4" />
      <RoutineSection date={date} editable={editable} />
      <Today key={date} date={date} log={logged} editable={editable} stage={stage} />
      <Photos date={date} editable={editable} />
      {date === today && <><StageSection /><Products /><Habits /><Factors /><Schedule /></>}
      {date !== today && products.length > 0 && <p className="px-5 pb-6 text-sm text-sub">단계와 제품은 오늘 날짜에서 바꿀 수 있음</p>}
    </>
  );
}

function StepList({ title, steps, done, onToggle, editable }: { title: string; steps: Step[]; done: boolean; onToggle: () => void; editable: boolean }) {
  return (
    <div className="border-b border-line py-4 last:border-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          <ol className="mt-1">
            {steps.map((s) => <li key={s.id} className="py-0.5">{s.name}{s.note && s.note !== s.name && <span className="text-sm text-sub"> {s.note}</span>}</li>)}
          </ol>
        </div>
        <Button variant={done ? 'secondary' : 'primary'} disabled={!editable} onClick={onToggle}><Check size={18} />{done ? 'COMPLETE' : '완료'}</Button>
      </div>
    </div>
  );
}
function RoutineSection({ date, editable }: { date: string; editable: boolean }) {
  const d = useApp();
  const r = useMemo(() => skinRoutine(d.settings, d.products, date), [d.settings, d.products, date]);
  const done = d.dailyBy.get(date)?.doneTaskIds ?? [];
  const st = d.settings.skinStage?.stage ?? 1;
  return (
    <Section title={d.settings.prescribedSkinMode ? '처방 루틴' : `${st}단계 ${STAGE_KO[st]}`}>
      <StepList title="아침" steps={r.am} editable={editable} done={done.includes('skin_am')} onToggle={() => void setTask(date, 'skin_am', !done.includes('skin_am'))} />
      <StepList title="저녁" steps={r.pm} editable={editable} done={done.includes('skin_pm')} onToggle={() => void setTask(date, 'skin_pm', !done.includes('skin_pm'))} />
      {r.resting.length > 0 && <p className="mt-3 text-sm text-sub">{st === 3 ? '다시 써 보기 전' : '지금 단계에서는 쉬는 중'}: {st === 3 ? r.resting.map((p) => p.name).join(', ') : `앰플 ${r.resting.length}개`}</p>}
      {(st === 2 || d.settings.prescribedSkinMode) && <p className="mt-3 text-[15px] text-sub">치료 성분은 효과까지 최소 6~8주</p>}
    </Section>
  );
}

type Draft = Pick<SkinLog, 'oil' | 'sting' | 'itch' | 'shaved' | 'dairy' | 'whey'> & { lesionCount?: number };
function Today({ date, log, editable, stage }: { date: string; log?: SkinLog; editable: boolean; stage: SkinLog['stage'] }) {
  const d = useApp();
  const last = useMemo(() => [...d.skinLogs].reverse().find((l) => l.date < date && !l.uncounted), [d.skinLogs, date]);
  // 새 기록은 지난번 상태로 채워 두고, 그대로면 한 번 눌러 저장한다.
  const from = log ?? last;
  const [x, setX] = useState<Draft>({ lesionCount: from?.uncounted ? undefined : from?.lesionCount, oil: from?.oil ?? 0, sting: from?.sting ?? 0, itch: from?.itch ?? 0, shaved: log?.shaved ?? false, dairy: log?.dairy ?? false, whey: log?.whey ?? false });
  const [warn, setWarn] = useState(!!log?.redFlags.length);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setX((o) => ({ ...o, [k]: v }));
  const base = { ...x, lesionCount: x.lesionCount ?? 0, uncounted: x.lesionCount == null || undefined, newProductIds: d.products.filter((p) => p.startDate === date).map((p) => p.id) };
  const dirty = !log || (Object.keys(x) as (keyof Draft)[]).some((k) => x[k] !== log[k]);
  const flag = (id: string) => void patchSkin(date, stage, base, flagPatch(log?.redFlags ?? [], id, !log?.redFlags.includes(id)));
  if (!editable && !log) return <Section title="피부 상태"><Empty>기록이 없음</Empty></Section>;
  return (
    <Section title="피부 상태" action={log && !dirty ? <span className="text-[15px] text-sub">기록함</span> : undefined}>
      <fieldset disabled={!editable} className="min-w-0">
        <p className="mb-2 text-[15px] text-sub">붉은 트러블 수{!log && last ? `, 지난번 ${last.lesionCount}개` : ''}</p>
        <Stepper label="붉은 트러블 수" step={1} unit="개" value={x.lesionCount} onChange={(v) => set('lesionCount', Math.round(v))} />
        <div className="mt-5 space-y-4">
          {SCORES.map(([k, label]) => (
            <div key={k}><p className="mb-1.5 text-[15px] text-sub">{label}</p>
              <Segmented label={label} value={String(x[k])} onChange={(v) => set(k, Number(v) as 0 | 1 | 2 | 3)} options={LEVELS.map((l, i) => ({ value: String(i), label: l }))} /></div>
          ))}
        </div>
        <p className="mt-5 mb-2 text-[15px] text-sub">오늘 있었던 일</p>
        <div className="flex flex-wrap gap-2">{LIFE.map(([k, label]) => <Chip key={k} active={x[k]} onClick={() => set(k, !x[k])}>{label}</Chip>)}</div>
        <Button variant="primary" className="mt-5 min-h-14 w-full text-lg" disabled={!editable || x.lesionCount == null || !dirty}
          onClick={() => void patchSkin(date, stage, base, { ...x, lesionCount: x.lesionCount!, uncounted: undefined, newProductIds: base.newProductIds }).then(() => toast('피부 상태를 기록함'))}>{log ? (dirty ? '바뀐 내용 저장' : '저장됨') : '기록'}</Button>
        <Row className="mt-3" title="이런 증상이 있음" sub={log?.redFlags.length ? `${log.redFlags.length}개 체크함` : '진료가 필요한 신호 확인'} chevron={false} right={<ChevronDown size={18} className={warn ? 'rotate-180' : ''} />} onClick={() => setWarn(!warn)} />
        {warn && (
          <div>
            {[...RED_FLAGS, ...EMERGENCY].map((f) => {
              const on = !!log?.redFlags.includes(f.id);
              return (
                <button key={f.id} type="button" role="checkbox" aria-checked={on} onClick={() => flag(f.id)} className="flex min-h-13 w-full items-center gap-3 border-b border-line py-2 text-left last:border-0">
                  <span className={`grid size-6 shrink-0 place-items-center rounded-md border ${on ? 'border-warn bg-warn text-black' : 'border-sub'}`}>{on && <Check size={16} strokeWidth={3} />}</span>{f.text}
                </button>
              );
            })}
          </div>
        )}
      </fieldset>
    </Section>
  );
}

function Photos({ date, editable }: { date: string; editable: boolean }) {
  const d = useApp();
  const photos = useRows('skinPhotos');
  const [cam, setCam] = useState<SkinPhoto['angle'] | null>(null);
  const [cmp, setCmp] = useState(false);
  const by = (a: SkinPhoto['angle']) => (photos ?? []).filter((p) => p.angle === a).sort((x, y) => x.date.localeCompare(y.date));
  const today = SKIN_ANGLES.map((a) => ({ ...a, photo: (photos ?? []).find((p) => p.angle === a.value && p.date === date) }));
  const kind = phaseAt(d.phases, date)?.kind;
  return (
    <Section title="사진" action={(photos?.length ?? 0) > 1 ? <button type="button" className="min-h-11 text-[15px] font-semibold text-accent" onClick={() => setCmp(true)}>비교</button> : undefined}>
      <div className="grid grid-cols-3 gap-2">
        {today.map((a) => (
          <button key={a.value} type="button" disabled={!editable} onClick={() => setCam(a.value)} aria-label={`${a.label} 사진 ${a.photo ? '다시 ' : ''}찍기`} className="relative aspect-[3/4] overflow-hidden rounded-xl bg-photo text-black disabled:opacity-60">
            {a.photo ? <BlobImage blob={a.photo.blob} alt={`${fmtDate(date)} ${a.label}`} className="size-full object-contain" /> : <span className="flex size-full flex-col items-center justify-center gap-2 font-semibold"><Camera size={24} />{a.label}</span>}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-sub">{isPhotoDay(kind, date) ? '사진 찍는 날. ' : ''}{kind === 'vacation' ? '방학에는 수요일과 일요일' : '일요일'}에 같은 자리, 같은 조명으로. 이 기기에만 저장됨</p>
      {cam && <SkinCamera first={cam} onClose={() => setCam(null)} previous={(a) => by(a).filter((p) => p.date < date).pop()?.blob} onSave={async (angle, blob) => save('skinPhotos', { id: `skin-${date}-${angle}`, date, angle, blob })} />}
      <Sheet open={cmp} title="사진 비교" onClose={() => setCmp(false)}>{cmp && <Compare by={by} />}</Sheet>
    </Section>
  );
}
function Compare({ by }: { by: (a: SkinPhoto['angle']) => SkinPhoto[] }) {
  const [angle, setAngle] = useState<SkinPhoto['angle']>(() => SKIN_ANGLES.find((a) => by(a.value).length > 1)?.value ?? 'front');
  const [ids, setIds] = useState<[string?, string?]>([]);
  const mine = by(angle);
  const pair = [mine.find((p) => p.id === ids[0]) ?? mine[0], mine.find((p) => p.id === ids[1]) ?? mine[mine.length - 1]];
  return (
    <div className="pb-4">
      <Segmented label="각도" value={angle} options={SKIN_ANGLES} onChange={(a) => { setAngle(a); setIds([]); }} className="!bg-bg" />
      {!mine.length ? <div className="mt-4"><Empty>이 각도 사진이 없음</Empty></div> : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {pair.map((p, i) => (
            <figure key={i}>
              <BlobImage blob={p.blob} alt={`${fmtDate(p.date)}`} className="aspect-[3/4] w-full rounded-xl bg-photo object-contain" />
              <select aria-label={i ? '비교할 사진' : '기준 사진'} value={p.id} onChange={(e) => setIds(i ? [ids[0], e.target.value] : [e.target.value, ids[1]])} className="num mt-2 min-h-11 w-full rounded-lg bg-raised px-2 text-[15px]">{mine.map((m) => <option key={m.id} value={m.id}>{fmtShort(m.date)}</option>)}</select>
              <Button variant="ghost" className="w-full !text-sub" onClick={() => void remove('skinPhotos', p.id).then((u) => { setIds([]); toast('사진을 삭제함', u); })}><Trash2 size={16} />삭제</Button>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

function StageSection() {
  const d = useApp();
  const st = d.settings.skinStage ?? { stage: 1 as const, startedOn: d.start };
  const c = stageCheck(st, d.skinLogs, d.today);
  const [open, setOpen] = useState(false);
  const rx = d.settings.prescribedSkinMode;
  const move = (stage: 1 | 2 | 3) => patchSettings({ skinStage: { ...st, stage, startedOn: d.today } });
  return (
    <Section title="단계">
      <ol className="flex gap-2">
        {([1, 2, 3] as const).map((s) => <li key={s} aria-current={s === st.stage ? 'step' : undefined} className={`flex-1 border-t-4 pt-2 text-[15px] ${s <= st.stage ? 'border-accent' : 'border-line'} ${s === st.stage ? 'font-bold' : 'text-sub'}`}>{STAGE_KO[s]}{s === st.stage && <span className="num block text-sm font-normal text-sub">{c.days + 1}일째</span>}</li>)}
      </ol>
      {c.next && (
        <div className="mt-4">
          <p className="text-[15px] text-sub">{STAGE_KO[c.next]} 단계로 가는 조건</p>
          <ul className="mt-1">{c.items.map((i) => <li key={i.text} className="num flex items-center gap-2 py-1 text-[15px]"><Check size={16} className={i.ok ? 'text-accent' : 'text-line'} aria-label={i.ok ? '충족' : '아직'} />{i.text}</li>)}</ul>
          {c.ready && <Button variant="primary" className="mt-3 w-full" onClick={() => void move(c.next!).then(() => toast(`${STAGE_KO[c.next!]} 단계를 시작함`))}>{STAGE_KO[c.next]} 단계 시작</Button>}
        </div>
      )}
      {st.stage === 2 && !rx && <OtcSection />}
      {st.stage === 3 && <Retry />}
      <div className="mt-3"><Toggle label="처방약 모드" sub="처방받은 약이 있으면 일반약 안내보다 먼저 보여줌" checked={rx} onChange={(v) => void patchSettings({ prescribedSkinMode: v })} /></div>
      <Row title="단계 직접 바꾸기" chevron={false} right={<ChevronDown size={18} className={open ? 'rotate-180' : ''} />} onClick={() => setOpen(!open)} />
      {open && <Segmented label="단계" className="mt-2" value={String(st.stage)} onChange={(v) => void move(Number(v) as 1 | 2 | 3)} options={[1, 2, 3].map((s) => ({ value: String(s), label: STAGE_KO[s as 1] }))} />}
      <p className="mt-3 text-sm text-sub">세안은 하루 2번과 땀 난 뒤. 짜거나 뜯지 않기. 논코메도제닉 제품 고르기</p>
    </Section>
  );
}

function OtcSection() {
  const { settings, today, products } = useApp();
  const st = settings.skinStage!;
  const lock = lockUntil(products, today);
  const have = activeProducts(products, today).find((p) => kindOf(p) === 'treatment' && !p.prescribed);
  const start = async (name: string) => {
    await save('products', { id: uid(), name, startDate: today, prescribed: false, kind: 'treatment' });
    await patchSettings({ skinStage: { ...st, treatment: name } });
    toast(`${name} 시작`);
  };
  return (
    <div className="mt-6">
      <h3 className="font-semibold">저녁에 더할 성분 1개</h3>
      <p className="mt-1 text-[15px] text-sub">약국에서 살 때 약사에게 확인하기. 중단은 의사나 약사와 상의</p>
      {OTC.map((o) => (
        <div key={o.name} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
          <div className="min-w-0 flex-1"><p>{o.name} <span className="text-sm text-sub">{o.sale}</span></p><p className="text-sm text-sub">{o.use}{o.note ? `. ${o.note}` : ''}</p></div>
          {o.sale === '일반약' && !have && <Button disabled={!!lock} onClick={() => void start(o.name)}>시작</Button>}
          {have?.name === o.name && <span className="text-[15px] font-semibold text-accent">사용 중</span>}
        </div>
      ))}
      {lock && !have && <p className="mt-2 text-sm text-sub">최근에 시작한 제품이 있어 {fmtShort(lock)}부터 시작할 수 있음</p>}
      <ul className="mt-2">{SKIN_LINKS.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 text-[15px] text-sub underline underline-offset-4">{l.label}<ExternalLink size={14} /></a></li>)}</ul>
    </div>
  );
}
function Retry() {
  const { settings, products, today } = useApp();
  const st = settings.skinStage!;
  const wait = skinRoutine(settings, products, today).resting;
  const lock = lockUntil(products, today);
  if (!wait.length) return null;
  return (
    <div className="mt-6">
      <h3 className="font-semibold">앰플 다시 써 보기</h3>
      <p className="mt-1 text-[15px] text-sub">2주 간격으로 1개씩, 주 2~3회부터</p>
      {wait.map((p) => <Row key={p.id} title={p.name} right={<Button disabled={!!lock || st.startedOn > today} onClick={() => void save('products', { ...p, startDate: today }).then(() => toast(`${p.name} 다시 시작`))}>시작</Button>} />)}
      {lock && <p className="text-sm text-sub">{fmtShort(lock)}부터 하나 더 시작할 수 있음</p>}
    </div>
  );
}

function Products() {
  const { products, today, settings } = useApp();
  const [add, setAdd] = useState(false);
  const stage = settings.skinStage?.stage ?? 1;
  const list = activeProducts(products, today).filter((p) => stage === 3 || !['vitaminC', 'niacinamide'].includes(kindOf(p)));
  const hidden = activeProducts(products, today).length - list.length;
  return (
    <Section title="쓰는 제품" action={<Button onClick={() => setAdd(true)}><Plus size={18} />추가</Button>}>
      {!list.length && !hidden && <Empty>지금 쓰는 제품을 추가하면 루틴에 이름이 나옴</Empty>}
      {list.map((p) => <Row key={p.id} title={p.name} sub={`${p.prescribed ? '처방' : PRODUCT_KIND.find((k) => k.value === kindOf(p))!.label}, ${diffDays(p.startDate, today) < 14 ? `시작한 지 ${diffDays(p.startDate, today) + 1}일째` : `${fmtShort(p.startDate)}부터`}`}
        right={<Button variant="ghost" className="!px-2 !text-sub" onClick={() => void save('products', { ...p, endDate: addDays(today, -1) }).then(() => toast(`${p.name} 그만 씀`, () => save('products', p)))}>그만 쓰기</Button>} />)}
      {hidden > 0 && <p className="mt-3 text-sm text-sub">앰플 {hidden}개는 유지 단계에서 다시 보여줌</p>}
      {add && <AddProduct onClose={() => setAdd(false)} />}
    </Section>
  );
}
function AddProduct({ onClose }: { onClose: () => void }) {
  const { products, today } = useApp();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<NonNullable<Product['kind']>>('cleanser');
  const [rx, setRx] = useState(false);
  const [isNew, setIsNew] = useState(true);
  const [start, setStart] = useState(today);
  const lock = isNew ? lockUntil(products, start) : null;
  const add = () => void save('products', { id: uid(), name: name.trim(), startDate: isNew ? start : addDays(today, -60), prescribed: rx, kind }).then(() => { toast(`${name.trim()} 추가함`); onClose(); });
  return (
    <Sheet open title="제품 추가" onClose={onClose} footer={<Button variant={lock ? 'warn' : 'primary'} className="w-full" disabled={!name.trim()} onClick={add}>{lock ? '그래도 추가' : '추가'}</Button>}>
      <div className="space-y-5">
        <TextInput label="이름" value={name} onChange={setName} />
        <div><p className="mb-2 text-sm text-sub">종류</p><div className="flex flex-wrap gap-2">{PRODUCT_KIND.map((k) => <Chip key={k.value} active={kind === k.value} onClick={() => setKind(k.value)}>{k.label}</Chip>)}</div></div>
        <Segmented label="사용 상태" className="!bg-bg" value={isNew ? 'new' : 'old'} onChange={(v) => setIsNew(v === 'new')} options={[{ value: 'new', label: '새로 쓰기' }, { value: 'old', label: '전부터 쓰던 것' }]} />
        {isNew && <TextInput type="date" label="시작한 날" value={start} onChange={(v) => v && setStart(v > today ? today : v)} />}
        <Toggle label="처방받은 약" checked={rx} onChange={setRx} />
        {lock && <Notice tone="warn">2주 안에 시작한 제품이 있음. 피부가 달라져도 무엇 때문인지 알기 어려우니 {fmtShort(lock)}부터 쓰기를 권함</Notice>}
      </div>
    </Sheet>
  );
}

function Habits() {
  const { dailyBy, today } = useApp();
  const done = dailyBy.get(today)?.doneTaskIds ?? [];
  const n = pillowCount(dailyBy, today);
  const item = (id: string, title: string, sub: ReactNode) => (
    <Row title={title} sub={sub} right={<Button variant={done.includes(id) ? 'secondary' : 'primary'} onClick={() => void setTask(today, id, !done.includes(id))}>{done.includes(id) ? 'COMPLETE' : '완료'}</Button>} />
  );
  return (
    <Section title="습관">
      {item('pillow', '베갯잇 교체', `주 2회, 이번 주 ${n}회`)}
      {item('wash', '운동 뒤 세안·샤워', '운동을 마치고 10분 안에')}
      <p className="mt-2 text-sm text-sub">얼굴 닦는 수건과 기구 닦는 수건은 따로 쓰기</p>
    </Section>
  );
}

function Factors() {
  const { skinLogs, dailyBy, products } = useApp();
  const r = useMemo(() => lifeFactors(skinLogs, dailyBy, products), [skinLogs, dailyBy, products]);
  const shown = r.factors.filter((f) => f.diff != null);
  return (
    <Section title="생활 요인 겹침">
      {!r.enough ? <p className="num text-[15px] text-sub">3주 이상 기록하면 보여줌. 지금 {r.spanDays}일</p> : !shown.length ? <p className="text-[15px] text-sub">요인이 있던 날과 없던 날이 각각 3일 이상 필요함</p> : (
        <>
          {shown.map((f) => <Row key={f.id} title={f.label} sub={`있던 날 ${f.withN}일, 없던 날 ${f.withoutN}일`} right={<span className="text-ink">{Math.abs(f.diff!) < 0.05 ? '차이 없음' : `${f.diff! > 0 ? '+' : '−'}${Math.abs(f.diff!).toFixed(1)}개`}</span>} />)}
          <p className="mt-3 text-sm text-sub">1~3일 뒤 붉은 트러블 수의 평균 차이. 함께 나타났다는 뜻이고 원인이라는 뜻은 아님</p>
        </>
      )}
    </Section>
  );
}
function Schedule() {
  const { today, settings } = useApp();
  const ym = today.slice(0, 7);
  const visit = settings.clinicVisitDate;
  const mm = (s: string) => `${s.slice(0, 4)}년 ${Number(s.slice(5))}월`;
  return (
    <Section title="피부 일정">
      {SCHEDULE.map((s) => <Row key={s.from} title={<span className={s.to < ym ? 'text-sub' : s.from <= ym ? 'font-bold' : ''}>{s.text}</span>} sub={<span className="num">{mm(s.from)}~{Number(s.to.slice(5))}월{s.from <= ym && ym <= s.to ? ', 지금' : ''}</span>} />)}
      <TextInput className="mt-4" type="date" label="피부과 진료일" value={visit ?? ''} onChange={(v) => void patchSettings({ clinicVisitDate: v || undefined })} />
      {visit && <p className="mt-2 text-[15px] text-sub">12주 뒤 재방문: {fmtDate(addDays(visit, 84))}</p>}
    </Section>
  );
}

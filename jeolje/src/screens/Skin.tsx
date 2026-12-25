import { useState } from 'react';
import { newId, patchSettings, retryProduct, saveProduct, saveSkinLog, setTasks, usePhotos } from '../data/store';
import { addDays, diffDays, formatKo } from '../domain/date';
import { PAUSED_PRODUCTS } from '../domain/defaults';
import { clinicReasons, isPhotoDay, productWait, RED_FLAGS, routine, stageGate, TREATMENTS, weeklyLesions } from '../domain/skin';
import type { Product, Score, SkinLog, TreatmentId } from '../domain/types';
import { useApp } from '../ui/app-context';
import { Button, CheckRow, cx, Field, Icon, inputClass, Notice, PageTitle, Section, Segmented, Sheet, Stepper, toast, Toggle } from '../ui/kit';
import { josa } from '../ui/labels';
import { ANGLES, Camera, PhotoThumb } from '../ui/photos';

const STAGE_KO = { 1: '1단계 진정', 2: '2단계 치료', 3: '3단계 유지' } as const;

export function Skin() {
  const { data, today } = useApp();
  const { skin } = data.settings;
  const [sheet, setSheet] = useState<'product' | 'emergency' | null>(null);
  const clinic = clinicReasons(skin, data.skinLogs, today);
  const gate = stageGate(skin, data.skinLogs, today);
  const rx = data.products.filter((p) => p.prescribed && !p.endDate);
  const r = routine(skin, data.products, today);
  const log = data.dailyLogs.find((d) => d.date === today);
  const has = (id: string) => !!log?.doneTaskIds.includes(id);
  const weeks = weeklyLesions(data.skinLogs);
  const lastWeek = weeks[weeks.length - 1];

  return (
    <>
      <PageTitle sub={`${STAGE_KO[skin.stage]}, ${Math.max(1, diffDays(skin.stageStart, today) + 1)}일째`}>피부</PageTitle>

      {clinic.length > 0 && (
        <Notice medical>
          <b className="text-lg">피부과 진료 권장</b>
          <ul className="mt-1 list-disc pl-5">{clinic.map((c) => <li key={c}>{c}</li>)}</ul>
        </Notice>
      )}

      <Section title="오늘 루틴">
        {rx.length > 0 && <p className="mb-2">처방이 이 루틴보다 우선합니다. 의사가 알려준 순서와 다르면 처방을 따르세요.</p>}
        {(['am', 'pm'] as const).map((k) => (
          <div key={k} className={cx(k === 'pm' && 'mt-3 border-t border-line pt-3')}>
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold">{k === 'am' ? '아침' : '저녁'}</h3>
              {!r[k].every((x) => has(x.id)) && <Button variant="quiet" className="-mr-4" onClick={() => void setTasks(today, r[k].map((x) => x.id), true)}>모두 완료</Button>}
            </div>
            {r[k].map((x) => <CheckRow key={x.id} on={has(x.id)} label={x.label} note={x.note} onChange={(v) => void setTasks(today, [x.id], v)} />)}
          </div>
        ))}
        {skin.stage === 1 && <p className="mt-3 border-t border-line pt-3 text-sub">진정하는 동안 쓰던 앰플은 모두 쉽니다. 수분크림과 자외선차단제는 ‘논코메도제닉’ 표시가 있는 것으로 고르세요.</p>}
        {skin.stage === 2 && <p className="mt-3 border-t border-line pt-3">치료를 시작하고 트러블이 줄기까지 최소 6~8주가 걸립니다. 좋아져도 바로 끊지 말고, 중단은 의사나 약사와 정하세요.</p>}
      </Section>

      <Photos />
      <DailyForm key={data.skinLogs.find((l) => l.date === today)?.id ?? 'new'} />

      {skin.stage === 2 && !rx.length && <TreatmentPicker />}
      {skin.stage === 3 && <Retry />}

      {gate.next && (
        <Section title={`${STAGE_KO[gate.next]}로 가는 조건`}>
          <ul className="divide-y divide-line">{gate.checks.map((c) => <li key={c.label} className="flex min-h-12 items-center justify-between gap-3">{c.label}<span className={c.ok ? 'flex items-center gap-1 font-semibold text-accent' : 'text-sub'}>{c.ok ? <><Icon name="check" size={20} />충족</> : '아직'}</span></li>)}</ul>
          {gate.ready && <Button variant="primary" className="mt-3 w-full" onClick={() => void patchSettings((s) => ({ skin: { ...s.skin, stage: gate.next!, stageStart: today } }))}>{STAGE_KO[gate.next]} 시작</Button>}
        </Section>
      )}

      <Section title="쓰는 제품" action={<Button variant="quiet" className="-mr-4" onClick={() => setSheet('product')}>새 제품</Button>}>
        {!data.products.length && <p className="text-sub">새 제품이나 처방약을 쓰기 시작하면 적어 두세요. 처방약은 루틴에 바로 들어갑니다.</p>}
        <ul className="divide-y divide-line">
          {data.products.map((p) => (
            <li key={p.id} className="flex min-h-14 items-center justify-between gap-3">
              <span>{p.name}<span className="block text-sm text-sub">{p.prescribed && '처방, '}{formatKo(p.startDate, false)}부터{p.endDate && ` ${formatKo(p.endDate, false)}까지`}</span></span>
              {!p.endDate && <Button onClick={() => void saveProduct({ ...p, endDate: today < p.startDate ? p.startDate : addDays(today, -1) })}>그만 쓰기</Button>}
            </li>
          ))}
        </ul>
        {lastWeek && <p className="mt-3 border-t border-line pt-3 text-sub">이번 기록 주 트러블 평균 {lastWeek.avg.toFixed(1)}개. 추이는 기록 탭에 있습니다.</p>}
      </Section>

      <Section><Button variant="danger" className="w-full py-3" onClick={() => setSheet('emergency')}>얼굴이나 입술이 붓거나 숨쉬기 힘들어요</Button></Section>

      <Sheet open={sheet === 'emergency'} onClose={() => setSheet(null)} title="바로 119에 연락하세요">
        <p className="text-lg text-danger">바른 제품을 멈추고 물로 씻어 낸 뒤, 지금 119에 전화하세요. 심한 알레르기 반응일 수 있습니다.</p>
        <a href="tel:119" className="mt-4 grid min-h-16 place-items-center rounded-xl bg-danger text-xl font-extrabold text-page">119 전화하기</a>
      </Sheet>
      <Sheet open={sheet === 'product'} onClose={() => setSheet(null)} title="새 제품"><ProductForm close={() => setSheet(null)} /></Sheet>
    </>
  );
}

function Photos() {
  const { today, ctx } = useApp();
  const photos = usePhotos('skin');
  const [open, setOpen] = useState(false);
  const dates = [...new Set((photos ?? []).map((p) => p.date))].sort();
  const latest = dates[dates.length - 1];
  const due = isPhotoDay(today, ctx?.pos.phase.kind === 'semester');
  const onSaved = (angle: string) => {
    const have = new Set([...(photos ?? []).filter((p) => p.date === today).map((p) => p.angle as string), angle]);
    if (have.size === 3) void setTasks(today, ['photo'], true);
  };
  return (
    <section className="bg-photo px-5 py-5 text-black sm:rounded-2xl">
      <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-extrabold">{latest ? `최근 사진, ${formatKo(latest, false)}` : '피부 사진'}</h2>{due && <span className="font-semibold">오늘 찍는 날</span>}</div>
      {latest ? (
        <div className="grid grid-cols-3 gap-2">{ANGLES.skin.map(([id, label]) => <PhotoThumb key={id} label={label} photo={photos!.find((p) => p.date === latest && p.angle === id)} />)}</div>
      ) : <p>정면, 왼쪽, 오른쪽을 찍어 두면 다음 사진부터 겹쳐서 각도를 맞춥니다. 사진은 이 기기 밖으로 나가지 않습니다.</p>}
      <button type="button" onClick={() => setOpen(true)} className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-white text-lg font-semibold text-black"><Icon name="camera" />사진 찍기</button>
      {open && <Camera kind="skin" date={today} photos={photos ?? []} onSaved={onSaved} onClose={() => setOpen(false)} />}
    </section>
  );
}

const SCORES = [{ value: 0, label: '없음' }, { value: 1, label: '약함' }, { value: 2, label: '중간' }, { value: 3, label: '심함' }] as const;

function DailyForm() {
  const { data, today } = useApp();
  const saved = data.skinLogs.find((l) => l.date === today);
  const last = data.skinLogs[data.skinLogs.length - 1];
  const wheyToday = data.meals.some((m) => m.date === today && (m.presetId === 'protein' || /유청|웨이|프로틴/.test(m.name)));
  const [v, setV] = useState<SkinLog>(saved ?? {
    id: newId(), date: today, stage: data.settings.skin.stage, lesionCount: last?.lesionCount ?? 0, oil: last?.oil ?? 0, sting: 0, itch: 0,
    shaved: false, dairy: false, whey: wheyToday, redFlags: last?.redFlags ?? [],
  });
  const score = (key: 'oil' | 'sting' | 'itch', label: string) => (
    <div><p className="mb-1 font-semibold">{label}</p><Segmented<Score> label={label} value={v[key]} onChange={(n) => setV({ ...v, [key]: n })} options={SCORES} /></div>
  );
  return (
    <Section title="오늘 피부 상태" action={saved && <span className="flex items-center gap-1 font-semibold text-accent"><Icon name="check" size={20} />기록함</span>}>
      <div className="space-y-4">
        <div><p className="mb-1 font-semibold">붉은 트러블 수</p><Stepper big label="붉은 트러블 수" unit="개" step={1} max={200} value={v.lesionCount} onChange={(lesionCount) => setV({ ...v, lesionCount })} /></div>
        {score('sting', '따가움')}
        {score('oil', '번들거림')}
        {score('itch', '가려움')}
        <div>
          <p className="mb-1 font-semibold">오늘 있었던 일</p>
          <div className="flex flex-wrap gap-2">
            <Toggle on={v.shaved} onChange={(shaved) => setV({ ...v, shaved })}>면도</Toggle>
            <Toggle on={v.dairy} onChange={(dairy) => setV({ ...v, dairy })}>유제품</Toggle>
            <Toggle on={v.whey} onChange={(whey) => setV({ ...v, whey })}>유청 단백질</Toggle>
          </div>
        </div>
        <div>
          <p className="font-semibold">해당하면 체크하세요</p>
          {RED_FLAGS.map((f) => <CheckRow key={f.id} label={f.label} on={v.redFlags.includes(f.id)} onChange={(on) => setV({ ...v, redFlags: on ? [...v.redFlags, f.id] : v.redFlags.filter((x) => x !== f.id) })} />)}
        </div>
      </div>
      <Button variant="primary" big className="mt-3 w-full" onClick={() => { void saveSkinLog({ ...v, stage: data.settings.skin.stage }); toast('피부 상태를 기록했습니다'); }}>{saved ? '다시 저장' : '저장'}</Button>
    </Section>
  );
}

function TreatmentPicker() {
  const { data, today } = useApp();
  const { skin } = data.settings;
  const [asked, setAsked] = useState(false);
  const current = TREATMENTS.find((t) => t.id === skin.treatment?.id);
  const [changing, setChanging] = useState(false);
  const set = (id: TreatmentId, everyDays: 1 | 2 | 3) => {
    void patchSettings((s) => ({ skin: { ...s.skin, treatment: { id, everyDays, startDate: s.skin.treatment?.id === id ? s.skin.treatment.startDate : today } } }));
    setChanging(false);
  };
  if (current && !changing) {
    return (
      <Section title="치료 성분" action={<Button variant="quiet" className="-mr-4" onClick={() => setChanging(true)}>바꾸기</Button>}>
        <p className="text-xl font-extrabold">{current.name}</p>
        <p className="text-sub">{formatKo(skin.treatment!.startDate, false)} 시작, {Math.floor(diffDays(skin.treatment!.startDate, today) / 7) + 1}주째. {current.caution}</p>
        <div className="mt-3"><Segmented label="바르는 간격" value={skin.treatment!.everyDays} onChange={(n) => set(current.id, n)} options={[{ value: 3, label: '3일에 한 번' }, { value: 2, label: '이틀에 한 번' }, { value: 1, label: '매일' }]} /></div>
      </Section>
    );
  }
  return (
    <Section title="치료 성분 하나 고르기">
      <p className="text-sub">피부과 처방이 없을 때만 고릅니다. 한 번에 하나만 쓰고, 알레르기와 먹는 약을 약사에게 먼저 알리세요.{data.profile.medications.length > 0 && ` 적어 둔 약: ${data.profile.medications.join(', ')}`}</p>
      <CheckRow on={asked} onChange={setAsked} label="약사에게 확인했습니다" />
      <ul className="divide-y divide-line border-t border-line">
        {TREATMENTS.map((t) => (
          <li key={t.id} className="flex items-center gap-3 py-3">
            <div className="flex-1"><p className="font-semibold">{t.name}</p><p className="text-sm text-sub">{t.buy}. {t.good}. {t.caution}</p></div>
            {t.rx ? <span className="shrink-0 text-sm text-sub">처방 필요</span> : <Button disabled={!asked} onClick={() => set(t.id, t.everyDays)}>선택</Button>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Retry() {
  const { data, today } = useApp();
  const wait = productWait(data.products, today);
  const weeks = weeklyLesions(data.skinLogs);
  const [a, b] = [weeks[weeks.length - 2], weeks[weeks.length - 1]];
  const trying = data.products.find((p) => p.retry && !p.endDate && diffDays(p.startDate, today) < 28);
  const worse = trying && a && b && b.avg > a.avg;
  return (
    <Section title="쉬던 앰플 다시 시도">
      <p className="text-sub">2주 간격으로 하나씩, 처음 2주는 월·수·금 저녁에만 씁니다.</p>
      {worse && <p className="mt-2 font-semibold">지난주보다 트러블이 늘었습니다. {josa(trying.name, '을/를')} 빼세요.</p>}
      <ul className="mt-2 divide-y divide-line">
        {PAUSED_PRODUCTS.map((p) => {
          const cur = data.products.find((x) => x.id === p.id);
          return (
            <li key={p.id} className="flex min-h-16 items-center justify-between gap-3">
              <span>{p.name}{cur?.endDate && <span className="block text-sm text-sub">뺐음</span>}</span>
              {cur && !cur.endDate ? <Button onClick={() => void saveProduct({ ...cur, endDate: addDays(today, -1) })}>빼기</Button>
                : <Button disabled={!!wait} onClick={() => void retryProduct(p.id, today)}>{wait ? `${formatKo(wait, false)}부터` : '다시 시도'}</Button>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function ProductForm({ close }: { close: () => void }) {
  const { data, today } = useApp();
  const [name, setName] = useState('');
  const [prescribed, setPrescribed] = useState(false);
  const [slot, setSlot] = useState<NonNullable<Product['slot']>>('pm');
  const [warn, setWarn] = useState<string | null>(null);
  const save = () => {
    void saveProduct({ id: newId(), name: name.trim(), startDate: today, prescribed, slot: prescribed ? slot : undefined });
    close();
  };
  if (warn) {
    return (
      <div>
        <p>2주 안에 추가한 제품이 있습니다. 한꺼번에 바꾸면 트러블이 났을 때 무엇 때문인지 알 수 없습니다. <b>{formatKo(warn)}</b>부터 쓰세요.</p>
        <div className="mt-4 grid gap-2"><Button variant="primary" big onClick={close}>그때까지 미루기</Button><Button onClick={save}>이미 발라서 기록만 남기기</Button></div>
      </div>
    );
  }
  return (
    <div>
      <Field label="제품 이름"><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <CheckRow on={prescribed} onChange={setPrescribed} label="피부과에서 처방받은 약" note="오늘부터 루틴에 넣습니다" />
      {prescribed && <Segmented label="바르는 때" value={slot} onChange={setSlot} options={[{ value: 'am', label: '아침' }, { value: 'pm', label: '저녁' }, { value: 'both', label: '둘 다' }]} />}
      <Button variant="primary" big className="mt-4 w-full" disabled={!name.trim()} onClick={() => { const w = prescribed ? null : productWait(data.products, today); if (w) setWarn(w); else save(); }}>추가</Button>
    </div>
  );
}

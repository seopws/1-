import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { BlobImage } from '@/components/Photo';
import { Empty, IconButton, Section, SubHeader } from '@/components/ui';
import { patchSettings, useRows } from '@/db/storage';
import { fmtShort } from '@/domain/date';
import { monthKo, monthReport, photoPair, reportMonths, type Compare } from '@/domain/report';
import { useCalc } from '@/state/derived';
import { go } from '@/state/router';
import { SKIN_ANGLES } from '../skin/Camera';
import { ANGLES } from './Measure';
import { SetBars } from './SetsPanel';

export default function ReportScreen({ ym }: { ym?: string }) {
  const d = useCalc();
  const months = reportMonths(d.start, d.today);
  const cur = ym && months.includes(ym) ? ym : months[0];
  const r = useMemo(() => (cur ? monthReport(d, cur) : null), [d, cur]);
  const body = useRows('bodyPhotos'); const skin = useRows('skinPhotos');
  useEffect(() => { if (cur && !r?.partial && cur > (d.settings.reportSeen ?? '')) void patchSettings({ reportSeen: cur }); }, [cur, r?.partial, d.settings.reportSeen]);
  if (!cur || !r) return <><SubHeader title="월간 리포트" onBack={() => go('stats')} /><Section><Empty>첫 달을 시작하면 볼 수 있음</Empty></Section></>;
  const i = months.indexOf(cur);
  const pairs = [
    ...ANGLES.map((a) => ({ label: `몸 ${a.label}`, p: photoPair(body ?? [], a.value, cur) })),
    ...SKIN_ANGLES.map((a) => ({ label: `피부 ${a.label}`, p: photoPair(skin ?? [], a.value, cur) })),
  ].filter((x) => x.p);
  return (
    <>
      <SubHeader title="월간 리포트" onBack={() => go('stats')} />
      <div className="flex items-center justify-between px-2 pt-2">
        <IconButton label="이전 달" disabled={i >= months.length - 1} onClick={() => go(`stats/report/${months[i + 1]}`, true)}><ChevronLeft size={22} /></IconButton>
        <p className="num text-xl font-bold">{monthKo(cur)}</p>
        <IconButton label="다음 달" disabled={i <= 0} onClick={() => go(`stats/report/${months[i - 1]}`, true)}><ChevronRight size={22} /></IconButton>
      </div>
      {r.partial && <p className="px-5 pt-1 text-center text-sm text-sub">{fmtShort(r.to)}까지의 중간 집계. 말일에 완성됨</p>}
      <Section title="예상 1RM"><Table rows={r.lifts} /><p className="mt-2 text-sm text-sub">그 달의 최고 기록</p></Section>
      <Section title="체중과 둘레"><Table rows={r.body} /></Section>
      <Section title="피부"><Table rows={[r.lesions]} /></Section>
      <Section title="부위별 세트">
        <p className="num text-[15px] text-sub">운동 {r.workouts}회, 직접 세트 {r.sets.doneTotal} / 계획 {r.sets.planTotal}</p>
        <SetBars s={r.sets} />
      </Section>
      <Section title="사진 비교">
        {!pairs.length && <Empty>이달 사진이 없음</Empty>}
        {pairs.map(({ label, p }) => (
          <div key={label} className="mb-6 last:mb-0">
            <h3 className="mb-2 text-[15px] font-semibold">{label}</h3>
            <div className="grid grid-cols-2 gap-2">
              {p!.before ? <figure><BlobImage blob={p!.before.blob} alt={`${label} ${fmtShort(p!.before.date)}`} className="aspect-[3/4] w-full rounded-xl bg-photo object-contain" /><figcaption className="num mt-1.5 text-sm text-sub">{p!.from}, {fmtShort(p!.before.date)}</figcaption></figure>
                : <div className="grid aspect-[3/4] place-items-center rounded-xl bg-panel p-4 text-center text-sm text-sub">비교할 이전 사진이 없음</div>}
              <figure><BlobImage blob={p!.now.blob} alt={`${label} ${fmtShort(p!.now.date)}`} className="aspect-[3/4] w-full rounded-xl bg-photo object-contain" /><figcaption className="num mt-1.5 text-sm text-sub">{fmtShort(p!.now.date)}</figcaption></figure>
            </div>
          </div>
        ))}
      </Section>
    </>
  );
}

function Table({ rows }: { rows: Compare[] }) {
  const f = (v: number | undefined, c: Compare) => (v == null ? '없음' : `${v.toFixed(c.digits)}${c.unit}`);
  return (
    <ul>{rows.map((c) => {
      const diff = c.now != null && c.before != null ? c.now - c.before : null;
      return (
        <li key={c.label} className="num flex items-baseline gap-3 border-b border-line py-3 last:border-0">
          <span className="flex-1">{c.label}</span>
          <span className="text-right text-[15px] text-sub">{c.before == null ? '' : `${c.beforeLabel} ${f(c.before, c)}`}{diff != null && <span className="block">{Math.abs(diff) < 0.5 / 10 ** c.digits ? '그대로' : `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(c.digits)}`}</span>}</span>
          <span className={`min-w-20 text-right ${c.now == null ? 'text-sub' : 'text-xl font-bold'}`}>{f(c.now, c)}</span>
        </li>
      );
    })}</ul>
  );
}

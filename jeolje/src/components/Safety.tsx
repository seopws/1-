import { Phone, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { patchRow } from '@/db/storage';
import { EMERGENCY, RED_FLAGS } from '@/domain/skin';
import { useApp } from '@/state/app';
import { resolveFlags, useSafety } from '@/state/skin';
import { Button, Notice, Sheet } from './ui';

/** 진료 권장 배너. '진료/조치 완료'를 누를 때까지 남는다. */
export function SafetyBanner({ className = '' }: { className?: string }) {
  const { flags } = useSafety();
  const [ask, setAsk] = useState(false);
  if (!flags.length) return null;
  return (
    <div className={className}>
      <Notice tone="warn" action={<Button onClick={() => setAsk(true)}>진료/조치 완료</Button>}>
        <span className="font-bold">피부과 진료를 권함.</span> {flags.map((f) => RED_FLAGS.find((r) => r.id === f)?.text).filter(Boolean).join(', ')}
      </Notice>
      <Sheet open={ask} title="진료/조치 완료" onClose={() => setAsk(false)} footer={<><Button className="flex-1" onClick={() => setAsk(false)}>아직</Button><Button variant="primary" className="flex-1" onClick={() => { void resolveFlags(); setAsk(false); }}>완료함</Button></>}>
        <p>진료를 받았거나 증상이 가라앉았을 때만 끄기. 새로 체크하면 다시 나타남</p>
      </Sheet>
    </div>
  );
}

/** 부종·호흡곤란은 화면 전체를 덮는다. */
export function EmergencyScreen() {
  const { emergency } = useSafety();
  const { skinLogs } = useApp();
  const [ask, setAsk] = useState(false);
  if (!emergency) return null;
  const ids: string[] = EMERGENCY.map((e) => e.id);
  const undo = () => Promise.all(skinLogs.filter((l) => l.redFlags.some((f) => ids.includes(f))).map((l) => patchRow('skinLogs', l.id, (x) => ({ ...x, redFlags: x.redFlags.filter((f) => !ids.includes(f)), emergencyTriggered: false }))));
  return (
    <div role="alertdialog" aria-modal="true" aria-label="응급 경고" className="fixed inset-0 z-[70] flex justify-center bg-warn text-black">
      <div className="flex w-full max-w-[430px] flex-col justify-between overflow-y-auto px-6 pt-[calc(48px+env(safe-area-inset-top))] pb-[calc(24px+env(safe-area-inset-bottom))]">
        <div>
          <TriangleAlert size={56} aria-hidden />
          <p className="mt-6 text-[40px] leading-tight font-bold">사용 중단 및<br />즉시 119 연락</p>
          <p className="mt-4 text-lg">얼굴이나 입술이 붓거나 숨쉬기 어려우면 심한 알레르기 반응일 수 있음. 바른 제품을 씻어 내고 바로 도움을 받기</p>
        </div>
        <div className="mt-8 space-y-2">
          <a href="tel:119" className="flex min-h-16 items-center justify-center gap-2 rounded-xl bg-black text-xl font-bold text-ink"><Phone size={22} />119 전화</a>
          {ask ? (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="min-h-14 rounded-xl border-2 border-black font-bold" onClick={() => void resolveFlags()}>조치를 마침</button>
              <button type="button" className="min-h-14 rounded-xl border-2 border-black font-bold" onClick={() => void undo()}>잘못 눌렀음</button>
            </div>
          ) : <button type="button" className="min-h-14 w-full rounded-xl font-bold" onClick={() => setAsk(true)}>진료/조치 완료</button>}
        </div>
      </div>
    </div>
  );
}

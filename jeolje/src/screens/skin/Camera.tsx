import { ImagePlus, SwitchCamera, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BlobImage } from '@/components/Photo';
import { toast } from '@/components/toast';
import { Button, IconButton, Segmented } from '@/components/ui';
import { toJpeg } from '@/state/photo';
import type { SkinPhoto } from '@/types';

export const SKIN_ANGLES: { value: SkinPhoto['angle']; label: string; guide: string }[] = [
  { value: 'front', label: '정면', guide: '턱을 살짝 들고 정면' }, { value: 'left', label: '왼쪽', guide: '왼쪽 볼이 보이게 돌리기' }, { value: 'right', label: '오른쪽', guide: '오른쪽 볼이 보이게 돌리기' },
];

/** 이전 사진을 겹쳐 보며 찍는다. 미리보기만 거울처럼 뒤집고 저장은 원래 방향으로 한다. */
export function SkinCamera({ first, previous, onSave, onClose }: {
  first: SkinPhoto['angle']; previous: (a: SkinPhoto['angle']) => Blob | undefined; onSave: (a: SkinPhoto['angle'], b: Blob) => Promise<void>; onClose: () => void;
}) {
  const [angle, setAngle] = useState(first);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [state, setState] = useState<'wait' | 'live' | 'none'>('wait');
  const [ghost, setGhost] = useState(35);
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const mirror = facing === 'user';
  const prev = previous(angle);

  useEffect(() => {
    let on = true; let stream: MediaStream | undefined;
    setState('wait');
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('없음');
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } } });
        if (!on || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        if (on) setState('live');
      } catch { if (on) setState('none'); }
    })();
    return () => { on = false; stream?.getTracks().forEach((t) => t.stop()); };
  }, [facing]);

  const keep = async (src: Blob | HTMLVideoElement) => {
    setBusy(true);
    try {
      await onSave(angle, await toJpeg(src));
      const next = SKIN_ANGLES[SKIN_ANGLES.findIndex((a) => a.value === angle) + 1];
      toast(`${SKIN_ANGLES.find((a) => a.value === angle)!.label} 사진을 저장함`);
      if (next) setAngle(next.value); else onClose();
    } catch { toast('사진을 읽지 못함. 다른 사진으로 다시 시도'); } finally { setBusy(false); }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="피부 사진 찍기" className="fixed inset-0 z-50 flex justify-center bg-photo">
      <div className="flex w-full max-w-[430px] flex-col pt-[env(safe-area-inset-top)] pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between px-2 text-black">
          <IconButton label="닫기" className="active:!bg-white/20" onClick={onClose}><X size={26} /></IconButton>
          <p className="font-semibold">{SKIN_ANGLES.find((a) => a.value === angle)!.guide}</p>
          <IconButton label="앞뒤 카메라 바꾸기" className="active:!bg-white/20" disabled={state !== 'live'} onClick={() => setFacing(mirror ? 'environment' : 'user')}><SwitchCamera size={24} /></IconButton>
        </div>
        <div className="relative mx-4 min-h-0 flex-1 overflow-hidden rounded-2xl bg-photo">
          <video ref={video} playsInline muted className={`size-full object-contain ${mirror ? '-scale-x-100' : ''} ${state === 'live' ? '' : 'invisible'}`} />
          {prev && state === 'live' && ghost > 0 && <BlobImage blob={prev} alt="" className={`pointer-events-none absolute inset-0 size-full object-contain ${mirror ? '-scale-x-100' : ''}`} style={{ opacity: ghost / 100 }} />}
          {state === 'none' && <div className="absolute inset-0 grid place-items-center p-8 text-center text-black">이 화면에서는 카메라를 열 수 없음. 아래 버튼으로 기본 카메라나 앨범을 쓰기</div>}
        </div>
        <div className="space-y-3 px-4 pt-3 text-black">
          {prev && state === 'live' && (
            <label className="flex items-center gap-3 text-[15px] font-semibold">이전 사진 겹치기
              <input type="range" min={0} max={70} step={5} value={ghost} onChange={(e) => setGhost(Number(e.target.value))} className="scrub flex-1" style={{ '--fill': `${(ghost / 70) * 100}%` } as React.CSSProperties} />
            </label>
          )}
          <Segmented label="각도" value={angle} onChange={setAngle} options={SKIN_ANGLES} className="text-ink" />
          <input ref={file} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void keep(f); }} />
          <div className="flex gap-2">
            {state === 'live' && <Button variant="primary" className="min-h-14 flex-1 text-lg" disabled={busy} onClick={() => video.current && void keep(video.current)}>찍기</Button>}
            <Button variant={state === 'live' ? 'secondary' : 'primary'} className={`min-h-14 text-ink ${state === 'live' ? '' : 'flex-1 !text-black'}`} disabled={busy} onClick={() => file.current?.click()}><ImagePlus size={20} />{state === 'live' ? '파일' : '기본 카메라로 찍기'}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

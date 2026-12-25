import { useEffect, useMemo, useRef, useState } from 'react';
import { addPhoto, type PhotoKind } from '../data/store';
import type { ISODate } from '../domain/date';
import type { BodyAngle, BodyPhoto, SkinAngle, SkinPhoto } from '../domain/types';
import { Button, cx, toast } from './kit';

export const ANGLES = {
  skin: [['front', '정면'], ['left', '왼쪽'], ['right', '오른쪽']],
  body: [['front', '정면'], ['side', '옆'], ['back', '뒤']],
} as const;
type Photo = SkinPhoto | BodyPhoto;

export function useBlobUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) { setUrl(undefined); return; }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

const MAX_SIDE = 1280;
/** 긴 변 1280px JPEG로 줄인다. */
async function shrink(src: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('사진을 저장하지 못했습니다'))), 'image/jpeg', 0.88));
}

/** 이전 사진을 반투명으로 겹친 카메라. 카메라를 못 쓰면 사진 고르기로 넘어간다. */
export function Camera({ kind, date, photos, onClose, onSaved }: { kind: PhotoKind; date: ISODate; photos: readonly Photo[]; onClose: () => void; onSaved: (angle: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [step, setStep] = useState(0);
  const [facing, setFacing] = useState<'user' | 'environment'>(kind === 'skin' ? 'user' : 'environment');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [overlay, setOverlay] = useState(true);
  const [angle, label] = ANGLES[kind][step]!;
  const prev = useMemo(() => [...photos].filter((p) => p.angle === angle && p.date < date).sort((a, b) => b.date.localeCompare(a.date))[0], [photos, angle, date]);
  const prevUrl = useBlobUrl(prev?.blob);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let live = true;
    const media = navigator.mediaDevices?.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    if (!media) { setFailed(true); return; }
    media.then((m) => {
      if (!live) { m.getTracks().forEach((t) => t.stop()); return; }
      stream = m;
      setFailed(false);
      if (video.current) video.current.srcObject = m;
    }, () => live && setFailed(true));
    return () => { live = false; stream?.getTracks().forEach((t) => t.stop()); };
  }, [facing]);

  const save = async (blob: Blob) => {
    await addPhoto(kind, { date, angle: angle as SkinAngle & BodyAngle, blob });
    onSaved(angle);
    if (step < 2) setStep(step + 1);
    else { toast('사진 3장을 저장했습니다'); onClose(); }
  };
  const guard = async (f: () => Promise<void>) => {
    setBusy(true);
    try { await f(); } catch (e) { toast((e as Error).message || '사진을 저장하지 못했습니다'); }
    setBusy(false);
  };
  const shoot = () => guard(async () => {
    const v = video.current!;
    if (!v.videoWidth) throw new Error('카메라가 아직 준비되지 않았습니다');
    await save(await shrink(v, v.videoWidth, v.videoHeight));
  });
  const pick = (file: File | undefined) => file && guard(async () => {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
    await save(await shrink(img, img.width, img.height));
    img.close();
  });

  return (
    <div role="dialog" aria-modal="true" aria-label={`${label} 사진 찍기`} className="fixed inset-0 z-40 flex flex-col bg-photo text-black">
      <div className="safe-top flex items-center justify-between px-5"><p className="py-4 text-xl font-extrabold">{label} <span className="font-normal">({step + 1}/3)</span></p><button type="button" className="min-h-12 px-3 font-semibold" onClick={onClose}>닫기</button></div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div className={cx('absolute inset-0', facing === 'user' && !failed && '-scale-x-100')}>
          {!failed && <video ref={video} autoPlay playsInline muted className="size-full object-contain" />}
          {overlay && prevUrl && <img src={prevUrl} alt="" className={cx('absolute inset-0 size-full object-contain', failed ? 'opacity-100' : 'opacity-40')} />}
        </div>
        {failed && !prevUrl && <p className="absolute inset-0 grid place-items-center px-8 text-center">카메라를 쓸 수 없습니다. 설정에서 카메라 권한을 켜거나, 아래에서 사진을 고르세요.</p>}
      </div>
      <div className="space-y-3 px-5 pt-3" style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
        <p className="text-center">{prev ? `${prev.date} 사진과 겹쳐 같은 각도를 맞추세요` : '같은 자리, 같은 조명에서 찍으세요'}</p>
        <div className="flex gap-2">
          {prev && <button type="button" className="min-h-12 flex-1 rounded-xl bg-black/60 px-2 font-semibold text-white" onClick={() => setOverlay(!overlay)}>{overlay ? '겹쳐 보기 끄기' : '겹쳐 보기'}</button>}
          {!failed && <button type="button" className="min-h-12 flex-1 rounded-xl bg-black/60 px-2 font-semibold text-white" onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}>카메라 전환</button>}
          <label className="flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl bg-black/60 px-2 font-semibold text-white">사진 고르기<input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
        </div>
        {!failed && <Button big className="w-full !bg-white !text-black" disabled={busy} onClick={() => void shoot()}>{label} 찍기</Button>}
      </div>
    </div>
  );
}

export function PhotoThumb({ photo, label, className }: { photo?: Photo; label: string; className?: string }) {
  const url = useBlobUrl(photo?.blob);
  return (
    <figure className={className}>
      <div className="grid aspect-[3/4] place-items-center overflow-hidden bg-photo">
        {url && photo ? <img src={url} alt={`${photo.date} ${label}`} className="size-full object-contain" /> : <span>없음</span>}
      </div>
      <figcaption className="mt-1 text-center text-sm">{label}</figcaption>
    </figure>
  );
}

/** 같은 각도의 두 날짜를 나란히. 배경은 항상 중간 회색 */
export function Compare({ kind, photos, from }: { kind: PhotoKind; photos: readonly Photo[]; from?: ISODate }) {
  const [angle, setAngle] = useState<string>('front');
  const list = photos.filter((p) => p.angle === angle);
  const dates = list.map((p) => p.date);
  const [a, setA] = useState<ISODate | null>(null);
  const [b, setB] = useState<ISODate | null>(null);
  const left = list.find((p) => p.date === a) ?? list.find((p) => !from || p.date >= from) ?? list[0];
  const right = list.find((p) => p.date === b) ?? list[list.length - 1];
  const select = (value: string | undefined, set: (d: string) => void, label: string) => (
    <select aria-label={label} value={value ?? ''} onChange={(e) => set(e.target.value)} className="min-h-12 w-full rounded-lg bg-black/60 px-2 text-white">
      {dates.map((d) => <option key={d} value={d} className="text-black">{d}</option>)}
    </select>
  );
  if (!photos.length) return <p className="bg-photo px-5 py-10 text-center text-black">사진이 두 번 이상 쌓이면 나란히 비교할 수 있습니다.</p>;
  return (
    <div className="bg-photo p-3 text-black">
      <div className="mb-3 flex gap-2">
        {ANGLES[kind].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={angle === id} onClick={() => { setAngle(id); setA(null); setB(null); }} className={cx('min-h-12 flex-1 rounded-lg font-semibold', angle === id ? 'bg-white text-black' : 'bg-black/60 text-white')}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>{select(left?.date, setA, '이전 날짜')}<PhotoThumb className="mt-2" photo={left} label="이전" /></div>
        <div>{select(right?.date, setB, '이후 날짜')}<PhotoThumb className="mt-2" photo={right} label="이후" /></div>
      </div>
    </div>
  );
}

import { Plus, RotateCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/toast';
import { Button, Segmented } from '@/components/ui';
import { ALL_MUSCLES, MUSCLE_KO } from '@/data/muscles';
import { patchModel } from '@/state/model';
import { DEFAULT_ANCHORS, MAX_ANCHORS, parseAnchors, stringifyAnchors } from '@/three/anchors';
import type { Anchor, BodyModel, MuscleId } from '@/types';

type Draft = { list: Anchor[]; at: number };
const SIDES: { value: Anchor['side']; label: string }[] = [{ value: 'front', label: '앞' }, { value: 'any', label: '모두' }, { value: 'back', label: '뒤' }];
/** 앵커 위치·반경 편집. 표면을 누르면 고른 앵커가 그 자리로 옮겨 간다. */
export function AnchorEditor({ draft, setDraft, point, model, auto, onClose }: {
  draft: Draft; setDraft: (f: (d: Draft) => Draft) => void; point?: [number, number, number]; model: BodyModel; auto?: 'mesh' | 'anchor'; onClose: () => void;
}) {
  const [json, setJson] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const cur = draft.list[draft.at] as Anchor | undefined;
  const shade = model.mode === 'auto' ? auto : model.mode;
  const edit = (patch: Partial<Anchor>) => setDraft((d) => ({ ...d, list: d.list.map((a, i) => (i === d.at ? { ...a, ...patch } : a)) }));
  const slider = (label: string, value: number, min: number, max: number, on: (v: number) => void) => (
    <label className="num grid grid-cols-[3rem_1fr_3.5rem] items-center gap-3 text-[15px]"><span className="text-sub">{label}</span>
      <input type="range" className="scrub" min={min} max={max} step={0.001} value={value} onChange={(e) => on(Number(e.target.value))} style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} />
      <span className="text-right">{value.toFixed(3)}</span></label>
  );
  return (
    <div className="space-y-4 px-5 pt-4">
      <Segmented label="채색 방식" value={model.mode} onChange={(mode) => void patchModel(model.id, { mode })} options={[{ value: 'auto', label: '자동' }, { value: 'mesh', label: '부위별 메시' }, { value: 'anchor', label: '앵커' }]} />
      <p className="num text-[15px] text-sub">{shade === 'mesh' ? '지금은 부위별 메시로 칠해서 앵커를 쓰지 않음. 앵커로 바꾸면 결과를 볼 수 있음' : point ? `누른 곳 (${point.map((v) => v.toFixed(3)).join(', ')})` : '몸 표면을 누르면 고른 앵커가 그 자리로 옮겨 감'}</p>
      {cur && (
        <>
          <select aria-label="앵커" value={draft.at} onChange={(e) => { const at = Number(e.target.value); setDraft((d) => ({ ...d, at })); }} className="min-h-12 w-full rounded-xl bg-raised px-3">
            {draft.list.map((a, i) => <option key={i} value={i}>{i + 1}. {MUSCLE_KO[a.muscle]}{a.muscle === 'traps' ? ' 위' : ''}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select aria-label="부위" value={cur.muscle} onChange={(e) => edit({ muscle: e.target.value as MuscleId })} className="min-h-12 rounded-xl bg-raised px-3">{ALL_MUSCLES.map((m) => <option key={m} value={m}>{MUSCLE_KO[m]}{m === 'traps' ? ' 위' : ''}</option>)}</select>
            <Segmented label="방향" value={cur.side} onChange={(side) => edit({ side })} options={SIDES} />
          </div>
          <div>
            {slider('좌우', cur.p[0], 0, 0.3, (v) => edit({ p: [v, cur.p[1], cur.p[2]] }))}
            {slider('높이', cur.p[1], 0, 1, (v) => edit({ p: [cur.p[0], v, cur.p[2]] }))}
            {slider('앞뒤', cur.p[2], -0.2, 0.2, (v) => edit({ p: [cur.p[0], cur.p[1], v] }))}
            {slider('반경', cur.r, 0.01, 0.15, (r) => edit({ r }))}
          </div>
        </>
      )}
      <div className="flex gap-2">
        <Button className="flex-1" disabled={draft.list.length >= MAX_ANCHORS / 2} onClick={() => setDraft((d) => ({ list: [...d.list, cur ? { ...cur, p: [...cur.p] } : DEFAULT_ANCHORS[0]], at: d.list.length }))}><Plus size={18} />추가</Button>
        <Button className="flex-1" disabled={!cur} onClick={() => setDraft((d) => ({ list: d.list.filter((_, i) => i !== d.at), at: Math.max(0, d.at - 1) }))}><Trash2 size={18} />삭제</Button>
        <Button className="flex-1" onClick={() => setDraft(() => ({ list: DEFAULT_ANCHORS, at: 0 }))}>초기값</Button>
      </div>
      <Button className="w-full" onClick={() => void patchModel(model.id, { yawDeg: (model.yawDeg + 90) % 360 })}><RotateCw size={18} />모델 방향 90° 돌리기 (지금 {model.yawDeg}°)</Button>
      {json == null ? <Button variant="ghost" className="w-full" onClick={() => { setJson(stringifyAnchors(draft.list)); setError(undefined); }}>JSON 복사·붙여넣기</Button> : (
        <div>
          <textarea aria-label="앵커 JSON" value={json} onChange={(e) => setJson(e.target.value)} spellCheck={false} className="h-40 w-full rounded-xl bg-raised p-3 font-mono text-sm outline-none focus:ring-2 focus:ring-accent" />
          {error && <p className="mt-1 text-sm text-warn">{error}</p>}
          <div className="mt-2 flex gap-2">
            <Button className="flex-1" onClick={() => void navigator.clipboard?.writeText(json).then(() => toast('복사함'), () => toast('복사하지 못함. 글자를 길게 눌러 복사'))}>복사</Button>
            <Button className="flex-1" onClick={() => { try { const list = parseAnchors(json); setDraft(() => ({ list, at: 0 })); setError(undefined); toast('앵커를 불러옴'); } catch (e) { setError((e as Error).message); } }}>적용</Button>
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={onClose}>닫기</Button>
        <Button variant="primary" className="flex-1" onClick={() => void patchModel(model.id, { anchors: draft.list }).then(() => { toast('앵커를 저장함'); onClose(); })}>저장</Button>
      </div>
    </div>
  );
}

import { Crosshair, RotateCcw, Upload, X } from 'lucide-react';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton, Segmented } from '@/components/ui';
import { MUSCLE_KO, SIZED_MUSCLES } from '@/data/muscles';
import { patchSettings } from '@/db/storage';
import { fatThicknessMm, growthRate, muscleThicknessMm, phaseGoalTotal, type BodyDay } from '@/domain/body';
import { fatigueColor, type Rgb } from '@/domain/fatigue';
import { clamp } from '@/domain/nutrition';
import { stimulus, type MuscleSets } from '@/domain/training';
import { useCalc } from '@/state/derived';
import { DEFAULT_ID, importModel, useModels } from '@/state/model';
import { anchorArea } from '@/three/anchors';
import { getModel, ModelError, type LoadedModel } from '@/three/model';
import { MuscleViewer3D, type Look, type PickInfo, type View, type ViewerHandle } from '@/three/MuscleViewer3D';
import type { Anchor, MuscleId } from '@/types';
import { AnchorEditor } from './AnchorEditor';

const VIEWS: { v: View; label: string }[] = [{ v: 'front', label: '정면' }, { v: 'left', label: '좌측' }, { v: 'back', label: '후면' }, { v: 'right', label: '우측' }];
const ACCENT: Rgb = [1, 0.271, 0.227];
/** 구간 끝에서 가장 크게 변하는 부위가 15mm로 보이도록 배율을 고정한다. */
const SHOW_MM = 15;
const MAX_SCALE = 40;

class Guard extends Component<{ children: ReactNode; fallback: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() { return this.state.bad ? this.props.fallback : this.props.children; }
}

export default function BodyViewer({ mode, day, fatigue, sets7 }: { mode: 'body' | 'fatigue'; day?: BodyDay; fatigue: Partial<Record<MuscleId, number>>; sets7: MuscleSets }) {
  const d = useCalc();
  const models = useModels();
  const active = models?.active;
  const [model, setModel] = useState<LoadedModel | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [tryNo, setTryNo] = useState(0);
  const [lost, setLost] = useState(false);
  const [real, setReal] = useState(false);
  const [ghost, setGhost] = useState(false);
  const [pick, setPick] = useState<PickInfo | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ list: Anchor[]; at: number }>({ list: [], at: 0 });
  const handle = useRef<ViewerHandle>(null);

  const id = active?.id; const yaw = active?.yawDeg ?? 0;
  useEffect(() => {
    if (!active) return;
    let on = true;
    setError(null);
    getModel(`${active.id}:${tryNo}`, active.blob.size ? active.blob : null, active.yawDeg)
      .then((m) => { if (on) setModel({ ...m }); })
      .catch((e: unknown) => { if (on) { setModel(null); setError(e instanceof ModelError ? { code: e.code, message: e.message } : { code: 'parse', message: String(e) }); } });
    return () => { on = false; };
    // 앵커나 이름만 바뀐 경우에는 모델을 다시 읽지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, yaw, tryNo]);

  const shade = active?.mode === 'auto' ? (model?.auto ?? 'mesh') : (active?.mode ?? 'mesh');
  const goal = useMemo(() => phaseGoalTotal(d, d.phases[0].startDate, d.today), [d]);
  const { heightCm, weightKg } = d.profile;
  const fatMm = (g: number) => fatThicknessMm(g / 1000, heightCm, weightKg);
  const areas = active && shade === 'anchor' ? active.anchors : undefined;
  const musMm = (m: MuscleId, g: number) => muscleThicknessMm(g, anchorArea(m, heightCm, areas));
  const { scale, top } = useMemo(() => {
    const t = goal?.total;
    if (!t) return { scale: 1, top: 0.01 };
    const most = Math.max(...SIZED_MUSCLES.map((m) => Math.abs(fatMm(t.fatG) + musMm(m, t.byPart[m] ?? 0))), Math.abs(fatMm(t.fatG)));
    return { scale: clamp(1, MAX_SCALE, most > 0 ? SHOW_MM / most : 1), top: Math.max(1e-4, ...SIZED_MUSCLES.map((m) => growthRate(m, t.byPart[m] ?? 0))) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal, heightCm, weightKg, areas]);

  const look = useMemo<Look>(() => {
    if (mode === 'fatigue') return { fat: 0, muscle: {}, glow: 0.16, tint: Object.fromEntries(SIZED_MUSCLES.map((m) => [m, fatigueColor(fatigue[m] ?? 0)])) };
    const k = (real ? 1 : scale) / (heightCm * 10);
    const t = day?.total;
    return {
      glow: 0.06, fat: fatMm(t?.fatG ?? 0) * k,
      muscle: Object.fromEntries(SIZED_MUSCLES.map((m) => [m, musMm(m, t?.byPart[m] ?? 0) * k])),
      tint: Object.fromEntries(SIZED_MUSCLES.map((m) => { const a = clamp(0, 1, growthRate(m, t?.byPart[m] ?? 0) / top); return [m, ACCENT.map((c) => 1 + (c - 1) * a) as Rgb]; })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, day, fatigue, real, scale, top, heightCm, weightKg, areas]);

  const anchors = editing ? draft.list : (active?.anchors ?? []);
  const onPick = (p: PickInfo | null) => {
    setPick(p);
    if (editing && p) setDraft((x) => ({ ...x, list: x.list.map((a, i) => (i === x.at ? { ...a, p: [Math.abs(p.point[0]), p.point[1], p.point[2]] } : a)) }));
  };
  const retry = () => { setLost(false); setTryNo((n) => n + 1); };
  const m = pick?.muscle === 'traps' ? 'upper_back' : pick?.muscle;
  const n = Math.round(scale * 10) / 10;

  return (
    <div className="mt-4">
      <div className="relative h-[52dvh] min-h-[340px] w-full overflow-hidden bg-black" aria-label="3D 인체. 옆으로 밀면 돌아가고 부위를 누르면 값이 나옴">
        {error ? <Problem error={error} onRetry={retry} />
          : lost ? <Center><p>3D 화면이 멈춤</p><Button onClick={retry}><RotateCcw size={18} />다시 열기</Button></Center>
            : !model || !active ? <Center><p className="text-sub">3D 모델을 불러오는 중</p></Center>
              : (
                <Guard key={tryNo} fallback={<Center><p>이 기기에서는 3D를 표시할 수 없음</p><p className="text-sm text-sub">수치와 부위별 표는 그대로 볼 수 있음</p></Center>}>
                  <MuscleViewer3D key={`${tryNo}-${active.id}`} ref={handle} model={model} mode={shade} anchors={anchors} look={look} ghost={ghost && mode === 'body'} onPick={onPick} onLost={() => setLost(true)} marker={editing ? draft.list[draft.at] : null} />
                </Guard>
              )}
        {model && !error && !lost && (
          <>
            {mode === 'body' && !real && <p className="num pointer-events-none absolute top-3 left-5 text-sm text-sub">{n}배 강조한 모습</p>}
            <IconButton label="히트맵 앵커 편집" aria-pressed={editing} className={`!absolute top-0 right-2 ${editing ? 'text-accent' : 'text-sub'}`} onClick={() => { if (!editing) setDraft({ list: active!.anchors, at: 0 }); setEditing(!editing); setPick(null); }}><Crosshair size={20} /></IconButton>
            {m && !editing && (
              <div className="num absolute inset-x-5 bottom-16 flex items-start gap-3 rounded-2xl bg-panel p-4" role="status">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{MUSCLE_KO[m]}</p>
                  {mode === 'fatigue' ? <p className="text-[15px] text-sub">예상 피로도 {Math.round(fatigue[m] ?? 0)}%</p>
                    : !SIZED_MUSCLES.includes(m) ? <p className="text-[15px] text-sub">연결된 종목이 없어 계산하지 않음</p>
                      : <>
                        <p className="text-[15px]">예상 +{(day?.total.byPart[m] ?? 0).toFixed(1)}g, +{(growthRate(m, day?.total.byPart[m] ?? 0) * 100).toFixed(1)}%</p>
                        <p className="text-sm text-sub">최근 7일 자극 {stimulus(sets7[m])}세트{day?.kind === 'projected' ? '. 계획 100% 완수 시 예상' : ''}</p>
                      </>}
                </div>
                <IconButton label="닫기" className="!-m-2" onClick={() => setPick(null)}><X size={18} /></IconButton>
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-3 bottom-2 flex justify-between">
              {[VIEWS.slice(0, 2), VIEWS.slice(2)].map((pair, i) => (
                <div key={i} className="pointer-events-auto flex gap-1">{pair.map((x) => <button key={x.v} type="button" onClick={() => handle.current?.view(x.v)} className="min-h-11 rounded-lg px-3 text-[15px] font-semibold text-sub active:bg-raised">{x.label}</button>)}</div>
              ))}
            </div>
          </>
        )}
      </div>
      {model && mode === 'body' && !editing && (
        <div className="mt-2 flex items-center gap-2 px-5">
          <Segmented className="flex-1" label="크기" value={real ? 'real' : 'big'} onChange={(v) => setReal(v === 'real')} options={[{ value: 'real', label: '실제 크기' }, { value: 'big', label: '강조' }]} />
          <button type="button" aria-pressed={ghost} onClick={() => setGhost(!ghost)} className={`min-h-12 rounded-xl px-3 text-[15px] font-semibold ${ghost ? 'bg-line text-ink' : 'bg-panel text-sub'}`}>시작 모습 겹쳐 보기</button>
        </div>
      )}
      {editing && active && <AnchorEditor draft={draft} setDraft={setDraft} point={pick?.point} model={active} auto={model?.auto} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Center({ children }: { children: ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center text-[15px]">{children}</div>;
}
function Problem({ error, onRetry }: { error: { code: string; message: string }; onRetry: () => void }) {
  const models = useModels();
  const isDefault = !models || models.active.id === DEFAULT_ID;
  return (
    <Center>
      <p>{error.message}</p>
      {error.code !== 'offline' && <UploadModel />}
      <Button variant="ghost" onClick={onRetry}><RotateCcw size={18} />다시 시도</Button>
      {!isDefault && <Button variant="ghost" onClick={() => void patchSettings({ activeModelId: DEFAULT_ID })}>기본 모델로</Button>}
    </Center>
  );
}

/** 파일을 끌어 놓거나 골라서 올린다. */
export function UploadModel() {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [msg, setMsg] = useState<string>();
  const add = (f?: File) => { if (f) importModel(f).then(() => setMsg(undefined)).catch((e: Error) => setMsg(e.message)); };
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files[0]); }}
      className={`w-full rounded-2xl border border-dashed p-5 text-center ${over ? 'border-accent' : 'border-sub'}`}>
      <input ref={input} type="file" accept=".glb,model/gltf-binary" className="hidden" onChange={(e) => { add(e.target.files?.[0]); e.target.value = ''; }} />
      <Button className="w-full" onClick={() => input.current?.click()}><Upload size={18} />.glb 파일 고르기</Button>
      <p className="mt-2 text-sm text-sub">컴퓨터에서는 여기로 끌어 놓아도 됨. 파일은 이 기기에만 저장됨</p>
      {msg && <p className="mt-2 text-sm text-warn">{msg}</p>}
    </div>
  );
}

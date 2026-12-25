import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useNow } from './app-context';
import { Bar, Button } from './kit';

/** 시작 시각만 저장하고 남은 시간은 항상 지금 시각에서 뺀다. 화면이 꺼져 있던 시간도 그대로 반영된다. */
export interface RestTimer { startedAt: number; durationSec: number }
const KEY = 'jeolje.rest';
const listeners = new Set<() => void>();
let raw = localStorage.getItem(KEY);
const write = (v: RestTimer | null) => {
  raw = v ? JSON.stringify(v) : null;
  if (raw) localStorage.setItem(KEY, raw);
  else localStorage.removeItem(KEY);
  listeners.forEach((f) => f());
};

export const remaining = (t: RestTimer, now: number) => t.durationSec - Math.floor((now - t.startedAt) / 1000);

let audio: AudioContext | null = null;
export function startRest(durationSec: number) {
  // iOS는 손가락으로 누른 순간에만 소리를 준비할 수 있다.
  audio ??= new AudioContext();
  void audio.resume();
  write({ startedAt: Date.now(), durationSec });
}
export const stopRest = () => write(null);

function beep() {
  if (!audio || audio.state !== 'running') return;
  for (const at of [0, 0.25, 0.5]) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = 880;
    g.gain.value = 0.2;
    o.connect(g).connect(audio.destination);
    o.start(audio.currentTime + at);
    o.stop(audio.currentTime + at + 0.15);
  }
}

export function useRest(): RestTimer | null {
  const value = useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => raw);
  return value ? (JSON.parse(value) as RestTimer) : null;
}

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export function RestBar() {
  const t = useRest();
  return t ? <Running key={t.startedAt} t={t} /> : null;
}

function Running({ t }: { t: RestTimer }) {
  const now = useNow(250).getTime();
  const left = remaining(t, now);
  const rang = useRef(left <= 0);
  useEffect(() => {
    if (left <= 0 && !rang.current) {
      rang.current = true;
      beep();
      navigator.vibrate?.([200, 100, 200]);
    }
    if (left < -300) stopRest();
  }, [left]);
  return (
    <div role="timer" aria-label="휴식 타이머" className="border-t border-line bg-surface px-5 py-2">
      <div className="flex items-center gap-3">
        <span className="min-w-20 text-3xl font-extrabold" data-testid="rest-left">{left > 0 ? mmss(left) : '0:00'}</span>
        <span className="flex-1 text-sub">{left > 0 ? '쉬는 중' : '다음 세트를 시작하세요'}</span>
        <Button onClick={() => write({ ...t, durationSec: t.durationSec + 30 })}>+30초</Button>
        <Button onClick={stopRest}>끝</Button>
      </div>
      <div className="mt-2"><Bar label="휴식" pct={(1 - Math.max(0, left) / t.durationSec) * 100} /></div>
    </div>
  );
}

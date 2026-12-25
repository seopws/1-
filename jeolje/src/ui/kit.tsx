import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'plain' | 'quiet' | 'danger';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent font-semibold',
  plain: 'bg-track text-ink font-semibold',
  quiet: 'text-accent font-semibold',
  danger: 'bg-danger-wash text-danger font-semibold',
};

export function Button({ variant = 'plain', big, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; big?: boolean }) {
  return <button type="button" {...p} className={cx('rounded-xl px-4 active:opacity-70', big ? 'min-h-16 text-xl' : 'min-h-12', VARIANT[variant], className)} />;
}

export function Section({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('bg-surface px-5 py-5 sm:rounded-2xl', className)}>
      {(title || action) && (
        <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageTitle({ children, right, sub }: { children: ReactNode; right?: ReactNode; sub?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-5 pb-1 pt-4">
      <div>
        {sub && <p className="text-sub">{sub}</p>}
        <h1 className="text-2xl font-extrabold">{children}</h1>
      </div>
      {right}
    </header>
  );
}

export function BackHeader({ title, to }: { title: string; to: string }) {
  return (
    <header className="flex items-center gap-1 px-2 pt-2">
      <a href={to} aria-label="뒤로" className="grid size-12 place-items-center"><Icon name="back" /></a>
      <h1 className="text-xl font-extrabold">{title}</h1>
    </header>
  );
}

const ICONS = {
  today: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  workout: 'M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12',
  meals: 'M7 3v7a2 2 0 0 1-4 0V3M5 12v9M17 3c-2 1-3 4-3 7v3h3v8',
  skin: 'M12 3a8 8 0 0 1 8 8c0 6-4 10-8 10s-8-4-8-10a8 8 0 0 1 8-8M9 11v1M15 11v1M9.5 16c1.5 1 3.5 1 5 0',
  records: 'M4 20V4M4 20h16M8 16l4-5 3 3 5-7',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  minus: 'M5 12h14',
  plus: 'M12 5v14M5 12h14',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  share: 'M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1',
} as const;
export type IconName = keyof typeof ICONS;
export function Icon({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cx('shrink-0', className)}>
      <path d={ICONS[name]} />
    </svg>
  );
}

export function Check({ on }: { on: boolean }) {
  return (
    <span className={cx('grid size-7 shrink-0 place-items-center rounded-lg border-2', on ? 'border-accent bg-accent text-on-accent' : 'border-sub/50')}>
      {on && <Icon name="check" size={20} />}
    </span>
  );
}

/** 누르면 켜고 끄는 한 줄 */
export function CheckRow({ on, label, note, onChange, disabled, right }: { on: boolean; label: ReactNode; note?: ReactNode; onChange?: (v: boolean) => void; disabled?: boolean; right?: ReactNode }) {
  return (
    <div className="flex items-center">
      <button type="button" role="checkbox" aria-checked={on} disabled={disabled} onClick={() => onChange?.(!on)} className="flex min-h-14 flex-1 items-center gap-3 text-left disabled:opacity-100">
        <Check on={on} />
        <span className="min-w-0">
          <span className={cx('block', on && 'text-sub')}>{label}</span>
          {note && <span className="block text-sm text-sub">{note}</span>}
        </span>
      </button>
      {right}
    </div>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-xl bg-track p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}
          className={cx('min-h-12 flex-1 rounded-lg px-1', o.value === value ? 'bg-surface font-semibold text-ink' : 'text-sub')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => onChange(!on)}
      className={cx('min-h-12 rounded-xl border-2 px-4', on ? 'border-accent bg-accent-wash font-semibold text-ink' : 'border-line text-sub')}>
      {children}
    </button>
  );
}

/** − 값 + . 값은 눌러서 직접 입력할 수 있다. */
export function Stepper({ value, onChange, step, min = 0, max = 999, unit, label, big, decimals }: {
  value: number; onChange: (v: number) => void; step: number; min?: number; max?: number; unit?: string; label: string; big?: boolean; decimals?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 100) / 100));
  const commit = () => {
    const n = draft === null ? NaN : parseFloat(draft.replace(',', '.'));
    if (Number.isFinite(n)) onChange(clamp(n));
    setDraft(null);
  };
  const btn = cx('grid shrink-0 place-items-center rounded-xl bg-track font-semibold active:opacity-60', big ? 'h-16 w-20 text-lg' : 'size-12');
  return (
    <div className="flex items-center justify-between gap-2" role="group" aria-label={label}>
      <button type="button" className={btn} aria-label={`${label} ${step} 줄이기`} onClick={() => onChange(clamp(value - step))}>{big ? `−${step}` : <Icon name="minus" />}</button>
      <label className={cx('flex min-w-0 flex-1 items-baseline justify-center gap-1 font-extrabold', big ? 'text-5xl' : 'text-2xl')}>
        <input aria-label={label} inputMode="decimal" size={1} value={draft ?? (decimals === undefined ? String(value) : value.toFixed(decimals))}
          onFocus={(e) => { setDraft(String(value)); requestAnimationFrame(() => e.target.select()); }}
          onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          style={{ fontSize: 'inherit', width: `${Math.max(2, (draft ?? (decimals === undefined ? String(value) : value.toFixed(decimals))).length)}ch` }}
          className="min-w-0 bg-transparent text-right outline-none" />
        {unit && <span className={cx('font-semibold text-sub', big ? 'text-xl' : 'text-base')}>{unit}</span>}
      </label>
      <button type="button" className={btn} aria-label={`${label} ${step} 늘리기`} onClick={() => onChange(clamp(value + step))}>{big ? `+${step}` : <Icon name="plus" />}</button>
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    // 다른 창으로 넘어가며 닫힐 때도 close가 오므로, 사용자가 닫은 경우에만 알린다.
    <dialog ref={ref} aria-labelledby={id} onClose={() => open && onClose()} onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-surface p-0 sm:m-auto sm:max-w-md sm:rounded-2xl">
      {open && (
        <div className="px-5 pt-3" style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
          <div className="mb-2 flex items-center justify-between">
            <h2 id={id} className="text-lg font-extrabold">{title}</h2>
            <button type="button" aria-label="닫기" onClick={onClose} className="-mr-3 grid size-12 place-items-center"><Icon name="close" /></button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Bar({ pct, ghost, label }: { pct: number; ghost?: number; label: string }) {
  const w = (n: number) => `${Math.max(0, Math.min(100, n))}%`;
  return (
    <div role="meter" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className="relative h-3 overflow-hidden rounded-full bg-track">
      {ghost !== undefined && <div className="absolute inset-y-0 left-0 rounded-full bg-accent/30" style={{ width: w(ghost) }} />}
      <div className="gauge-fill absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: w(pct) }} />
    </div>
  );
}

/** 알림 한 줄. 빨간색은 통증과 진료 안내에만 쓴다. */
export function Notice({ children, action, medical }: { children: ReactNode; action?: ReactNode; medical?: boolean }) {
  return (
    <div role={medical ? 'alert' : undefined} className={cx('flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 sm:rounded-2xl', medical ? 'bg-danger-wash text-danger' : 'bg-accent-wash')}>
      <div className="min-w-0 flex-1 basis-52">{children}</div>
      {action}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block py-2">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-sub">{hint}</span>}
    </label>
  );
}
export const inputClass = 'min-h-12 w-full rounded-xl border-2 border-line bg-page px-3 outline-none focus:border-accent';

// ───────────────────────── 토스트

type ToastMsg = { id: number; text: string; undo?: () => void };
let push: ((t: Omit<ToastMsg, 'id'>) => void) | null = null;
export const toast = (text: string, undo?: () => void) => push?.({ text, undo });

export function Toaster() {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  useEffect(() => {
    let n = 0;
    push = (t) => setMsg({ ...t, id: ++n });
    return () => { push = null; };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.undo ? 5000 : 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-4" style={{ paddingTop: 'calc(12px + env(safe-area-inset-top))' }}>
      {msg && (
        <div className="pointer-events-auto flex min-h-12 items-center gap-3 rounded-xl bg-ink px-4 text-page">
          <span>{msg.text}</span>
          {msg.undo && <button type="button" className="min-h-12 px-2 font-semibold underline" onClick={() => { msg.undo!(); setMsg(null); }}>되돌리기</button>}
        </div>
      )}
    </div>
  );
}

export const fmt = (n: number, digits = 0) => n.toLocaleString('ko-KR', { minimumFractionDigits: 0, maximumFractionDigits: digits });

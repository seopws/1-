import { ChevronLeft, ChevronRight, Minus, Plus, TriangleAlert, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { clearToast } from './toast';

type Variant = 'primary' | 'secondary' | 'ghost' | 'warn';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-black font-bold active:opacity-80',
  secondary: 'bg-raised text-ink font-semibold active:bg-line',
  ghost: 'text-ink font-semibold active:bg-raised',
  warn: 'bg-warn text-black font-bold active:opacity-80',
};

export function Button({ variant = 'secondary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button type="button" {...p}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base transition-opacity disabled:opacity-40 ${VARIANT[variant]} ${className}`} />
  );
}

export function IconButton({ label, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} {...p} className={`grid size-12 shrink-0 place-items-center rounded-xl active:bg-raised disabled:opacity-30 ${className}`} />;
}

export function Section({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`px-5 py-6 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
          {title && <h2 className="text-lg font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function ScreenTitle({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-5 pt-5 pb-2">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight font-bold">{title}</h1>
        {sub && <p className="mt-0.5 text-[15px] text-sub">{sub}</p>}
      </div>
      {right}
    </header>
  );
}

export function SubHeader({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b border-line bg-bg px-1">
      <IconButton label="뒤로" onClick={onBack}><ChevronLeft size={26} /></IconButton>
      <h1 className="flex-1 truncate text-lg font-bold">{title}</h1>
      {right}
    </header>
  );
}

/** 구분선으로 나눈 목록 행. 전체가 버튼이다. */
export function Row({ icon, title, sub, right, onClick, chevron = !!onClick, className = '' }: {
  icon?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode; onClick?: () => void; chevron?: boolean; className?: string;
}) {
  const body = (
    <>
      {icon && <span className="grid size-6 shrink-0 place-items-center">{icon}</span>}
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-base">{title}</span>
        {sub && <span className="mt-0.5 block text-sm text-sub">{sub}</span>}
      </span>
      {right && <span className="num shrink-0 text-right text-base text-sub">{right}</span>}
      {chevron && <ChevronRight size={18} className="shrink-0 text-sub" aria-hidden />}
    </>
  );
  const cls = `flex min-h-14 w-full items-center gap-3 border-b border-line py-3 last:border-b-0 ${className}`;
  return onClick ? <button type="button" onClick={onClick} className={`${cls} active:opacity-60`}>{body}</button> : <div className={cls}>{body}</div>;
}

export function Sheet({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    clearToast();
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
      prev?.focus?.({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button type="button" aria-label="닫기" tabIndex={-1} className="fade-in absolute inset-0 bg-black/70" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}
        className="sheet-in relative flex max-h-[88dvh] w-full max-w-[430px] flex-col rounded-t-3xl border-t border-line bg-panel outline-none">
        <div className="flex items-center justify-between py-2 pr-2 pl-5">
          <h2 id={id} className="text-lg font-bold">{title}</h2>
          <IconButton label="닫기" onClick={onClose}><X size={22} /></IconButton>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 ${footer ? 'pb-4' : 'pb-safe'}`}>{children}</div>
        {footer && <div className="pb-safe flex gap-2 border-t border-line px-5 pt-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label, className = '' }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`flex rounded-xl bg-panel p-1 ${className}`}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={`min-h-10 flex-1 rounded-lg px-2 text-[15px] font-semibold whitespace-nowrap ${o.value === value ? 'bg-line text-ink' : 'text-sub'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className="flex min-h-14 w-full items-center gap-3 border-b border-line py-3 text-left last:border-b-0">
      <span className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {sub && <span className="mt-0.5 block text-sm text-sub">{sub}</span>}
      </span>
      <span className={`relative h-8 w-13 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-line'}`}>
        <span className={`absolute top-1 left-1 size-6 rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

/** 소수점 입력을 허용하는 숫자 칸. 비우면 undefined. */
export function NumberInput({ value, onChange, label, unit, placeholder, className = '', hideLabel, big }: {
  value: number | undefined; onChange: (v: number | undefined) => void; label: string; unit?: string; placeholder?: string; className?: string; hideLabel?: boolean; big?: boolean;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const id = useId();
  useEffect(() => {
    if (value !== parse(text)) setText(value == null ? '' : String(value));
    // 입력 중인 "62." 같은 중간 상태는 보존한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1.5 block text-sm text-sub'}>{label}</label>
      <div className="flex min-h-12 items-center rounded-xl bg-raised px-3 focus-within:ring-2 focus-within:ring-accent">
        <input id={id} inputMode="decimal" autoComplete="off" value={text} placeholder={placeholder}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const t = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
            setText(t);
            onChange(parse(t));
          }}
          className={`num w-full min-w-0 bg-transparent outline-none ${big ? 'text-center text-[40px] leading-tight font-bold' : 'text-base'}`} />
        {unit && <span className="ml-1 shrink-0 text-sm text-sub">{unit}</span>}
      </div>
    </div>
  );
}
const parse = (t: string) => { const n = parseFloat(t); return Number.isFinite(n) ? n : undefined; };

export function Stepper({ value, onChange, step, unit, label, min = 0, max = Infinity, stepLabel }: {
  value: number | undefined; onChange: (v: number) => void; step: number; unit?: string; label: string; min?: number; max?: number; stepLabel?: string;
}) {
  const bump = (d: number) => onChange(Math.min(max, Math.max(min, Math.round(((value ?? 0) + d) * 100) / 100)));
  return (
    <div className="flex items-center gap-2">
      <Button aria-label={`${label} ${stepLabel ?? step}${unit ?? ''} 줄이기`} className="num h-16 w-20" onClick={() => bump(-step)}><Minus size={16} />{stepLabel ?? step}</Button>
      <NumberInput big hideLabel label={label} unit={unit} value={value} onChange={(v) => v != null && onChange(v)} className="flex-1" />
      <Button aria-label={`${label} ${stepLabel ?? step}${unit ?? ''} 늘리기`} className="num h-16 w-20" onClick={() => bump(step)}><Plus size={16} />{stepLabel ?? step}</Button>
    </div>
  );
}

export function TextInput({ value, onChange, label, placeholder, type = 'text', hideLabel, className = '' }: {
  value: string; onChange: (v: string) => void; label: string; placeholder?: string; type?: string; hideLabel?: boolean; className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1.5 block text-sm text-sub'}>{label}</label>
      <input id={id} type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off"
        className="min-h-12 w-full min-w-0 appearance-none rounded-xl bg-raised px-3 outline-none focus:ring-2 focus:ring-accent" />
    </div>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  const v = Math.min(100, Math.max(0, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} className="h-1.5 w-full overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${v}%` }} />
    </div>
  );
}

export function Notice({ children, tone = 'plain', action }: { children: ReactNode; tone?: 'plain' | 'warn'; action?: ReactNode }) {
  return (
    <div className={`flex items-start gap-3 rounded-2xl p-4 text-[15px] ${tone === 'warn' ? 'border border-warn' : 'bg-panel'}`}>
      {tone === 'warn' && <TriangleAlert size={20} className="mt-0.5 shrink-0 text-warn" aria-hidden />}
      <div className="min-w-0 flex-1">
        <div className={tone === 'warn' ? 'text-warn' : ''}>{children}</div>
        {action && <div className="mt-3 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-panel px-4 py-6 text-center text-[15px] text-sub">{children}</p>;
}

export function Chip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button type="button" aria-pressed={!!active} onClick={onClick}
      className={`min-h-11 rounded-full border px-4 text-[15px] ${active ? 'border-accent bg-accent font-bold text-black' : 'border-line text-ink'}`}>{children}</button>
  );
}

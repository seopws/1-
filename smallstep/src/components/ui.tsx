import { Check, Copy } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

/* ── 버튼 ─────────────────────────────────────── */

const BUTTON_STYLES = {
  primary: 'bg-sage text-white active:bg-sage/85 disabled:bg-line disabled:text-slate',
  secondary: 'border border-line bg-card text-ink active:bg-paper disabled:text-slate/60',
  quiet: 'text-slate active:text-ink disabled:text-slate/60',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BUTTON_STYLES;
}

export function Button({ variant = 'primary', className, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition-colors',
        BUTTON_STYLES[variant],
        className,
      )}
      {...props}
    />
  );
}

/* ── 틀 ───────────────────────────────────────── */

export function PageHeader({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-3 pt-6 pb-5">
      <div>
        <h1 className="text-[26px] leading-[1.35] font-bold tracking-[-0.02em]">{title}</h1>
        {description && <p className="mt-1.5 text-[15px] leading-relaxed text-slate">{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-2xl border border-line bg-card p-5', className)}>{children}</div>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mt-9 mb-3 text-[17px] font-bold tracking-[-0.01em]">{children}</h2>;
}

/* ── 입력 ─────────────────────────────────────── */

export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2.5 text-[15px] font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option}
            className="flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-card px-4 text-[15px] transition-colors has-checked:border-sage has-checked:bg-sage-soft has-checked:font-semibold has-checked:text-sage has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-sage"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === option}
              onChange={() => onChange(option)}
            />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function TextArea({
  label,
  hint,
  value,
  onChange,
  maxLength,
  rows = 5,
  placeholder,
}: {
  label: string;
  hint?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  rows?: number;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[15px] font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        rows={rows}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="block w-full resize-none rounded-xl border border-line bg-paper p-4 text-base leading-relaxed placeholder:text-slate/75 focus:border-sage focus:outline-none"
      />
      <div className="mt-2 flex items-start justify-between gap-4 text-[13px] leading-relaxed text-slate">
        <p>{hint}</p>
        <span className="shrink-0 tabular-nums">
          {value.length}/{maxLength}
        </span>
      </div>
    </div>
  );
}

/* ── 상태 ─────────────────────────────────────── */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-lg bg-line', className)} />;
}

/** AI 응답을 기다리는 동안 결과와 비슷한 모양의 빈 카드를 보여 준다. */
export function LoadingCards({ count, label }: { count: number; label: string }) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), 7000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div role="status" className="space-y-3">
      <p className="text-[14px] leading-relaxed text-slate">
        {isSlow ? '조금 더 걸리고 있어요. 오랜만의 접속이면 1분 정도 걸릴 수 있어요.' : label}
      </p>
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="space-y-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </Card>
      ))}
    </div>
  );
}

export function ErrorCard({
  error,
  onRetry,
  children,
}: {
  error: { message: string; retryable: boolean };
  onRetry?: () => void;
  children?: ReactNode;
}) {
  return (
    <div role="alert" className="rounded-2xl border border-slate/40 bg-card p-5">
      <p className="text-[15px] leading-relaxed">{error.message}</p>
      {children}
      {error.retryable && onRetry && (
        <Button variant="secondary" className="mt-4 w-full" onClick={onRetry}>
          다시 시도
        </Button>
      )}
    </div>
  );
}

export function FallbackNotice({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate/40 bg-paper py-2 pr-2 pl-4">
      <p className="text-[14px] leading-relaxed">{children}</p>
      <Button variant="quiet" className="min-h-11 shrink-0 px-3 text-[14px]" onClick={onRetry}>
        다시 시도
      </Button>
    </div>
  );
}

/* ── 작은 동작 ────────────────────────────────── */

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CopyButton({ text, label = '복사' }: { text: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onClick = async () => {
    setState((await copyText(text)) ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[14px] font-semibold text-sage active:bg-sage-soft"
    >
      {state === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      <span aria-live="polite">
        {state === 'copied' ? '복사했어요' : state === 'failed' ? '길게 눌러 복사해 주세요' : label}
      </span>
    </button>
  );
}

/** 한 번 누르면 확인을 묻고, 두 번째에 실행한다. */
export function ConfirmButton({
  label,
  question,
  confirmLabel,
  onConfirm,
}: {
  label: string;
  question: string;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);

  const confirm = async () => {
    setPending(true);
    try {
      await onConfirm();
    } finally {
      setPending(false);
      setAsking(false);
    }
  };

  if (!asking) {
    return (
      <Button variant="quiet" className="min-h-11 px-3 text-[14px] font-medium" onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <span className="px-1 text-[14px]">{question}</span>
      <Button
        variant="quiet"
        autoFocus
        className="min-h-11 px-3 text-[14px]"
        disabled={pending}
        onClick={() => setAsking(false)}
      >
        취소
      </Button>
      <Button variant="secondary" className="min-h-11 px-3 text-[14px]" disabled={pending} onClick={confirm}>
        {confirmLabel}
      </Button>
    </div>
  );
}

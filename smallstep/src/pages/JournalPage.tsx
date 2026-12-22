import { useState } from 'react';
import { LIMITS, MOODS, type Mood } from '../../shared/constants';
import type { JournalContent, JournalEntry } from '../../shared/types';
import {
  Button,
  Card,
  ChipGroup,
  ConfirmButton,
  ErrorCard,
  LoadingCards,
  PageHeader,
  SectionTitle,
} from '../components/ui';
import { useAction, useResource } from '../hooks/useRequest';
import { api } from '../lib/api';
import { formatMoment } from '../lib/format';

const LINES: { key: keyof JournalContent; label: string; placeholder: string }[] = [
  { key: 'felt', label: '오늘 대화하며 느낀 것', placeholder: '말이 끊겼는데 생각보다 괜찮았다' },
  { key: 'masked', label: '억지로 괜찮은 척했던 순간', placeholder: '피곤했는데 계속 웃고 있었다' },
  { key: 'honest', label: '솔직해서 좋았던 장면', placeholder: '낯을 가린다고 먼저 말했다' },
];

const EMPTY: JournalContent = { felt: '', masked: '', honest: '' };

export function JournalPage() {
  const [mood, setMood] = useState<Mood | null>(null);
  const [content, setContent] = useState(EMPTY);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const journal = useResource('journals', () => api.journals());

  const save = useAction(async (selected: Mood) => {
    const entry = await api.addJournal(selected, content);
    journal.setData((page) => ({ ...page, entries: [entry, ...page.entries] }));
    setMood(null);
    setContent(EMPTY);
    setSavedAt(entry.createdAt);
  });
  const more = useAction(async (before: string) => {
    const next = await api.journals(before);
    journal.setData((page) => ({
      entries: [...page.entries, ...next.entries],
      nextBefore: next.nextBefore,
    }));
  });
  const remove = useAction(async (id: string) => {
    await api.deleteJournal(id);
    journal.setData((page) => ({ ...page, entries: page.entries.filter((entry) => entry.id !== id) }));
  });

  const hasLine = LINES.some(({ key }) => content[key].trim());

  return (
    <div className="px-5 pb-10">
      <PageHeader title="마음 노트" description="해결하지 않아도 돼요. 있었던 그대로만 적어 두세요." />

      <Card>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (mood) void save.run(mood);
          }}
        >
          <ChipGroup
            label="지금 감정에 가까운 것"
            options={MOODS}
            value={mood}
            onChange={(next) => {
              setMood(next);
              setSavedAt(null);
            }}
          />
          <div className="mt-6 space-y-5">
            {LINES.map(({ key, label, placeholder }) => (
              <label key={key} className="block">
                <span className="text-[15px] font-semibold">{label}</span>
                <input
                  value={content[key]}
                  maxLength={LIMITS.journalLine}
                  placeholder={placeholder}
                  autoComplete="off"
                  onChange={(event) => {
                    setContent((current) => ({ ...current, [key]: event.target.value }));
                    setSavedAt(null);
                  }}
                  className="mt-1 block h-12 w-full border-b border-line bg-transparent text-base placeholder:text-slate/75 focus:border-sage focus:outline-none"
                />
              </label>
            ))}
          </div>
          <Button type="submit" className="mt-6 w-full" disabled={!mood || !hasLine || save.pending}>
            노트에 남기기
          </Button>
          <p role="status" className="mt-3 text-center text-[14px] leading-relaxed text-slate">
            {savedAt
              ? '남겨 두었어요. 이제 덮어도 돼요.'
              : '감정 하나와 한 줄이면 충분해요. AI에는 보내지 않아요.'}
          </p>
        </form>
        {save.error && (
          <p role="alert" className="mt-2 text-[14px] leading-relaxed">
            {save.error.message} 적은 내용은 그대로 있어요.
          </p>
        )}
      </Card>

      <SectionTitle>지난 노트</SectionTitle>
      {remove.error && (
        <p role="alert" className="mb-2 text-[14px]">
          {remove.error.message}
        </p>
      )}
      {!journal.data ? (
        journal.error ? (
          <ErrorCard error={journal.error} onRetry={journal.reload} />
        ) : (
          <LoadingCards count={2} label="지난 노트를 가져오고 있어요." />
        )
      ) : journal.data.entries.length === 0 ? (
        <p className="text-[15px] leading-relaxed text-slate">
          아직 비어 있어요. 적고 싶은 장면이 생긴 날에만 적어도 돼요.
        </p>
      ) : (
        <>
          <ul className="space-y-3">
            {journal.data.entries.map((entry) => (
              <li key={entry.id}>
                <Entry entry={entry} onDelete={() => remove.run(entry.id)} />
              </li>
            ))}
          </ul>
          {journal.data.nextBefore && (
            <Button
              variant="secondary"
              className="mt-3 w-full"
              disabled={more.pending}
              onClick={() => more.run(journal.data!.nextBefore!)}
            >
              {more.error ? '불러오지 못했어요. 다시 시도' : '더 보기'}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function Entry({ entry, onDelete }: { entry: JournalEntry; onDelete: () => Promise<unknown> }) {
  return (
    <Card className="pb-2">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-sage-soft px-3 py-1 text-[14px] font-semibold text-sage">{entry.mood}</span>
        <time dateTime={entry.createdAt} className="text-[13px] text-slate">
          {formatMoment(entry.createdAt)}
        </time>
      </div>
      <dl className="mt-3 space-y-3">
        {LINES.filter(({ key }) => entry.content[key]).map(({ key, label }) => (
          <div key={key}>
            <dt className="text-[13px] text-slate">{label}</dt>
            <dd className="mt-0.5 text-[15px] leading-relaxed">{entry.content[key]}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-1 -mr-3 flex justify-end">
        <ConfirmButton label="지우기" question="지울까요?" confirmLabel="지우기" onConfirm={onDelete} />
      </div>
    </Card>
  );
}

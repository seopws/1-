import { ArrowUp, ChevronLeft } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { LIMITS, PERSONAS, SCENARIOS } from '../../shared/constants';
import type { FeedbackResponse, RoleplayMessage } from '../../shared/types';
import {
  Button,
  ConfirmButton,
  CopyButton,
  ErrorCard,
  FallbackNotice,
  LoadingCards,
  Skeleton,
} from '../components/ui';
import { useAction, useResource } from '../hooks/useRequest';
import { api } from '../lib/api';
import { hrefFor, navigate } from '../lib/router';

export function PracticeChat({ threadId }: { threadId: string }) {
  const detail = useResource(threadId, () => api.thread(threadId));
  const [outgoing, setOutgoing] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const send = useAction(async (content: string) => {
    setOutgoing(content);
    const added = await api.sendMessage(threadId, content);
    detail.setData((data) => ({ thread: added.thread, messages: [...data.messages, ...added.messages] }));
    setOutgoing(null);
  });
  const end = useAction(async () => {
    await api.endThread(threadId);
    send.clearError();
    setOutgoing(null);
    detail.setData((data) => ({ ...data, thread: { ...data.thread, status: 'ended' } }));
  });
  const remove = useAction(async () => {
    await api.deleteThread(threadId);
    navigate('practice');
  });

  const messageCount = detail.data?.messages.length;
  const status = detail.data?.thread.status;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messageCount, status, outgoing, send.error]);

  if (!detail.data) {
    return (
      <div className="px-5 pt-3">
        <BackLink />
        <div className="pt-3">
          {detail.error ? (
            <ErrorCard error={detail.error} onRetry={detail.reload} />
          ) : (
            <LoadingCards count={2} label="대화를 불러오고 있어요." />
          )}
        </div>
      </div>
    );
  }

  const { thread, messages } = detail.data;
  const scenario = SCENARIOS.find((item) => item.id === thread.scenario)!;
  const persona = PERSONAS.find((item) => item.id === thread.persona)!;
  const isEnded = thread.status === 'ended';
  const hasSent = messages.some((message) => message.role === 'user');
  const actionError = end.error ?? remove.error;
  // 차단된 표현처럼 그대로는 다시 보낼 수 없는 말은 고쳐 쓰도록 입력창에 돌려준다.
  const rejectedText = send.error && !send.error.retryable ? outgoing : null;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-1 border-b border-line bg-paper py-2 pr-3 pl-2">
        <BackLink />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[16px] font-bold">{scenario.title}</h1>
          <p className="truncate text-[13px] text-slate">{persona.label}</p>
        </div>
        {!isEnded && hasSent && (
          <Button
            variant="quiet"
            className="min-h-11 shrink-0 px-3 text-[14px]"
            disabled={end.pending || send.pending}
            onClick={() => end.run()}
          >
            마치기
          </Button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
        <p className="mb-6 text-[14px] leading-relaxed text-slate">{scenario.situation}</p>

        <ol className="space-y-4" aria-live="polite">
          {messages.map((message) => (
            <li key={message.id}>
              <Bubble role={message.role}>{message.content}</Bubble>
              {message.role === 'user' && <Feedback threadId={threadId} message={message} />}
            </li>
          ))}
          {outgoing !== null && rejectedText === null && (
            <li>
              <Bubble role="user">{outgoing}</Bubble>
            </li>
          )}
        </ol>

        {send.pending && (
          <div role="status" className="mt-4 w-40 space-y-2 rounded-2xl rounded-bl-md border border-line bg-card p-4">
            <span className="sr-only">상대가 답을 쓰고 있어요.</span>
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
        )}
        {send.error && outgoing !== null && (
          <div className="mt-4">
            <ErrorCard error={send.error} onRetry={() => send.run(outgoing)} />
          </div>
        )}
        {actionError && (
          <div className="mt-4">
            <ErrorCard error={{ message: actionError.message, retryable: false }} />
          </div>
        )}

        {isEnded && (
          <section className="mt-8 border-t border-line pt-6">
            <h2 className="text-[17px] font-bold">여기까지면 충분해요</h2>
            <p className="mt-1 text-[15px] leading-relaxed text-slate">
              잘 이어 가는 것만큼 적당할 때 끝내는 것도 연습이에요. 마음에 걸리는 말이 있으면 피드백을 열어 보세요.
            </p>
            <Button className="mt-4 w-full" onClick={() => navigate('practice')}>
              다른 연습 고르기
            </Button>
            <div className="mt-1 flex justify-center">
              <ConfirmButton
                label="이 연습 지우기"
                question="지울까요?"
                confirmLabel="지우기"
                onConfirm={() => remove.run()}
              />
            </div>
          </section>
        )}
        <div ref={bottom} />
      </div>

      {!isEnded && (
        <Composer
          disabled={send.pending}
          rejectedText={rejectedText}
          onSend={(text) => send.run(text)}
        />
      )}
    </div>
  );
}

function BackLink() {
  return (
    <a href={hrefFor('practice')} aria-label="연습 목록으로" className="grid size-11 shrink-0 place-items-center">
      <ChevronLeft size={24} aria-hidden />
    </a>
  );
}

function Bubble({ role, children }: { role: RoleplayMessage['role']; children: string }) {
  const isMine = role === 'user';
  return (
    <div className={isMine ? 'flex justify-end' : 'flex'}>
      <p
        className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap ${
          isMine ? 'rounded-br-md bg-sage text-white' : 'rounded-bl-md border border-line bg-card'
        }`}
      >
        <span className="sr-only">{isMine ? '나: ' : '상대: '}</span>
        {children}
      </p>
    </div>
  );
}

function Composer({
  disabled,
  rejectedText,
  onSend,
}: {
  disabled: boolean;
  rejectedText: string | null;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const canSend = !disabled && text.trim().length > 0;

  useEffect(() => {
    if (rejectedText) setText((current) => current || rejectedText);
  }, [rejectedText]);

  useEffect(() => {
    const element = input.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 128)}px`;
  }, [text]);

  const submit = () => {
    if (!canSend) return;
    onSend(text.trim());
    setText('');
  };

  return (
    <form
      className="flex items-end gap-2 border-t border-line bg-card px-3 py-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <textarea
        ref={input}
        rows={1}
        value={text}
        maxLength={LIMITS.roleplayMessage}
        aria-label="보낼 말"
        placeholder="한마디 건네 보세요"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          // 휴대폰에서는 줄바꿈, 키보드가 있는 기기에서는 전송. 한글 조합 중에는 보내지 않는다.
          const hasKeyboard = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
          if (event.key === 'Enter' && !event.shiftKey && hasKeyboard && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          }
        }}
        className="min-h-11 flex-1 resize-none rounded-xl border border-line bg-paper px-4 py-2.5 text-base leading-snug placeholder:text-slate/75 focus:border-sage focus:outline-none"
      />
      <button
        type="submit"
        aria-label="보내기"
        disabled={!canSend}
        className="grid size-11 shrink-0 place-items-center rounded-xl bg-sage text-white disabled:bg-line disabled:text-slate"
      >
        <ArrowUp size={20} aria-hidden />
      </button>
    </form>
  );
}

function Feedback({ threadId, message }: { threadId: string; message: RoleplayMessage }) {
  const [open, setOpen] = useState(false);
  const [response, setResponse] = useState<FeedbackResponse | null>(
    message.feedback && { feedback: message.feedback, fallback: false },
  );
  const panelId = useId();
  const load = useAction(async () => setResponse(await api.feedback(threadId, message.id)));

  const toggle = () => {
    if (!open && !response) void load.run();
    setOpen(!open);
  };

  return (
    <div className="mt-1">
      <div className="flex justify-end">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
          className="min-h-11 px-1 text-[14px] font-medium text-slate underline decoration-line decoration-2 underline-offset-4"
        >
          {open ? '코치 피드백 접기' : '코치 피드백 보기'}
        </button>
      </div>
      <div id={panelId} hidden={!open}>
        {load.pending ? (
          <LoadingCards count={1} label="방금 한 말을 다시 읽고 있어요." />
        ) : load.error ? (
          <ErrorCard error={load.error} onRetry={() => load.run()} />
        ) : (
          response && (
            <div className="space-y-3">
              {response.fallback && (
                <FallbackNotice onRetry={() => load.run()}>
                  AI 연결이 불안정해 일반 기준을 보여 드려요.
                </FallbackNotice>
              )}
              <FeedbackCard feedback={response.feedback} canCopy={!response.fallback} />
            </div>
          )
        )}
      </div>
    </div>
  );
}

function FeedbackCard({ feedback, canCopy }: { feedback: FeedbackResponse['feedback']; canCopy: boolean }) {
  return (
    <div className="divide-y divide-line rounded-2xl border border-line bg-card px-5">
      <section className="py-4">
        <h3 className="text-[14px] font-semibold text-sage">좋았던 점</h3>
        <p className="mt-1 text-[15px] leading-relaxed">{feedback.strength}</p>
      </section>
      <section className="py-4">
        <h3 className="text-[14px] font-semibold text-sage">아쉬운 점</h3>
        <p className="mt-1 text-[15px] leading-relaxed">{feedback.improvement}</p>
      </section>
      <section className="py-4">
        <h3 className="text-[14px] font-semibold text-sage">이렇게 말해도 좋아요</h3>
        <ul className="mt-2 space-y-2">
          {feedback.alternatives.map((alternative) => (
            <li
              key={alternative}
              className="flex items-center gap-2 rounded-xl bg-paper py-2 pr-1 pl-4 text-[15px] leading-relaxed"
            >
              <span className="flex-1 py-1">{alternative}</span>
              {canCopy && <CopyButton text={alternative} />}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

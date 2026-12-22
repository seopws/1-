import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { LIMITS } from '../../shared/constants';
import { useAction } from '../hooks/useRequest';
import { api } from '../lib/api';
import { getSessionId, resetSession, restoreSession } from '../lib/session';
import { Button, ConfirmButton, CopyButton } from './ui';

const inputStyle =
  'block h-12 w-full min-w-0 rounded-xl border border-line bg-paper px-4 text-base placeholder:text-slate/75 focus:border-sage focus:outline-none';

export function SettingsSheet({
  nickname,
  onNickname,
  onClose,
}: {
  nickname: string | null;
  onNickname: (nickname: string | null) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(nickname ?? '');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(false);
  const rename = useAction(api.rename);
  const wipe = useAction(api.deleteEverything);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const saveName = async () => {
    const result = await rename.run(name);
    if (result) onNickname(result.data.nickname);
  };

  const restore = () => {
    if (restoreSession(code)) window.location.reload();
    else setCodeError(true);
  };

  const deleteAll = async () => {
    if (await wipe.run()) {
      resetSession();
      window.location.reload();
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="settings-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current?.close();
      }}
      className="pb-safe mx-auto mt-auto mb-0 max-h-[88dvh] w-full max-w-[480px] overflow-y-auto overscroll-contain rounded-t-2xl bg-card text-ink backdrop:bg-ink/40"
    >
      <div className="px-5 pt-4 pb-6">
        <div className="flex items-center justify-between">
          <h2 id="settings-title" className="text-[19px] font-bold">
            설정
          </h2>
          <button
            type="button"
            aria-label="닫기"
            onClick={() => dialog.current?.close()}
            className="-mr-2.5 grid size-11 place-items-center text-slate"
          >
            <X size={22} aria-hidden />
          </button>
        </div>

        <form
          className="mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            void saveName();
          }}
        >
          <label htmlFor="nickname" className="text-[15px] font-semibold">
            부를 이름
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="nickname"
              value={name}
              maxLength={LIMITS.nickname}
              placeholder="비워 두어도 괜찮아요"
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              className={inputStyle}
            />
            <Button
              type="submit"
              variant="secondary"
              className="shrink-0"
              disabled={rename.pending || name.trim() === (nickname ?? '')}
            >
              저장
            </Button>
          </div>
          {rename.error && (
            <p role="alert" className="mt-2 text-[14px]">
              {rename.error.message}
            </p>
          )}
        </form>

        <section className="mt-7 border-t border-line pt-6">
          <h3 className="text-[15px] font-semibold">기록 옮기기</h3>
          <p className="mt-1 text-[14px] leading-relaxed text-slate">
            가입이 없는 대신 기록은 이 코드로만 찾을 수 있어요. 홈 화면 앱이나 다른 기기에서 이어 쓰려면 코드를
            옮겨 주세요. 코드를 아는 사람은 기록을 볼 수 있으니 공유하지 마세요.
          </p>
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-line bg-paper py-1 pr-1 pl-4">
            <code className="truncate text-[14px] text-slate select-all">{getSessionId()}</code>
            <CopyButton text={getSessionId()} label="코드 복사" />
          </div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              restore();
            }}
          >
            <input
              aria-label="다른 기기의 기록 코드"
              value={code}
              placeholder="다른 기기의 코드 붙여넣기"
              autoComplete="off"
              autoCapitalize="none"
              onChange={(event) => {
                setCode(event.target.value);
                setCodeError(false);
              }}
              className={inputStyle}
            />
            <Button type="submit" variant="secondary" className="shrink-0" disabled={!code.trim()}>
              불러오기
            </Button>
          </form>
          <p role={codeError ? 'alert' : undefined} className="mt-2 text-[14px] leading-relaxed text-slate">
            {codeError
              ? '코드 형식이 맞지 않아요. 앞뒤가 잘리지 않았는지 확인해 주세요.'
              : '불러오면 이 기기는 그 기록으로 바뀌어요. 지금 기록을 남겨 두려면 위 코드를 먼저 복사해 주세요.'}
          </p>
        </section>

        <section className="mt-7 border-t border-line pt-6">
          <h3 className="text-[15px] font-semibold">기록 모두 지우기</h3>
          <p className="mt-1 text-[14px] leading-relaxed text-slate">
            미션, 연습 대화, 시그널, 노트가 서버에서 바로 삭제되고 되돌릴 수 없어요.
          </p>
          {wipe.error && (
            <p role="alert" className="mt-2 text-[14px]">
              {wipe.error.message}
            </p>
          )}
          <div className="mt-2 -ml-3">
            <ConfirmButton
              label="모두 지우기"
              question="정말 지울까요?"
              confirmLabel="모두 지우기"
              onConfirm={deleteAll}
            />
          </div>
        </section>
      </div>
    </dialog>
  );
}

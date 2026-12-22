import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/api';

function toApiError(error: unknown): ApiError {
  return error instanceof ApiError
    ? error
    : new ApiError('예상하지 못한 문제가 생겼어요. 다시 시도해 주세요.', 'UNKNOWN', true);
}

/** 버튼을 눌렀을 때 실행하는 요청. 실패하면 null을 돌려주고 error에 남긴다. */
export function useAction<Args extends unknown[], T>(action: (...args: Args) => Promise<T>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const latest = useRef(action);
  latest.current = action;
  const busy = useRef(false);

  const run = useCallback(async (...args: Args): Promise<{ data: T } | null> => {
    // 빠르게 두 번 눌러도 한 번만 보낸다.
    if (busy.current) return null;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      return { data: await latest.current(...args) };
    } catch (caught) {
      setError(toApiError(caught));
      return null;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);
  return { run, pending, error, clearError };
}

/** 화면에 들어올 때 불러오는 데이터. key가 바뀌면 다시 불러온다. */
export function useResource<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; data: T | null; error: ApiError | null }>({
    key,
    data: null,
    error: null,
  });
  const latest = useRef(load);
  latest.current = load;
  const sequence = useRef(0);

  const reload = useCallback(async () => {
    const current = ++sequence.current;
    setState((previous) => ({ ...previous, key, data: previous.key === key ? previous.data : null, error: null }));
    try {
      const data = await latest.current();
      if (current === sequence.current) setState({ key, data, error: null });
    } catch (caught) {
      if (current === sequence.current) {
        setState((previous) => ({ ...previous, key, error: toApiError(caught) }));
      }
    }
  }, [key]);

  useEffect(() => {
    void reload();
    return () => {
      sequence.current += 1;
    };
  }, [reload]);

  const setData = useCallback((update: (data: T) => T) => {
    setState((previous) => (previous.data === null ? previous : { ...previous, data: update(previous.data) }));
  }, []);

  const isCurrent = state.key === key;
  return {
    data: isCurrent ? state.data : null,
    error: isCurrent ? state.error : null,
    reload,
    setData,
  };
}

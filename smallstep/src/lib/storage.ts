/** 저장소가 막힌 환경(일부 비공개 모드)에서도 앱이 멈추지 않게 메모리로 대신한다. */
const memory = new Map<string, string>();

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function writeStorage(key: string, value: string): void {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // 메모리에는 남아 있으므로 이번 방문 동안은 동작한다.
  }
}

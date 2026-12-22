import { readStorage, writeStorage } from './storage';

const KEY = 'smallstep.sessionId';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** crypto.randomUUID는 https에서만 쓸 수 있어, 로컬 IP로 휴대폰 테스트를 할 때를 위한 대안을 둔다. */
function createId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function getSessionId(): string {
  const saved = readStorage(KEY);
  if (saved && UUID.test(saved)) return saved;
  const id = createId();
  writeStorage(KEY, id);
  return id;
}

export function resetSession(): void {
  writeStorage(KEY, createId());
}

/** 다른 기기나 홈 화면 앱에서 복사한 기록 코드로 바꾼다. 형식이 다르면 false. */
export function restoreSession(code: string): boolean {
  const id = code.trim().toLowerCase();
  if (!UUID.test(id)) return false;
  writeStorage(KEY, id);
  return true;
}

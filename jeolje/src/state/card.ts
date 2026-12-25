// 공유 카드 PNG. 화면 글꼴을 그대로 써서 캔버스에 그린다. 몸무게·피부·식단은 넣지 않는다.
export interface CardData {
  date: string; routine: string; minutes: number; volume: number; sets: number; cardio?: string; phase?: string;
  lifts: { name: string; text: string; pr: boolean }[]; muscles: { name: string; sets: number }[];
}
export type CardSize = 'post' | 'story';
export const CARD_SIZE: Record<CardSize, [number, number]> = { post: [1080, 1350], story: [1080, 1920] };
const FONT = "Pretendard, -apple-system, 'Apple SD Gothic Neo', sans-serif";
const INK = '#f5f5f7'; const SUB = '#a1a1a8'; const RED = '#ff453a'; const LINE = '#29292d';

export async function drawCard(d: CardData, size: CardSize): Promise<Blob> {
  await Promise.all([400, 600, 700].map((w) => document.fonts.load(`${w} 40px Pretendard`, '절제 0A').catch(() => undefined)));
  const [W, H] = CARD_SIZE[size];
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const L = 88; const R = W - 88; const pad = size === 'story' ? 220 : 88;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';
  const text = (s: string, x: number, y: number, px: number, weight = 400, color = INK, align: CanvasTextAlign = 'left', max = R - L) => {
    g.fillStyle = color; g.textAlign = align;
    g.letterSpacing = `${-px * 0.02}px`;
    let p = px; do { g.font = `${weight} ${p}px ${FONT}`; p -= 2; } while (g.measureText(s).width > max && p > px * 0.5);
    g.fillText(s, x, y);
    return g.measureText(s).width;
  };
  let y = pad + 36;
  text(d.date, L, y, 40, 600, SUB); text('절제', R, y, 40, 700, INK, 'right');
  y += size === 'story' ? 230 : 180;
  text(d.routine, L, y, 170, 700);
  y += 76;
  text('COMPLETE', L, y, 46, 700, RED);
  if (d.phase) text(d.phase, R, y, 36, 400, SUB, 'right');
  y += size === 'story' ? 180 : 140;

  // 큰 숫자 3개
  const cols = [[`${d.minutes}`, '분'], [d.volume.toLocaleString(), 'kg'], [`${d.sets}`, '세트']] as const;
  const at = [L, L + 250, L + 660];
  cols.forEach(([v, u], i) => {
    const maxW = (at[i + 1] ?? R + 10) - at[i] - (i === 2 ? 80 : 65);
    const w = text(v, at[i], y, 92, 700, INK, 'left', maxW);
    text(u, at[i] + w + 10, y, 36, 400, SUB);
  });
  y += 56;
  const bar = (yy: number) => { g.fillStyle = LINE; g.fillRect(L, yy, R - L, 2); };
  bar(y);
  const foot = H - pad - (d.muscles.length ? 150 : 40);
  const room = foot - 40 - y;
  const row = size === 'story' ? 108 : 88;
  const n = Math.min(d.lifts.length, Math.floor(room / row));
  for (const l of d.lifts.slice(0, n)) {
    const tag = l.pr ? '최고 기록' : '';
    const right = text(l.text, R, y + row * 0.64, 42, 700, INK, 'right', 420);
    let x = L + text(l.name, L, y + row * 0.64, 42, 400, INK, 'left', R - L - right - (tag ? 190 : 40)) + 20;
    if (tag) { g.font = `700 28px ${FONT}`; text(tag, x, y + row * 0.62, 28, 700, RED); x = 0; }
    y += row; bar(y);
  }
  // 부위: 세트가 많은 순으로 다섯 곳
  if (d.muscles.length) {
    const top = d.muscles.slice(0, 5); const cw = (R - L) / top.length; const max = top[0].sets;
    top.forEach((m, i) => {
      const x = L + cw * i; const w = cw - 20;
      g.fillStyle = LINE; g.fillRect(x, foot + 40, w, 10);
      g.fillStyle = RED; g.fillRect(x, foot + 40, (w * m.sets) / max, 10);
      text(m.name, x, foot + 98, 32, 400, SUB, 'left', w); text(`${m.sets}세트`, x, foot + 144, 34, 700, INK, 'left', w);
    });
  }
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('이미지를 만들지 못함'))), 'image/png'));
}

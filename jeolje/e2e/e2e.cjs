// 브라우저로 처음부터 끝까지 확인한다. 먼저 npm run build 후 npm run preview를 켜 둔다.
//   node e2e/e2e.cjs [주소]        (playwright가 필요함: npm i -D playwright && npx playwright install chromium)
const fs = require('node:fs');
const path = require('node:path');
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('playwright가 없음. npm i -D playwright && npx playwright install chromium'); process.exit(1); }

const URL_ = process.argv[2] ?? 'http://localhost:4173/';
let failed = 0;
const ok = (name, pass, detail = '') => { if (!pass) failed++; console.log(`${pass ? '통과' : '실패'}  ${name}${detail ? `  (${detail})` : ''}`); };
const rows = (p, table) => p.evaluate(async (t) => {
  const db = await new Promise((y, n) => { const r = indexedDB.open('jeolje'); r.onsuccess = () => y(r.result); r.onerror = n; });
  const out = await new Promise((y, n) => { const r = db.transaction(t).objectStore(t).getAll(); r.onsuccess = () => y(r.result); r.onerror = n; });
  db.close();
  return Promise.all(out.map(async (x) => (x.blob ? { ...x, blob: [...new Uint8Array(await x.blob.arrayBuffer())].reduce((a, b) => (a * 31 + b) >>> 0, 7) } : x)));
}, table);
const TABLES = ['kv', 'phases', 'cycles', 'exercises', 'foods', 'daily', 'workouts', 'scans', 'tapes', 'skinLogs', 'foodLogs', 'maxTests', 'reviews', 'pauses', 'products', 'models', 'bodyPhotos', 'skinPhotos'];
const snapshot = async (p) => { const o = {}; for (const t of TABLES) o[t] = await rows(p, t); return o; };
/** 가져올 때 새로 적히는 수정 시각과 마지막 백업 시각만 빼고 비교한다. */
const norm = (s) => JSON.stringify(s, (k, v) => (['updatedAt', 'lastBackupAt', 'lastPhotoBackupAt'].includes(k) ? undefined : v));

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'allow', acceptDownloads: true });
  const p = await c.newPage();
  p.setDefaultTimeout(10_000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-28T18:00:00+09:00'));
  const go = async (h) => { await p.goto(`${URL_}#/${h}`); await p.waitForTimeout(400); };
  const tabs = 'nav[aria-label="하단 탭"]';
  const onboard = async () => {
    await p.click('text=시작하기'); await p.click('text=예시값으로 채우기');
    for (let i = 0; i < 20; i++) {
      const s = p.getByRole('button', { name: '저장하고 시작' });
      if (await s.count()) { await s.click(); break; }
      await p.getByRole('button', { name: '다음', exact: true }).click();
    }
    await p.waitForSelector(tabs);
  };

  // 1. 첫 실행
  await p.goto(URL_);
  await onboard();
  ok('온보딩 뒤 홈이 열림', await p.locator(tabs).isVisible());
  const claimed = await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20_000 }).then(() => true, () => false);
  ok('첫 실행부터 서비스 워커가 페이지를 맡음', claimed);

  // 2. 3D 모델을 한 번 받아 둔다
  await go('stats');
  await p.waitForSelector('canvas', { timeout: 15_000 });
  const cached = await p.waitForFunction(async () => (await (await caches.open('jeolje-models')).keys()).map((r) => new URL(r.url).pathname).filter((x) => /muscle_body\.(glb|shade\.bin)$/.test(x)).length >= 2, null, { timeout: 15_000, polling: 500 }).then(() => true, () => false);
  ok('3D 모델이 캐시에 남음', cached);

  // 3. 인터넷을 끊고 다시 연다
  await c.setOffline(true);
  await go('home'); await p.reload(); await p.waitForSelector(tabs, { timeout: 15_000 });
  ok('비행기 모드에서 다시 열림', true);
  await go('record/workout');
  await p.getByRole('button', { name: '운동 시작' }).click();
  await p.waitForSelector('text=COMPLETE');
  // 워밍업 다음 본 세트부터 휴식 타이머가 돈다
  for (let i = 0; i < 8 && !(await p.locator('[role=timer]').count()); i++) { await p.getByRole('button', { name: 'COMPLETE', exact: true }).click(); await p.waitForTimeout(300); }
  const w = await rows(p, 'workouts');
  ok('비행기 모드에서 세트가 저장되고 타이머가 시작됨', w.length === 1 && w[0].exercises.some((e) => e.sets.some((s) => s.done && !s.warmup)) && (await p.locator('[role=timer]').count()) === 1);
  await go('stats');
  const drawn = await p.waitForSelector('canvas', { timeout: 15_000 }).then(() => true, () => false);
  await p.waitForTimeout(1500);
  ok('비행기 모드에서 3D 인체가 열림', drawn && !(await p.getByText('.glb 파일 고르기').count()) && !(await p.getByRole('button', { name: '다시 시도' }).count()));
  await p.reload(); await p.waitForSelector(tabs);
  ok('다시 열어도 기록이 남음', (await rows(p, 'workouts')).length === 1);
  await c.setOffline(false);

  // 4. 사진을 넣고 백업 → 초기화 → 복원
  const jpg = await p.evaluate(async () => {
    const k = document.createElement('canvas'); k.width = 90; k.height = 120; const g = k.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 90, 120);
    const blob = await new Promise((r) => k.toBlob(r, 'image/jpeg'));
    const db = await new Promise((y) => { const r = indexedDB.open('jeolje'); r.onsuccess = () => y(r.result); });
    const t = db.transaction(['bodyPhotos', 'skinPhotos'], 'readwrite');
    t.objectStore('bodyPhotos').put({ id: 'e2e-b', date: '2026-12-28', angle: 'front', blob, updatedAt: '2026-12-28T18:00:00+09:00' });
    t.objectStore('skinPhotos').put({ id: 'e2e-s', date: '2026-12-28', angle: 'front', blob, updatedAt: '2026-12-28T18:00:00+09:00' });
    await new Promise((y) => { t.oncomplete = y; }); db.close();
    return blob.size;
  });
  await go('menu/backup'); await p.reload(); await p.waitForSelector('text=사진 2장');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'jeolje-'));
  const grab = async (name) => { const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name }).click()]); const f = path.join(dir, d.suggestedFilename()); await d.saveAs(f); return f; };
  const json = await grab('기록 내보내기');
  await p.getByRole('button', { name: '사진 ZIP 만들기' }).click();
  const zip = await grab(/ZIP 저장/);
  ok('JSON과 ZIP을 내보냄', fs.statSync(json).size > 1000 && fs.statSync(zip).size > jpg, `${path.basename(json)}, ${path.basename(zip)}`);
  await p.waitForTimeout(300);
  const before = await snapshot(p);
  await p.getByText('모든 기록 지우기').first().click();
  await p.getByLabel(/'지우기'를 입력/).fill('지우기');
  await p.getByRole('button', { name: '모두 지우기' }).click();
  await p.waitForSelector('text=시작하기');
  ok('초기화하면 첫 화면으로 돌아감', (await rows(p, 'workouts')).length === 0 && (await rows(p, 'bodyPhotos')).length === 0);
  await p.locator('input[type=file][accept*="json"]').first().setInputFiles(json);
  await p.waitForSelector(tabs);
  await go('menu/backup');
  await p.getByLabel('사진 백업 파일').setInputFiles(zip);
  await p.waitForSelector('text=사진 2장을 가져옴');
  const after = await snapshot(p);
  const diff = TABLES.filter((t) => norm(before[t]) !== norm(after[t]));
  ok('가져오면 기록과 사진이 모두 같음', diff.length === 0, diff.join(', '));

  // 식약처 파일이 없을 때 호스팅이 대신 준 HTML이 캐시에 남으면 나중에 파일을 넣어도 읽지 못한다
  await go('record/diet');
  const html = await p.evaluate(async () => { const out = []; for (const n of ['jeolje-foods', 'jeolje-models']) { const c = await caches.open(n); for (const r of await c.keys()) if ((await c.match(r)).headers.get('content-type')?.includes('html')) out.push(r.url); } return out; });
  ok('없는 파일 대신 온 HTML은 캐시하지 않음', html.length === 0, html.join(', '));

  // 5. 알림 파일
  await go('menu/alerts');
  const ics = fs.readFileSync(await grab('캘린더 파일 받기'), 'utf8');
  ok('캘린더 파일에 시간대·반복·알림이 들어 있음', /TZID=Asia\/Seoul/.test(ics) && /RRULE:/.test(ics) && (ics.match(/BEGIN:VALARM/g) ?? []).length === 3);

  // 6. 모든 화면을 열어 오류와 가로 넘침을 본다
  const over = [];
  for (const h of ['home', 'record/workout', 'record/diet', 'record/skin', 'stats', 'social', 'menu', 'menu/roadmap', 'menu/goals', 'menu/routines', 'menu/equipment', 'menu/profile', 'menu/alerts', 'menu/backup', 'menu/model', 'menu/evidence']) {
    await go(h);
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) over.push(h);
  }
  ok('모든 화면이 390px 안에 들어옴', over.length === 0, over.join(', '));
  ok('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' / '));
  await b.close();
  console.log(failed ? `${failed}개 실패` : '모두 통과');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('중단됨:', e.message.slice(0, 600)); process.exit(1); });

/**
 * 완료 기준을 실제 브라우저에서 확인한다.
 *   npm run build && npm run e2e            (SHOTS=폴더 를 주면 화면도 저장)
 * 긴 기간의 기록은 앱과 같은 계산 코드로 만들어 '기록 불러오기'로 넣는다.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, preview } from 'vite';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS;
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const tmp = join(tmpdir(), `jeolje-e2e-${process.pid}`);
await mkdir(tmp, { recursive: true });

const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'error' });
const URL_ = 'http://localhost:4179/';
const lib = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = (f) => lib.ssrLoadModule(`/src/domain/${f}.ts`);
const [program, defaults, phasesMod, date, skin] = await Promise.all(['program', 'defaults', 'phases', 'date', 'skin'].map(load));
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });

// ───────────────────────── 도구

let failed = 0;
const problems = [];
/** 시나리오를 동시에 돌려도 출력이 섞이지 않게 모아서 찍는다. */
const scope = new AsyncLocalStorage();
const say = (line) => (scope.getStore() ? scope.getStore().push(line) : console.log(line));
const check = (name, actual, expected = true) => {
  const ok = expected instanceof RegExp ? expected.test(actual) : JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  say(`${ok ? '  통과' : '✗ 실패'}  ${name}${ok ? '' : `\n        기대 ${expected}\n        실제 ${JSON.stringify(actual).slice(0, 600)}`}`);
};
/** 저장 뒤 화면이 따라올 때까지 3초까지 다시 읽는다. 끝까지 다르면 실패다. */
const settle = async (name, read, expected) => {
  const same = (v) => (expected instanceof RegExp ? expected.test(v) : JSON.stringify(v) === JSON.stringify(expected));
  let value = await read();
  for (const end = performance.now() + 3000; !same(value) && performance.now() < end; value = await read()) await new Promise((ok) => setTimeout(ok, 50));
  check(name, value, expected);
};
const kst = (d, t = '09:00') => new Date(`${d}T${t}:00+09:00`);

async function open(today, time, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', acceptDownloads: true, serviceWorkers: 'block', permissions: ['camera'], ...options,
  });
  await context.clock.install({ time: kst(today, time) });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => problems.push(e.stack ?? e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.goto(URL_);
  return page;
}
const at = async (page, day, time = '09:00', route = 'today') => {
  await page.goto('about:blank');
  await page.context().clock.setSystemTime(kst(day, time));
  await page.goto(`${URL_}#/${route}`);
};
const go = async (page, route) => { await page.evaluate((r) => { location.hash = `#/${r}`; }, route); await page.waitForTimeout(80); };
const shot = async (page, name, fullPage = false) => { if (SHOTS) { await page.waitForTimeout(150); await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage }); } };
const btn = (page, name, exact = true) => page.getByRole('button', { name, exact });
const lead = (page) => page.getByTestId('lead').innerText();
const gaugeOf = async (page) => Number((await page.getByTestId('gauge').innerText()).trim());
const start = async (page) => { await btn(page, '계획 만들기').click(); await page.getByTestId('gauge').waitFor(); };
const text = (page) => page.locator('main').innerText();

/** 남은 세트를 화면에서 모두 끝낸다. edit는 세트마다 누르기 전에 부른다. */
async function workout(page, edit = async () => {}) {
  await go(page, 'workout');
  await btn(page, '시작').click();
  await btn(page, '운동 끝내기').waitFor();
  for (let n = 0; n < 60; n++) {
    const done = page.getByRole('button', { name: /^(세트 완료|수평까지 앉음, 완료)$/ });
    if (!(await done.count())) break;
    const name = await page.locator('main h2').first().innerText();
    await edit(name, n);
    const before = await page.locator('main ol .bg-accent').count();
    await done.click();
    await page.waitForFunction((b) => document.querySelectorAll('main ol .bg-accent').length > b, before);
  }
  await btn(page, '운동 끝내기').click();
  await page.getByText(/완료$/).first().waitFor();
}

/** 정한 날까지 매일 계획대로 한 기록 */
function simulate({ until, squatMax = {}, skipD = false }) {
  const phases = phasesMod.createPhases();
  const s = defaults.emptyState(phases[0].startDate, phases);
  const meals = [];
  const skinLogs = [];
  let i = 0;
  for (let d = phases[0].startDate; d < until; d = date.addDays(d, 1), i++) {
    s.today = d;
    const ctx = program.weekContext(s, d);
    const phase = ctx.pos.phase;
    const weight = 65 + (phase.id === 'p1-winter' ? -0.036 * i : -2 + 0.03 * Math.max(0, i - 56));
    if (!s.plans.some((p) => p.id === phase.id)) s.plans.push(defaults.createPlan(phase, s.profile, weight, { approvedAt: d }));
    const week = program.weekPlan(s, ctx);
    const id = week.byDate[d];
    const doneIds = ['am-cleanse', 'am-moist', 'am-spf', 'am', 'pm-cleanse', 'pm-moist', 'pm', 'sleep', 'weight', id ? 'workout' : 'rest'];
    s.dailyLogs.push({
      date: d, weightKg: Math.round((weight + Math.sin(i) * 0.3) * 10) / 10, sleepHours: 7 + (i % 3) * 0.5, doneTaskIds: doneIds, plannedTaskIds: [id ? 'workout' : 'rest', 'am', 'pm'],
      ...(i % 14 === 0 ? { waistCm: 79 - i * 0.02, shoulderCm: 112 + i * 0.01, chestCm: 95, armCm: 33 } : {}),
    });
    if (id && !(skipD && id === 's-d')) {
      const session = program.buildSession(s, ctx, id, d);
      s.workouts.push({
        id: `${d}-${id}`, date: d, templateId: id, startedAt: 1, finishedAt: 2,
        exercises: session.exercises.map((x) => {
          const kg = x.test && x.exerciseId !== 'pullup' ? (squatMax[x.exerciseId] ?? 80) : x.weightKg ?? 0;
          return { exerciseId: x.exerciseId, plannedId: x.plannedId, role: x.role, superset: x.superset, target: { sets: x.sets, reps: x.reps, weightKg: x.test ? null : x.weightKg }, sets: Array.from({ length: x.sets }, () => ({ weightKg: kg, reps: x.reps, rir: 2, depthOk: true, done: true })) };
        }),
      });
      if (ctx.type === 'test') {
        const day = { squat: 'squatKg', bench: 'benchKg', pullup: 'pullupReps' };
        const first = session.exercises[0];
        if (first.test) s.maxTests.push({ id: `t-${d}`, date: d, [day[first.exerciseId]]: first.exerciseId === 'pullup' ? 12 : squatMax[first.exerciseId] });
      }
    }
    for (const [slot, name, kcal, proteinG] of [['breakfast', '계란 2개 + 그릭요거트', 500, 30], ['lunch', '회덮밥', 700, 35], ['dinner', '집밥', 700, 42], ['snack', '단백질 보충제 1스쿱', 300, 25]]) meals.push({ id: `${d}-${slot}`, date: d, slot, name, kcal, proteinG });
    skinLogs.push({ id: `sk-${d}`, date: d, stage: 1, lesionCount: Math.max(2, 14 - Math.floor(i / 7)), oil: 1, sting: 0, itch: 0, shaved: i % 3 === 0, dairy: i % 5 === 0, whey: true, redFlags: [] });
    s.reviews = s.reviews.filter((r) => r.weekStart !== ctx.weekStart).concat({ weekStart: ctx.weekStart, approvedAt: d, kcalBefore: 2200, kcalAfter: 2200, holdLifts: [] });
  }
  const { profile, settings, today: _, ...tables } = s;
  const nutrition = { mealPresets: [], meals, skinLogs, products: [] };
  return { app: 'jeolje', schema: 1, exportedAt: kst(until).toISOString(), tables: { ...tables, ...nutrition, profile: [profile], settings: [{ ...settings, lastBackupAt: until }] } };
}
const seeded = async (today, sim, time = '09:00') => {
  const page = await open(today, time);
  const file = join(tmp, `${today}-${Math.random()}.json`);
  await writeFile(file, JSON.stringify(sim));
  await page.locator('input[type=file]').first().setInputFiles(file);
  await page.getByTestId('gauge').waitFor();
  return page;
};

// ───────────────────────── 시나리오

const scenarios = {
  async '설치 안내와 첫 실행'() {
    const page = await open('2026-12-28', '07:30', { ...devices['iPhone 15'], defaultBrowserType: undefined });
    check('아이폰 브라우저에서는 설치 안내가 먼저 나온다', await page.getByRole('heading').first().innerText(), '절제를 홈 화면에 추가하세요');
    await shot(page, 'install');
    await btn(page, '설치하지 않고 이 브라우저에 기록하기').click();
    check('시작 열량을 계산해 보여준다', await text(page), /2,200kcal.*130g.*295g.*55g/s);
    await start(page);
    check('1주차 월요일은 스쿼트 60kg 4×5', await lead(page), '60kg 4×5');
    await shot(page, 'today', true);
    await page.context().close();

    const app = await open('2026-12-28', '07:30', { ...devices['iPhone 15'], defaultBrowserType: undefined });
    await app.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true }); });
    await app.reload();
    await btn(app, '계획 만들기').waitFor();
    check('홈 화면에서 열면 안내 없이 시작한다', await app.getByText('홈 화면에 추가').count(), 0);
    await app.context().close();
  },

  async '운동, 타이머, 게이지, 다음 주 중량'() {
    const page = await open('2026-12-28', '18:00');
    await start(page);
    const g0 = await gaugeOf(page);
    await go(page, 'workout');
    await shot(page, 'workout-preview');
    await btn(page, '시작').click();
    await shot(page, 'workout-active', true);
    await btn(page, '수평까지 앉음, 완료').click();
    check('메인 종목 휴식은 3분', await page.getByTestId('rest-left').innerText(), /^(3:00|2:59)$/);
    await shot(page, 'workout-rest');
    // 화면이 꺼지면 타이머 콜백이 멈춘다. 콜백 없이 시각만 1분 옮긴 뒤 화면을 다시 켠다.
    await page.evaluate(() => { window.__left = document.querySelector('[data-testid=rest-left]').textContent; });
    const before = await page.evaluate(() => { const r = JSON.parse(localStorage.getItem('jeolje.rest')); return r.durationSec - Math.floor((Date.now() - r.startedAt) / 1000); });
    await page.context().clock.setSystemTime(new Date((await page.evaluate(() => Date.now())) + 60_000));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(400);
    const [m, sec] = (await page.getByTestId('rest-left').innerText()).split(':').map(Number);
    check('화면을 1분 껐다 켜도 남은 시간이 맞다', Math.abs(before - 60 - (m * 60 + sec)) <= 1);
    await page.reload();
    check('새로 열어도 타이머가 이어진다', await page.getByTestId('rest-left').innerText(), /^(1:5\d|2:00)$/);
    for (let n = 0; n < 40; n++) {
      const done = page.getByRole('button', { name: /^(세트 완료|수평까지 앉음, 완료)$/ });
      if (!(await done.count())) break;
      const b = await page.locator('main ol .bg-accent').count();
      await done.click();
      await page.waitForFunction((x) => document.querySelectorAll('main ol .bg-accent').length > x, b);
    }
    await btn(page, '운동 끝내기').click();
    await page.getByText('마무리').waitFor();
    await shot(page, 'workout-done', true);
    await go(page, 'today');
    check('운동을 끝내면 게이지가 16 오른다', (await gaugeOf(page)) - g0, 16);
    await settle('오늘 운동이 완료로 표시된다', async () => await page.getByText('완료', { exact: true }).count() > 0, true);

    await at(page, '2026-12-29', '18:00');
    check('자정이 지나면 게이지가 14 내려간다', await gaugeOf(page), g0 + 16 - 14);
    check('1주차 화요일은 벤치프레스 60kg 4×5', await lead(page), '60kg 4×5');
    let missed = false;
    await workout(page, async (name) => {
      if (name === '플랫 벤치프레스' && !missed) { missed = true; await page.getByRole('group', { name: '반복' }).getByRole('button').first().click(); }
    });
    check('벤치 한 세트를 4회로 기록했다', await text(page), /60kg.*4/s);
    for (const d of ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']) { await at(page, d, '18:00'); await workout(page); }
    await at(page, '2027-01-03', '20:00');
    await page.getByRole('link', { name: '점검하기' }).waitFor();
    check('일요일 저녁에 주간 점검이 뜬다', await page.getByRole('link', { name: '점검하기' }).count(), 1);
    await page.getByRole('link', { name: '점검하기' }).click();
    await btn(page, '이대로 승인').waitFor();
    check('점검에 다음 주 벤치 60kg 4×5가 나온다', await text(page), /스쿼트\s*62\.5kg 4×5.*벤치프레스\s*60kg 4×5/s);
    await shot(page, 'review', true);
    await btn(page, '이대로 승인').click();
    await page.getByTestId('gauge').waitFor();
    await settle('승인하면 점검 안내가 사라진다', async () => await page.getByRole('link', { name: '점검하기' }).count(), 0);
    await at(page, '2027-01-04');
    check('2주차 월요일 스쿼트는 62.5kg 4×5', await lead(page), '62.5kg 4×5');
    await workout(page);
    await at(page, '2027-01-05');
    check('한 세트를 실패한 벤치는 2주차에 62.5kg이 아니라 60kg', await lead(page), '60kg 4×5');
    await page.context().close();
  },

  async '7주차와 측정 주'() {
    const page = await seeded('2027-02-09', simulate({ until: '2027-02-09' }));
    check('7주차 화요일은 벤치프레스 75kg 3×2', await lead(page), '75kg 3×2');
    await shot(page, 'week7', true);
    await go(page, 'records');
    await page.waitForTimeout(300);
    await shot(page, 'records', true);
    await page.context().close();

    const test = await seeded('2027-02-15', simulate({ until: '2027-02-15' }));
    await go(test, 'workout');
    check('측정 날은 안전 확인 전에는 시작할 수 없다', await btn(test, '확인 항목을 먼저 체크하세요').isDisabled());
    await shot(test, 'max-test', true);
    for (const c of await test.getByRole('checkbox').all()) await c.click();
    await btn(test, '시작').click();
    await btn(test, '운동 끝내기').waitFor();
    check('첫 시도는 7주차 80kg보다 5kg 무겁다', await test.getByRole('group', { name: '시도 중량' }).getByRole('textbox').inputValue(), '85');
    await shot(test, 'max-attempt');
    await btn(test, '성공 (다음 90kg)').click();
    await btn(test, '실패, 측정 끝내기').click();
    await test.waitForTimeout(200);
    await go(test, 'records');
    await settle('측정값이 목표 진행에 반영된다', async () => await text(test), /스쿼트\s*85 \/ 120kg.*측정값/s);
    await test.context().close();
  },

  async '학기, 시험 주, 완료율'() {
    const sim = simulate({ until: '2027-03-15', squatMax: { squat: 90, bench: 82.5 }, skipD: true });
    const page = await seeded('2027-03-15', sim);
    check('A, B, C만 마친 다음 주는 A부터 시작한다', await text(page), /A/);
    await go(page, 'review/2027-03-08');
    check('A, B, C만 마치면 계획한 3회를 채운 것으로 본다', await text(page), /운동 3회\s*계획한 3회를 채웠습니다\./);
    await at(page, '2027-03-15', '09:00', 'records');
    await page.getByRole('radio', { name: '전체' }).click();
    await page.waitForTimeout(400);
    check('방학 체중이 같은 그래프에 이어진다', await page.getByRole('img', { name: /체중 7일 평균/ }).getAttribute('aria-label'), /65\.\d.*에서 6/);
    await shot(page, 'semester-records', true);
    await go(page, 'history');
    check('학기로 바뀌어도 방학 운동 기록이 남아 있다', await page.getByText('12월 28일 (월) 하체 강 + 어깨').count(), 1);
    await go(page, 'roadmap');
    const road = await text(page);
    check('1학기는 2027-03-08에 시작한다', road, /1학기[\s\S]*?27\.3\.8 ~ 27\.6\.27/);
    check('2027-04-19 주가 시험 주다', road, /시험 주: 4월 19일, 6월 14일 시작/);
    await shot(page, 'roadmap', true);
    await page.context().close();

    const wed = await seeded('2027-03-10', simulate({ until: '2027-03-10', squatMax: { squat: 90, bench: 82.5 } }));
    check('기준값 82.5kg이면 1번째 주기 첫 주 벤치 57.5kg 4×8', await lead(wed), '57.5kg 4×8');
    await shot(wed, 'semester-today', true);
    await wed.context().close();

    const exam = await seeded('2027-04-20', simulate({ until: '2027-04-20', squatMax: { squat: 90, bench: 82.5 } }));
    check('4월 19일 주는 시험 주로 뜬다', await text(exam), /시험 주/);
    await shot(exam, 'exam-week', true);
    await exam.context().close();

    const page2 = await seeded('2027-04-28', simulate({ until: '2027-04-28', squatMax: { squat: 90, bench: 82.5 } }));
    check('기준값이 85kg으로 오르고 2번째 주기 3주차 처방은 벤치 72.5kg 4×3', `${await page2.locator('main section').nth(1).innerText()}`, /벤치프레스\s*72\.5kg 4×3/);
    await page2.context().close();
  },

  async '시작 전과 통증'() {
    const page = await open('2026-12-25', '20:00');
    await start(page);
    check('시작 전에는 남은 날을 알린다', await text(page), /시작까지 3일/);
    check('시작 전에는 게이지가 떨어지지 않는다', await gaugeOf(page), 50);
    await shot(page, 'before-start', true);
    await at(page, '2026-12-28', '18:00', 'workout');
    await btn(page, '시작').click();
    await page.getByRole('button', { name: /^레그컬/ }).click();
    await btn(page, '통증').click();
    await btn(page, '날카로운 통증').click();
    const sheet = page.getByRole('dialog', { name: '레그컬 대신' });
    await sheet.waitFor();
    await page.keyboard.press('Escape');
    await settle('날카로운 통증이면 세트를 이어서 할 수 없다', async () => [await btn(page, '세트 완료').count(), await page.getByText('이 종목을 바로 멈추세요').count()], [0, 1]);
    await shot(page, 'pain');
    await btn(page, '다른 종목으로 바꾸기').click();
    await sheet.getByRole('button', { name: /^덤벨 루마니안/ }).click();
    await btn(page, '세트 완료').click();
    await btn(page, '운동 끝내기').click();
    await btn(page, '끝내고 저장').click();
    await page.getByText('마무리').waitFor();
    await settle('바꾼 뒤에도 원래 종목의 통증 기록이 남는다', async () => await text(page), /레그컬 · 통증[\s\S]*덤벨 루마니안 데드리프트/);
    await page.context().close();
  },

  async '구간을 한 주 늘리기'() {
    const page = await open('2026-12-28');
    await start(page);
    await go(page, 'roadmap');
    await btn(page, '날짜 바꾸기').first().click();
    await page.getByRole('group', { name: '구간 길이' }).getByRole('button').last().click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const road = await text(page);
    for (const range of ['27.3.1 ~ 27.3.14', '27.3.15 ~ 27.7.4', '27.7.5 ~ 27.7.11', '27.7.12 ~ 27.9.5', '27.9.6 ~ 27.9.12', '27.9.13 ~ 28.1.2', '28.1.3 ~ 28.2.27']) check(`뒤 구간이 한 주 밀린다: ${range}`, road.includes(range));
    await page.context().close();
  },

  async '식단'() {
    const page = await open('2026-12-28', '19:00');
    await start(page);
    await go(page, 'meals');
    await page.getByRole('button', { name: /^집밥/ }).click();
    await page.waitForTimeout(100);
    await settle('끼니는 탭 한 번으로 들어간다', async () => await page.getByTestId('protein-left').innerText(), '95g');
    check('저녁에 모자라면 채울 끼니를 하나 제안한다', await text(page), /95g 모자랍니다/);
    await btn(page, '직접 입력').click();
    await page.getByLabel('이름').fill('두부 한 모');
    await page.getByLabel('열량 (kcal)').fill('240');
    await page.getByLabel('단백질 (g)').fill('24');
    await btn(page, '추가하고 목록에도 저장').click();
    await page.waitForTimeout(100);
    await settle('직접 입력한 끼니가 더해진다', async () => await page.getByTestId('protein-left').innerText(), '71g');
    await shot(page, 'meals', true);
    await at(page, '2026-12-29', '19:00', 'meals');
    await btn(page, '어제 식사 복사').click();
    await page.waitForTimeout(100);
    await settle('어제 식사를 복사한다', async () => await page.getByTestId('protein-left').innerText(), '71g');
    await page.context().close();
  },

  async '피부와 사진'() {
    const page = await open('2026-12-30', '21:00');
    await start(page);
    const seen = [];
    for (const r of ['today', 'skin', 'meals', 'records', 'settings']) { await go(page, r); seen.push(await text(page)); }
    check('1단계에서는 비타민C와 나이아신아마이드가 어디에도 없다', /비타민|나이아신/.test(seen.join(' ')), false);
    await go(page, 'skin');
    await btn(page, '사진 찍기').click();
    for (const a of ['정면', '왼쪽', '오른쪽']) { await btn(page, `${a} 찍기`).waitFor(); await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0); await btn(page, `${a} 찍기`).click(); }
    await page.getByRole('dialog', { name: /사진 찍기/ }).waitFor({ state: 'detached' });
    await settle('사진 3장이 저장된다', async () => await page.locator('main figure img').count(), 3);
    await page.getByRole('checkbox', { name: '깊고 아픈 멍울이 있다' }).click();
    await btn(page, '저장').click();
    await page.getByText('피부과 진료 권장').waitFor();
    check('진료 조건을 체크하면 맨 위에 진료 권장이 고정된다', await text(page), /^[^\n]*\n+피부\n+피부과 진료 권장/);
    await shot(page, 'skin', true);
    await at(page, '2027-01-03', '10:00', 'skin');
    await btn(page, '사진 찍기').click();
    await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
    check('이전 사진을 겹쳐 보여준다', await page.getByText('2026-12-30 사진과 겹쳐').count(), 1);
    await shot(page, 'camera');
    for (const a of ['정면', '왼쪽', '오른쪽']) await btn(page, `${a} 찍기`).click();
    await go(page, 'records');
    await page.waitForTimeout(300);
    await settle('기록 탭에서 두 날짜를 나란히 비교한다', async () => await page.locator('main figure img').count(), 2);
    // 학기로 넘어가도 사진이 남는다
    await go(page, 'roadmap');
    for (let i = 0; i < 2; i++) { await btn(page, '지금 구간 끝내기').click(); await page.waitForTimeout(150); }
    await go(page, 'skin');
    await settle('구간을 넘겨도 사진이 남아 있다', async () => await page.locator('main figure img').count(), 3);
    await page.context().close();
  },

  async '기구'() {
    const page = await open('2026-12-28');
    for (const e of ['스미스머신', '이너타이·아웃타이', '레그컬']) await btn(page, e).click();
    await start(page);
    let all = '';
    const days = [];
    for (let i = 0; i < 6; i++) {
      await at(page, date.addDays('2026-12-28', i), '18:00', 'workout');
      await btn(page, '시작').waitFor();
      const t = await page.locator('main section').first().innerText();
      days.push(t.split('\n')[2]);
      all += t;
      await btn(page, '시작').click();
      await btn(page, '운동 끝내기').waitFor();
      await page.getByRole('button', { name: /^(세트 완료|수평까지 앉음, 완료)$/ }).click();
      await btn(page, '운동 끝내기').click();
      await btn(page, '끝내고 저장').click();
      await page.getByText('마무리').waitFor();
    }
    check('없는 기구의 종목이 한 주 내내 나오지 않는다', /스미스머신|이너타이|아웃타이|레그컬/.test(all), false);
    check('대체 종목이 들어간다', all, /덤벨 루마니안 데드리프트/);
    await page.context().close();
  },

  async '백업과 복원'() {
    const page = await seeded('2027-01-20', simulate({ until: '2027-01-20' }));
    await go(page, 'skin');
    await btn(page, '사진 찍기').click();
    for (const a of ['정면', '왼쪽', '오른쪽']) { await btn(page, `${a} 찍기`).waitFor(); await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0); await btn(page, `${a} 찍기`).click(); }
    await page.getByRole('dialog', { name: /사진 찍기/ }).waitFor({ state: 'detached' });
    await go(page, 'settings/backup');
    await btn(page, '사진 3장 내보내기 (ZIP)').waitFor();
    const save = async (name, file) => { const [d] = await Promise.all([page.waitForEvent('download'), btn(page, name).click()]); await d.saveAs(join(tmp, file)); return join(tmp, file); };
    const json = await save('기록 내보내기 (JSON)', 'a.json');
    const zip = await save('사진 3장 내보내기 (ZIP)', 'p.zip');
    await btn(page, '모두 지우기').click();
    const wipe = page.getByRole('dialog').getByRole('button', { name: '모두 지우기' });
    check('확인 문구 전에는 지울 수 없다', await wipe.isDisabled());
    await page.getByLabel('확인 문구').fill('삭제');
    await wipe.click();
    await btn(page, '계획 만들기').waitFor();
    check('지우면 첫 화면으로 돌아간다', await page.getByText('계획 만들기').count(), 1);
    await page.locator('input[type=file]').first().setInputFiles(json);
    await btn(page, '사진 0장 내보내기 (ZIP)').waitFor();
    await page.locator('input[type=file]').last().setInputFiles(zip);
    await btn(page, '사진 3장 내보내기 (ZIP)').waitFor();
    const again = await save('기록 내보내기 (JSON)', 'b.json');
    const [a, b] = await Promise.all([json, again].map(async (f) => JSON.parse(await readFile(f, 'utf8')).tables));
    a.settings[0].lastBackupAt = b.settings[0].lastBackupAt = '';
    check('내보내고 지운 뒤 불러오면 모든 기록이 같다', JSON.stringify(a) === JSON.stringify(b));
    check(`운동 ${a.workouts.length}회, 식사 ${a.meals.length}건이 들어 있다`, a.workouts.length > 15 && a.meals.length > 80);
    const ics = await readFile(await save('캘린더 파일 만들기', 'a.ics'), 'utf8');
    check('캘린더 파일에 아침, 운동, 저녁 알림이 있다', ['아침 피부 루틴', '운동 (겨울방학)', '저녁 피부 루틴', 'BEGIN:VALARM'].every((x) => ics.replaceAll('\r\n ', '').includes(x)));
    await shot(page, 'settings', true);
    await page.context().close();
  },

  async '오프라인'() {
    const page = await open('2026-12-28', '07:30', { serviceWorkers: 'allow' });
    await start(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
    await page.waitForFunction(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).length))).reduce((x, y) => x + y, 0) > 10);
    await page.context().setOffline(true);
    server.httpServer.closeAllConnections?.();
    await page.goto('about:blank');
    await page.goto(URL_);
    check('인터넷 없이 다시 열린다', await lead(page), '60kg 4×5');
    await page.getByRole('checkbox', { name: /아침 피부 루틴/ }).click();
    await go(page, 'meals');
    await page.getByRole('button', { name: /^집밥/ }).click();
    await page.waitForTimeout(200);
    await page.reload();
    await settle('오프라인에서 적은 식사가 남아 있다', async () => await page.getByTestId('protein-left').innerText(), '95g');
    await go(page, 'today');
    await settle('오프라인에서 체크한 루틴이 남아 있다', async () => await page.getByRole('checkbox', { name: /아침 피부 루틴/ }).getAttribute('aria-checked'), 'true');
    await page.context().close();
  },

  async '화면 폭과 다크 모드'() {
    const sim = simulate({ until: '2027-02-10' });
    for (const [name, options] of [['phone-dark', { colorScheme: 'dark' }], ['small', { viewport: { width: 320, height: 568 } }], ['pc', { viewport: { width: 1280, height: 800 } }]]) {
      const page = await open('2027-02-10', '19:00', options);
      const file = join(tmp, `${name}.json`);
      await writeFile(file, JSON.stringify(sim));
      await page.locator('input[type=file]').first().setInputFiles(file);
      await page.getByTestId('gauge').waitFor();
      const wide = [];
      const small = new Set();
      for (const r of ['today', 'workout', 'meals', 'skin', 'records', 'roadmap', 'settings', 'review/2027-02-08', 'month/2027-02', 'history']) {
        await go(page, r);
        await page.waitForTimeout(150);
        if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) wide.push(r);
        for (const x of await page.evaluate(() => [...document.querySelectorAll('button, a[href], [role=checkbox]')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height && (b.height < 47.5); }).map((e) => `${e.innerText.slice(0, 20)} ${Math.round(e.getBoundingClientRect().height)}px`))) small.add(`${r}: ${x}`);
        await shot(page, `${name}-${r.replace('/', '_')}`);
      }
      check(`${name}: 가로로 넘치는 화면이 없다`, wide, []);
      check(`${name}: 누르는 곳은 모두 48px 이상`, [...small], []);
      await page.context().close();
    }
  },
};

const only = process.argv.slice(2);
const queue = Object.keys(scenarios).filter((n) => !only.length || only.some((o) => n.includes(o)));
const worker = async () => {
  for (let name = queue.shift(); name; name = queue.shift()) {
    const lines = [`\n${name}`];
    await scope.run(lines, async () => {
      try {
        await scenarios[name]();
      } catch (e) {
        failed += 1;
        say(`✗ 중단  ${String(e.stack ?? e).split('\n').filter((l) => !/node_modules|node:/.test(l)).slice(0, 24).join('\n        ')}`);
      }
    });
    console.log(lines.join('\n'));
  }
};
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, worker));
console.log('');
check('화면 오류가 없다', problems.filter((p) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(p)), []);
await browser.close();
await lib.close();
await new Promise((ok) => server.httpServer.close(ok));
await rm(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed}건 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);

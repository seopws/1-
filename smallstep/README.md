# 스몰스텝 (SmallStep)

낯을 가리는 사람을 위한 대화 연습 웹앱(PWA)입니다. 밀당이나 공략 대신 스몰토크 근육, 경계 존중, 결과에 매달리지 않는 여유를 다룹니다.

React(Vite) + Tailwind CSS · Express · Turso(libSQL) · Google Gemini

## 폴더 구조

```text
smallstep/
├── package.json
├── .env.example
├── tsconfig.json              # 아래 두 설정을 묶는 편집기용 진입점
├── tsconfig.client.json
├── tsconfig.server.json
├── vite.config.ts
├── index.html                 # PWA·iOS 메타태그, Pretendard CDN
├── public/
│   ├── manifest.webmanifest
│   ├── sw.js                  # 앱 껍데기만 캐시, /api는 캐시하지 않음
│   └── icons/
├── shared/                    # 서버와 화면이 함께 쓰는 값
│   ├── constants.ts           # 상황, 성격, 감정 태그, 글자 수 제한
│   └── types.ts               # API 요청·응답 타입
├── server/
│   ├── index.ts               # 시작: DB 초기화 → 서버 실행
│   ├── app.ts                 # 보안 헤더, CORS, 라우터, 정적 파일
│   ├── env.ts                 # 환경변수
│   ├── app.test.ts            # API 통합 테스트
│   ├── db/
│   │   ├── index.ts           # Turso 연결, 스키마 생성
│   │   └── seed.ts            # 기본 미션 14개
│   ├── lib/                   # 날짜 계산, 에러 응답
│   ├── middleware/            # 익명 세션, 요청 제한
│   ├── routes/                # session, missions, roleplay, signals, polish, journals
│   └── services/
│       ├── gemini.ts          # 구조화 출력 호출, 파싱, 예비 모델 재시도
│       └── coach.ts           # 프롬프트, 응답 스키마, 일반 기준 폴백
└── src/
    ├── main.tsx
    ├── App.tsx                # 화면 틀, 5개 탭
    ├── index.css              # 디자인 토큰
    ├── lib/                   # API 호출, 세션 ID, 해시 라우터, 날짜 표시
    ├── hooks/                 # 요청 상태, 날짜 변경, iOS 키보드 대응
    ├── components/            # 공용 UI, 탭바, 설정, AI 이용 확인, 주간 계단
    └── pages/                 # Today, Practice(+Chat), Signal, Polish, Journal
```

## 로컬 실행

Node.js 22.12 이상, 24 이하가 필요합니다.

```bash
npm install
cp .env.example .env     # GEMINI_API_KEY만 채우면 됩니다
npm run dev              # http://localhost:5173
```

`TURSO_DATABASE_URL`을 비워 두면 `local.db` 파일을 씁니다. 키가 없어도 미션과 노트는 동작합니다.

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | 서버(3001)와 화면(5173)을 함께 실행 |
| `npm test` | API 통합 테스트 |
| `npm run typecheck` | 타입 검사 |
| `npm run build` / `npm start` | 운영 빌드 / 실행 |

## 배포

### 1. Turso

```bash
turso db create smallstep
turso db show smallstep --url        # TURSO_DATABASE_URL
turso db tokens create smallstep     # TURSO_AUTH_TOKEN
```

테이블과 미션 14개는 서버가 시작할 때 자동으로 만들어집니다.

### 2. Render (단일 배포, 권장)

GitHub 저장소를 연결해 **Web Service**를 만들고 아래처럼 입력합니다.

| 항목 | 값 |
| --- | --- |
| Root Directory | `smallstep` |
| Runtime | Node |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

| 환경변수 | 필수 | 값 |
| --- | --- | --- |
| `NODE_VERSION` | 권장 | `24` |
| `TURSO_DATABASE_URL` | 필수 | `libsql://…turso.io` |
| `TURSO_AUTH_TOKEN` | 필수 | Turso 토큰 |
| `GEMINI_API_KEY` | 필수 | Google AI Studio 키 |
| `GEMINI_MODEL` | 선택 | 기본 `gemini-3.8-flash` |
| `GEMINI_FALLBACK_MODEL` | 선택 | 기본 `gemini-3.5-flash-lite` |
| `CORS_ORIGINS` | 분리 배포만 | 프론트 주소 |
| `TRUST_PROXY_HOPS` | 선택 | 기본 3 (아래 설명) |

`PORT`와 `NODE_ENV`는 Render가 넣어 주므로 입력하지 않습니다.

### 3. 프론트와 백엔드를 나눌 때

- **백엔드**: 위 설정에 `CORS_ORIGINS=https://프론트주소`를 더합니다. 여러 개면 쉼표로 구분합니다.
- **프론트(Static Site)**: Root Directory `smallstep`, Build Command `npm ci --include=dev && npm run build:client`, Publish Directory `dist/client`, 환경변수 `VITE_API_BASE_URL=https://백엔드주소`. 이 값은 빌드할 때 번들에 들어가므로 바꾸면 다시 빌드해야 합니다.

### 4. 배포 직후 확인

- [ ] `/api/health`가 `{"ok":true,"ai":true}`를 돌려준다. `ai`가 `false`면 `GEMINI_API_KEY`가 비어 있다.
- [ ] 시그널 체크 결과에 “일반 기준” 안내가 붙지 않는다. 붙으면 로그에서 `Gemini … 실패`를 찾는다.
- [ ] iPhone Safari에서 홈 화면에 추가하고, 연습 화면에서 키보드가 올라와도 입력창이 보인다.
- [ ] 브라우저 개발자 도구에서 요청이 `/api`로만 가고 Gemini 키가 보이지 않는다.

## 알아 둘 동작

**기록 코드.** 가입이 없어 기기마다 만든 UUID가 곧 열쇠입니다. iOS는 Safari와 홈 화면 앱의 저장소가 분리되어 있어, 설치하면 새 기록으로 시작합니다. 설정의 “기록 옮기기”로 코드를 옮기면 이어집니다.

**AI가 실패했을 때.** 기본 모델이 실패하면 예비 모델로 한 번 더 시도합니다. 그래도 안 되면 시그널과 코치 피드백은 준비된 일반 기준을 표시와 함께 보여 주고 저장하지 않습니다. 상대의 답장과 멘트 다듬기는 지어낼 수 없으므로 다시 시도 버튼을 보여 줍니다.

**요청 제한.** AI 호출은 세션당 분당 12회, IP당 분당 60회입니다. `TRUST_PROXY_HOPS`가 실제 프록시 수보다 작으면 여러 사용자가 한 IP로 묶여 제한에 걸릴 수 있습니다. 그런 일이 생기면 값을 하나씩 올립니다.

**달성률.** 매일이 아니라 주 3회를 100%로 봅니다. 기준은 `shared/constants.ts`의 `WEEKLY_GOAL`입니다.

**미션 문구.** `server/db/seed.ts`를 고쳐 다시 배포하면 기존 DB에도 반영됩니다.

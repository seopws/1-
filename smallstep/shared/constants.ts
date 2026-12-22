/** 서버 검증과 화면 표시가 같은 목록을 쓰도록 한곳에 둔다. */

export const PERSONAS = [
  { id: 'calm', label: '담백하고 예의 바른 편', hint: '존댓말, 짧고 정중한 답' },
  { id: 'lively', label: '리액션이 좋은 편', hint: '잘 웃고 먼저 되묻기도 해요' },
  { id: 'busy', label: '바쁘고 무뚝뚝한 편', hint: '답이 짧지만 악의는 없어요' },
] as const;

export type PersonaId = (typeof PERSONAS)[number]['id'];

export interface Scenario {
  id: string;
  title: string;
  situation: string;
  /** 상대가 먼저 꺼내는 말. null이면 사용자가 먼저 시작한다. */
  openers: Record<PersonaId, string> | null;
}

export const SCENARIOS = [
  {
    id: 'classroom',
    title: '강의실 옆자리 첫 대화',
    situation:
      '수업 시작 5분 전이에요. 지난주에도 옆자리였던 사람이 노트북을 꺼내고 있어요. 먼저 짧게 말을 걸어 보세요.',
    openers: null,
  },
  {
    id: 'afterparty',
    title: '조모임·동아리 뒤풀이',
    situation: '자리를 옮기다 보니 처음 이야기해 보는 사람 옆에 앉게 됐어요. 상대가 먼저 말을 꺼냈어요.',
    openers: {
      calm: '안녕하세요. 저희 이렇게 얘기하는 건 처음이죠?',
      lively: '어, 안녕하세요! 아까 자기소개하실 때 봤어요. 여기 앉으세요.',
      busy: '아, 안녕하세요. 여기 자리 비었어요.',
    },
  },
  {
    id: 'meal',
    title: '밥 약속 가볍게 제안하기',
    situation: '몇 번 인사한 사이예요. 수업이 끝나고 같이 걸어 나오는데 점심시간이 막 시작됐어요.',
    openers: {
      calm: '오늘 수업 좀 길었네요. 벌써 점심시간이에요.',
      lively: '와, 드디어 끝났다. 저 아까부터 배고파서 집중이 안 됐어요.',
      busy: '끝났네요. 전 두 시에 또 수업이 있어서요.',
    },
  },
  {
    id: 'late_reply',
    title: '카톡 텀이 길어졌을 때 이어가기',
    situation: '사흘 전에 보낸 카톡에 방금 답이 왔어요. 왜 늦었는지 캐묻지 않고 이어 가 보세요.',
    openers: {
      calm: '답이 늦었네요. 이번 주에 과제가 좀 몰렸어요.',
      lively: '헉 저 이제 봤어요ㅠㅠ 잘 지내고 있었어요?',
      busy: '아 이제 봤네요. 좀 바빴어요',
    },
  },
  {
    id: 'rejection',
    title: '거절당했을 때 깔끔하게 반응하기',
    situation:
      '주말에 전시를 같이 보자고 했고, 상대가 답을 보냈어요. 설득하지 않고 편하게 마무리하는 연습이에요.',
    openers: {
      calm: '물어봐 줘서 고마워요. 그런데 둘이 보는 건 조금 부담스러울 것 같아요.',
      lively: '앗 고마워요! 근데 저는 지금처럼 편하게 지내는 게 좋을 것 같아요ㅎㅎ',
      busy: '주말은 어려울 것 같아요. 당분간 따로 시간 내기가 힘들어요.',
    },
  },
] as const satisfies readonly Scenario[];

export type ScenarioId = (typeof SCENARIOS)[number]['id'];

export const MOODS = [
  '편안했어요',
  '설렜어요',
  '긴장했어요',
  '뿌듯했어요',
  '어색했어요',
  '아쉬웠어요',
  '지쳤어요',
  '잘 모르겠어요',
] as const;

export type Mood = (typeof MOODS)[number];

export const POLISH_TONES = ['담백형', '친근형', '여유형'] as const;
export type PolishTone = (typeof POLISH_TONES)[number];

export const LIMITS = {
  nickname: 12,
  reflection: 120,
  roleplayMessage: 300,
  /** 한 연습에서 보낼 수 있는 최대 횟수. 넘기지 않고 끊는 것도 연습이다. */
  roleplayTurns: 15,
  signalMin: 5,
  signalMax: 3000,
  polishMin: 2,
  polishMax: 500,
  journalLine: 150,
} as const;

/** 매일이 아니라 일주일에 세 번을 100%로 본다. */
export const WEEKLY_GOAL = 3;

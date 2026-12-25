import { Bell, BookOpen, Dumbbell, HardDriveDownload, ListChecks, PersonStanding, Route, Target, User } from 'lucide-react';
import { lazy, Suspense, type ComponentType } from 'react';
import { Row, ScreenTitle, Section } from '@/components/ui';
import { go } from '@/state/router';
import { AlertsScreen } from './Alerts';
import { BackupScreen } from './Backup';
import { EvidenceScreen } from './Evidence';
import { GoalsScreen } from './Goals';
import { Roadmap } from './Roadmap';
import { EquipmentScreen, ProfileScreen, RoutinesScreen } from './Settings';

// 3D 라이브러리는 이 화면을 열 때만 받는다.
const ModelsScreen = lazy(() => import('./Models'));

const ITEMS: { id: string; title: string; sub: string; Icon: typeof User; screen: ComponentType }[] = [
  { id: 'roadmap', title: '로드맵', sub: '14개월 구간, 시험 주, 칼로리', Icon: Route, screen: Roadmap },
  { id: 'goals', title: '목표', sub: '방학 목표, 달성률, 측정 예상', Icon: Target, screen: GoalsScreen },
  { id: 'routines', title: '루틴', sub: '종목, 세트, 직접 추가', Icon: ListChecks, screen: RoutinesScreen },
  { id: 'equipment', title: '기구', sub: '보유 기구와 바 무게', Icon: Dumbbell, screen: EquipmentScreen },
  { id: 'profile', title: '내 정보', sub: '키, 체중, 알레르기, 복용 약', Icon: User, screen: ProfileScreen },
  { id: 'alerts', title: '알림', sub: '캘린더 알림, 휴식 타이머 소리', Icon: Bell, screen: AlertsScreen },
  { id: 'backup', title: '백업', sub: '기록과 사진 내보내기, 불러오기', Icon: HardDriveDownload, screen: BackupScreen },
  { id: 'model', title: '3D 모델', sub: '바꾸기, 추가, 출처', Icon: PersonStanding, screen: ModelsScreen },
  { id: 'evidence', title: '계산 근거', sub: '연구 링크, 계산식, 판정 기준', Icon: BookOpen, screen: EvidenceScreen },
];

export function Menu({ sub }: { sub?: string }) {
  const item = ITEMS.find((i) => i.id === sub);
  if (item) return <Suspense fallback={null}><item.screen /></Suspense>;
  return (
    <>
      <ScreenTitle title="메뉴" />
      <Section>
        {ITEMS.map(({ id, title, sub: s, Icon }) => <Row key={id} icon={<Icon size={22} className="text-sub" />} title={title} sub={s} onClick={() => { go(`menu/${id}`); window.scrollTo(0, 0); }} />)}
      </Section>
    </>
  );
}

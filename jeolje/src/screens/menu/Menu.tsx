import { Dumbbell, ListChecks, Route, User } from 'lucide-react';
import { type ComponentType } from 'react';
import { Row, ScreenTitle, Section } from '@/components/ui';
import { go } from '@/state/router';
import { Roadmap } from './Roadmap';
import { EquipmentScreen, ProfileScreen, RoutinesScreen } from './Settings';

const ITEMS: { id: string; title: string; sub: string; Icon: typeof User; screen: ComponentType }[] = [
  { id: 'roadmap', title: '로드맵', sub: '14개월 구간, 시험 주, 칼로리', Icon: Route, screen: Roadmap },
  { id: 'routines', title: '루틴', sub: '종목, 세트, 직접 추가', Icon: ListChecks, screen: RoutinesScreen },
  { id: 'equipment', title: '기구', sub: '보유 기구와 바 무게', Icon: Dumbbell, screen: EquipmentScreen },
  { id: 'profile', title: '내 정보', sub: '키, 체중, 알레르기, 복용 약', Icon: User, screen: ProfileScreen },
];

export function Menu({ sub }: { sub?: string }) {
  const item = ITEMS.find((i) => i.id === sub);
  if (item) return <item.screen />;
  return (
    <>
      <ScreenTitle title="메뉴" />
      <Section>
        {ITEMS.map(({ id, title, sub: s, Icon }) => <Row key={id} icon={<Icon size={22} className="text-sub" />} title={title} sub={s} onClick={() => { go(`menu/${id}`); window.scrollTo(0, 0); }} />)}
      </Section>
    </>
  );
}

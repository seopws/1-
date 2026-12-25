import { EllipsisVertical, Share, SquarePlus } from 'lucide-react';
import { Button } from '@/components/ui';

/** iPhone Safari 탭에서 열었을 때 먼저 보여준다. */
export function InstallGuide({ onContinue }: { onContinue: () => void }) {
  const steps = [
    { icon: <Share size={24} />, text: 'Safari 아래쪽의 공유 버튼을 누른다', sub: '버튼이 안 보이면 주소창 옆 더 보기 안에 있음' },
    { icon: <SquarePlus size={24} />, text: '‘홈 화면에 추가’를 고른다', sub: '이름은 ‘절제’ 그대로 두고 추가' },
    { icon: <EllipsisVertical size={24} className="rotate-90" />, text: '홈 화면의 ‘절제’ 아이콘으로 연다', sub: '주소창 없이 앱처럼 열리고 인터넷 없이도 기록됨' },
  ];
  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-[430px] flex-col px-6">
      <div className="flex-1 pt-10">
        <img src="/icons/icon-192.png" alt="" className="size-16 rounded-2xl border border-line" />
        <h1 className="mt-6 text-[28px] leading-snug font-bold">절제를 홈 화면에<br />추가하고 시작</h1>
        <ol className="mt-8">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-4 border-b border-line py-5 last:border-0">
              <span className="text-accent">{s.icon}</span>
              <span><span className="block font-semibold">{s.text}</span><span className="mt-1 block text-[15px] text-sub">{s.sub}</span></span>
            </li>
          ))}
        </ol>
      </div>
      <div className="pt-6">
        <p className="text-[15px] text-sub">
          주의사항: 브라우저 탭의 기록은 홈 화면 앱으로 옮겨지지 않고, 오래 열지 않으면 iPhone이 지울 수 있음. 브라우저로 쓴다면 백업을 자주 내보내야 함.
        </p>
        <Button variant="ghost" className="mt-3 w-full text-sub underline underline-offset-4" onClick={onContinue}>주의사항 확인 후 브라우저로 계속</Button>
      </div>
    </main>
  );
}

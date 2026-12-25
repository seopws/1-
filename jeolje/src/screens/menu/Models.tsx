import { Check, RotateCw, Trash2 } from 'lucide-react';
import { toast } from '@/components/toast';
import { Button, IconButton, Row, Section, SubHeader } from '@/components/ui';
import { UploadModel } from '@/screens/stats/BodyViewer';
import { DEFAULT_ID, deleteModel, patchModel, pickModel, useModels } from '@/state/model';
import { go } from '@/state/router';

/** 배포한 변환 모델의 저작자 표시. 문구를 바꾸지 않는다. */
export const MODEL_LICENSE = 'Z-Anatomy (CC BY-SA 4.0), BodyParts3D © DBCLS (CC BY-SA 2.1 JP), 부위별로 합치고 형태를 수정함';

export default function ModelsScreen() {
  const m = useModels();
  return (
    <>
      <SubHeader title="3D 모델" onBack={() => go('menu')} />
      {m && (
        <>
          <Section title="모델 고르기">
            {m.list.map((x) => {
              const on = x.id === m.active.id;
              return (
                <div key={x.id} className="flex items-center border-b border-line last:border-0">
                  <button type="button" role="radio" aria-checked={on} onClick={() => void pickModel(x.id)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 text-left active:opacity-60">
                    <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-accent bg-accent text-black' : 'border-sub'}`}>{on && <Check size={16} strokeWidth={3} />}</span>
                    <span className="min-w-0"><span className="block truncate font-semibold">{x.name}</span><span className="num block text-sm text-sub">{x.id === DEFAULT_ID ? '앱에 들어 있음' : `${(x.blob.size / 1e6).toFixed(1)}MB, 이 기기에만 저장`}</span></span>
                  </button>
                  {x.id !== DEFAULT_ID && <IconButton label={`${x.name} 삭제`} onClick={() => void deleteModel(x).then((undo) => toast(`${x.name} 삭제함`, undo))}><Trash2 size={20} /></IconButton>}
                </div>
              );
            })}
            {m.missing.map((x) => <Row key={x.id} title={x.name} sub="백업에서 설정만 돌아옴. 같은 이름의 파일을 다시 올리면 이어 씀" right={<IconButton label={`${x.name} 설정 삭제`} onClick={() => void deleteModel(x).then((undo) => toast('설정을 삭제함', undo))}><Trash2 size={18} /></IconButton>} />)}
          </Section>
          <Section title="방향과 부위">
            <Button className="w-full" onClick={() => void patchModel(m.active.id, { yawDeg: (m.active.yawDeg + 90) % 360 })}><RotateCw size={18} />90° 돌리기 (지금 {m.active.yawDeg}°)</Button>
            <Button className="mt-2 w-full" onClick={() => go('stats')}>통계에서 확인하고 부위 위치 고치기</Button>
          </Section>
          <Section title="모델 추가"><UploadModel /><p className="mt-3 text-sm text-sub">크기와 원점은 자동으로 맞춤. 몸 정면이 앞을 보지 않으면 90°씩 돌리기</p></Section>
          <Section title="출처와 라이선스">
            <p className="text-[15px]">{MODEL_LICENSE}</p>
            <ul className="mt-2 text-[15px]">
              {[['Z-Anatomy', 'https://github.com/Z-Anatomy/Models-of-human-anatomy'], ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'], ['CC BY-SA 2.1 JP', 'https://creativecommons.org/licenses/by-sa/2.1/jp/']].map(([t, u]) => <li key={u}><a href={u} target="_blank" rel="noreferrer" className="flex min-h-11 items-center text-sub underline underline-offset-4">{t}</a></li>)}
            </ul>
          </Section>
        </>
      )}
    </>
  );
}

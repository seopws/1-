import { ALL_EQUIPMENT, EQUIPMENT_KO } from '../domain/exercises';
import type { EquipmentId } from '../domain/types';
import { Toggle } from '../ui/kit';

export function EquipmentPicker({ value, onChange }: { value: EquipmentId[]; onChange: (v: EquipmentId[]) => void }) {
  return (
    <div>
      <p className="mb-3 text-sub">없는 기구를 끄면 그 종목은 대체 종목으로 바뀝니다.</p>
      <div className="flex flex-wrap gap-2">
        {ALL_EQUIPMENT.map((id) => (
          <Toggle key={id} on={value.includes(id)} onChange={(on) => onChange(on ? [...value, id] : value.filter((x) => x !== id))}>{EQUIPMENT_KO[id]}</Toggle>
        ))}
      </div>
    </div>
  );
}

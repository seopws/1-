import { useEffect } from 'react';
import { patchRow } from '@/db/storage';
import { addDays, isoLocal } from '@/domain/date';
import { avgWeight7, macrosFor, maintenanceFor } from '@/domain/nutrition';
import { phaseAt } from '@/domain/roadmap';
import { useApp } from './app';
import { bodyKgAt } from './derived';

/** 새 구간에 들어가면 그때 체중으로 유지 칼로리와 탄단지를 한 번만 다시 계산한다. */
export function usePhaseSnapshot() {
  const d = useApp();
  const phase = phaseAt(d.phases, d.today);
  useEffect(() => {
    if (!phase || phase.snapshotAt || phase.id === d.phases[0].id) return;
    const weights = new Map(d.daily.filter((x) => x.weightKg).map((x) => [x.date, x.weightKg!]));
    const kg = avgWeight7(weights, phase.startDate, addDays) ?? bodyKgAt(d, phase.startDate);
    void patchRow('phases', phase.id, (p) => {
      if (p.snapshotAt) return undefined;
      const maintenanceKcal = maintenanceFor(d.profile, kg, p.startDate, p.kind);
      const delta = p.nutrition[0]?.kcalDelta ?? 0;
      return { ...p, maintenanceKcal, ...macrosFor(maintenanceKcal + delta, kg, delta), snapshotAt: isoLocal() };
    });
  }, [phase, d]);
}

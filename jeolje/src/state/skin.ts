import { useMemo } from 'react';
import { patchSettings, upsertRow } from '@/db/storage';
import { isoLocal } from '@/domain/date';
import { EMERGENCY, safetyState, worseAfterCalm, type Stage } from '@/domain/skin';
import type { SkinLog } from '@/types';
import { useApp } from './app';

export const skinId = (date: string) => `skin-${date}`;
export const blankSkin = (date: string, stage: Stage): SkinLog => ({ id: skinId(date), date, stage, lesionCount: 0, oil: 0, sting: 0, itch: 0, shaved: false, dairy: false, whey: false, newProductIds: [], redFlags: [], updatedAt: '' });
export const patchSkin = (date: string, stage: Stage, base: Partial<SkinLog>, patch: Partial<SkinLog>) =>
  upsertRow('skinLogs', skinId(date), { ...blankSkin(date, stage), ...base }, (l) => ({ ...l, ...patch }));

export const flagPatch = (cur: string[], id: string, on: boolean): Partial<SkinLog> => {
  const redFlags = on ? [...new Set([...cur, id])] : cur.filter((x) => x !== id);
  return { redFlags, emergencyTriggered: redFlags.some((x) => EMERGENCY.some((e) => e.id === x)), ...(on ? { flaggedAt: isoLocal() } : {}) };
};
export const resolveFlags = () => patchSettings({ redFlagBannerDismissedAt: isoLocal() });

export function useSafety() {
  const { skinLogs, settings, today } = useApp();
  return useMemo(() => safetyState(skinLogs, settings.redFlagBannerDismissedAt, worseAfterCalm(settings.skinStage, skinLogs, today), today), [skinLogs, settings, today]);
}

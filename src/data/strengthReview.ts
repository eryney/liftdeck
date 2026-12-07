import type { WorkoutTemplate } from '../types';
import { TPL_FA, TPL_FB } from './fullBodyPlan';

export const STRENGTH_REVIEW_MARKER = 'strength-hypertrophy-v1';

/** Update known bundled slots once. Keep custom prescriptions and all session snapshots. */
export function updateStrengthTemplate(template: WorkoutTemplate): WorkoutTemplate {
  if (![TPL_FA, TPL_FB].includes(template.id) || template.archived) return template;
  const prefix = template.id === TPL_FA ? 'fa' : 'fb';
  const exercises = template.exercises.map((slot) => {
    if (slot.lockVariation) return slot;
    if (slot.id === `${prefix}_8_arch-raise` && slot.exerciseId === 'arch-raise') {
      return { ...slot, exerciseId: 'single-leg-calf-raise', startWeight: 0,
        ...(slot.repMin === 12 && slot.repMax === 15 ? { repMax: 20 } : {}) };
    }
    if (slot.id === 'fb_2_chair-dip' && ['chair-dip', 'bench-dip', 'bench-dip-elevated'].includes(slot.exerciseId)) {
      return { ...slot, exerciseId: 'band-shoulder-press', startWeight: 0, increment: 0,
        ...(slot.repMin === 5 && slot.repMax === 8 ? { repMin: 8, repMax: 15 } : {}) };
    }
    return slot;
  });
  return { ...template, exercises,
    ...(template.subtitle === 'Chin-up + lunge · dip + curl · row + push-up' && exercises.some((e) => e.id === 'fb_2_chair-dip' && e.exerciseId === 'band-shoulder-press')
      ? { subtitle: 'Chin-up + lunge · press + curl · row + push-up' } : {}),
  };
}

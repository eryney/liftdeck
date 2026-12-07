import type { Exercise, WorkoutSession } from '../types';
import { newId } from '../lib/ids';

export const BODYWEIGHT_BANDS_MARKER = 'bodyweight-bands-no-added-load-v1';

/** Keep imported bodyweight and band exercises inside the supported resistance methods. */
export function bodyweightBandsExercise(ex: Exercise): Exercise {
  if (ex.equipment !== 'bodyweight' && ex.equipment !== 'band') return ex;
  const assistance = ex.progressionId === 'pull' || ex.progressionId === 'chin';
  const bandResistance = ex.equipment === 'band' && !assistance;
  return { ...ex, bandResistance: bandResistance || undefined, repsOnly: !bandResistance || undefined };
}

/** Keep all performed sets intact; future sets use bodyweight or unquantified band resistance. */
export function bodyweightBandsSession(session: WorkoutSession, exercises: Exercise[]): WorkoutSession {
  if (session.status !== 'active') return session;
  const byId = new Map(exercises.map((e) => [e.id, bodyweightBandsExercise(e)]));
  return { ...session, exercises: session.exercises.flatMap((es) => {
    const ex = byId.get(es.exerciseId);
    if (!ex || (!ex.repsOnly && !ex.bandResistance) || es.skippedReason) return [es];
    const logged = es.sets.slice(0, es.targetSets).filter((set) => set.reps != null).length;
    if (es.sets.some((set) => set.reps != null && set.weight > 0)) {
      const remaining = es.targetSets - logged;
      if (remaining <= 0) return [es];
      return [
        { ...es, skippedReason: 'Remaining work uses bodyweight or bands. Previously logged sets are preserved.' },
        { ...es, id: newId('es'), repsOnly: ex.repsOnly, bandResistance: ex.bandResistance,
          increment: 0, suggestedWeight: 0, weight: 0, targetSets: remaining, partialExposure: true,
          targetReps: Array.from({ length: remaining }, () => es.repMin),
          sets: Array.from({ length: remaining }, () => ({ reps: null, weight: 0 })),
        },
      ];
    }
    return [{ ...es, repsOnly: ex.repsOnly, bandResistance: ex.bandResistance,
      increment: 0, suggestedWeight: 0, weight: 0,
      targetReps: es.targetReps?.map((reps, i) => es.weight > 0 && es.sets[i]?.reps == null ? es.repMin : reps),
      sets: es.sets.map((set) => set.reps == null ? { ...set, weight: 0 } : set),
    }];
  }) };
}

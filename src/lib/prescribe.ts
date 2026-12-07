import type { ExerciseSession } from '../types';
import { prescribedSets } from './progression';

/** Prescribe one consistent working-set target. Increase only after every set meets its goal. */

export function repStep(timed?: boolean): number {
  return timed ? 5 : 1;
}

export interface PrescribeInput {
  sets: number;
  repMin: number;
  repMax: number;
  timed?: boolean;
  /** last completed exposure on THIS rung and load, if any */
  last?: Pick<ExerciseSession, 'sets' | 'targetSets' | 'targetReps' | 'repMin' | 'deload' | 'partialExposure'> | null;
}

export function prescribeReps({ sets, repMin, repMax, timed, last }: PrescribeInput): number[] {
  const step = repStep(timed);
  const clamp = (n: number) => Math.min(repMax, Math.max(repMin, n));
  if (!last || last.partialExposure) return Array.from({ length: sets }, () => repMin);
  // after a deload the climb restarts one step above the floor, whatever was actually done that day
  if (last.deload) return Array.from({ length: sets }, () => clamp(repMin + step));
  const work = prescribedSets(last as ExerciseSession);
  const goals = work.map((_, i) => last.targetReps?.[i] ?? last.repMin ?? repMin);
  const complete = work.length === last.targetSets && work.every((s) => s.reps != null);
  const allHit = complete && work.every((s, i) => s.reps! >= goals[i]);
  // Older sessions may have uneven targets. Use the lowest prescribed target so a single
  // overperformed set doesn't inflate the whole workout. Preserve the original logged reps.
  const previous = last.targetReps?.length
    ? Math.min(...last.targetReps.slice(0, last.targetSets))
    : complete ? Math.min(...work.map((s) => s.reps!)) : repMin;
  const target = clamp(clamp(previous) + (allHit ? step : 0));
  return Array.from({ length: sets }, () => target);
}

/** True when every prescribed, logged set met its target. */
export function hitAllTargets(es: Pick<ExerciseSession, 'sets' | 'targetSets' | 'targetReps'>): boolean {
  if (!es.targetReps) return false;
  const p = es.sets.slice(0, es.targetSets);
  return p.length === es.targetSets && p.length > 0 && p.every((s, i) => s.reps != null && s.reps >= (es.targetReps?.[i] ?? Infinity));
}

export function fmtTargets(targets: number[] | undefined, timed?: boolean): string {
  if (!targets?.length) return '';
  return targets.map((t) => (timed ? `${t}s` : String(t))).join(' · ');
}

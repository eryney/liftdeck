import type { Exercise } from '../types';

/**
 * Progression chains: ordered ladders of bodyweight variations for one movement pattern.
 * The exercises carry `progressionId` + `level`; this file names the chains and says what they
 * train. A chain is the unit of progressive overload for bodyweight training: when the rep ceiling
 * is hit on every prescribed set, the next session moves one rung up. At the top rung, overload
 * comes from band tension, pauses, or controlled eccentrics.
 */
export interface Progression {
  id: string;
  name: string;
  /** movement pattern label shown in the UI */
  pattern: string;
  /** what the chain trains, for the overview */
  muscles: string;
  /** what to do once the last rung is at the rep ceiling */
  topNote: string;
  /** chains that need a bar you can get above (not a doorway bar) */
  needsClearance?: boolean;
}

export const PROGRESSIONS: Progression[] = [
  { id: 'pull', name: 'Pull-up', pattern: 'Vertical pull', muscles: 'lats · upper back · biceps · grip', topNote: 'Build clean reps within your range, then add a brief pause at the top.' },
  { id: 'chin', name: 'Chin-up', pattern: 'Vertical pull · underhand', muscles: 'lats · biceps · forearms', topNote: 'Build clean reps within your range, then add a brief pause at the top.' },
  { id: 'muscleup', name: 'Muscle-up', pattern: 'Explosive pull', muscles: 'lats · upper back · triceps', topNote: 'Build clean, controlled reps. Stop the set when pulling speed or technique drops.', needsClearance: true },
  { id: 'bandrow', name: 'Band row', pattern: 'Horizontal pull', muscles: 'mid-back · rear delts · biceps', topNote: 'Use a stronger band when every set reaches the ceiling. Log the reps you complete; keep band and grip consistent between sessions.' },
  { id: 'row', name: 'Row', pattern: 'Horizontal pull', muscles: 'mid-back · rear delts · biceps', topNote: 'Add a 2-s pause at the top, or use a harder band row variation.' },
  { id: 'frontlever', name: 'Front lever', pattern: 'Straight-arm pull · hold', muscles: 'lats · core · scapular depressors', topNote: 'Longer holds, then front lever raises and pulls.' },
  { id: 'planche', name: 'Planche', pattern: 'Straight-arm push · hold', muscles: 'front delts · biceps tendon · core', topNote: 'Longer holds, then planche push-ups.' },
  { id: 'push', name: 'Push-up', pattern: 'Horizontal push', muscles: 'chest · front delts · triceps', topNote: 'Add a 2-s pause at the bottom, or choose band-resisted push-ups.' },
  { id: 'vpush', name: 'Handstand push-up', pattern: 'Vertical push', muscles: 'shoulders · triceps · upper chest', topNote: 'Deeper deficit, or a 2-s pause at the bottom.' },
  { id: 'dip', name: 'Dip', pattern: 'Dip', muscles: 'chest · triceps · front delts', topNote: 'Pause at the bottom or lower under control for 3–4 s.' },
  { id: 'squat', name: 'Squat', pattern: 'Single-leg squat', muscles: 'quads · glutes · balance', topNote: 'Add a 2-s pause at the bottom, or choose band front squats with a stronger band.' },
  { id: 'lunge', name: 'Lunge', pattern: 'Split-stance knee', muscles: 'quads · glutes · adductors', topNote: 'Use a deeper controlled range or a 2-s pause at the bottom.' },
  { id: 'hinge', name: 'Nordic', pattern: 'Knee flexion', muscles: 'hamstrings · glutes', topNote: 'Use a controlled descent and reduce assistance as your strength allows.' },
  { id: 'rdl', name: 'Romanian deadlift', pattern: 'Hip hinge', muscles: 'hamstrings · glutes · spinal erectors', topNote: 'Use a stronger band when every set reaches the ceiling on both legs. Keep fingertip support if it helps you load the working leg. A supported stance is a useful long-term option.' },
  { id: 'glute', name: 'Hip thrust', pattern: 'Hip extension', muscles: 'glutes · hamstrings', topNote: 'Hold the top for 2 s and use the full controlled range on each leg.' },
  { id: 'calf', name: 'Calf', pattern: 'Ankle', muscles: 'calves', topNote: 'Pause for 3 s at the bottom stretch and rise through the full range.' },
  { id: 'hangcore', name: 'Hanging core', pattern: 'Hip flexion', muscles: 'abs · hip flexors · grip', topNote: 'Use controlled 3–4-s lowers through the full range.' },
  { id: 'lsit', name: 'L-sit', pattern: 'Compression · hold', muscles: 'abs · hip flexors · triceps', topNote: 'Longer holds, then V-sit presses.' },
  { id: 'side', name: 'Side plank', pattern: 'Lateral core · hold', muscles: 'obliques · adductors', topNote: 'Add hip dips or a slow leg lift during the hold.' },
  { id: 'dragon', name: 'Dragon flag', pattern: 'Anterior core', muscles: 'abs · hip flexors · lats', topNote: 'Slow 5-s lowers, or single-leg dragon flags.' },
];

export function progressionById(id: string | undefined): Progression | undefined {
  return id ? PROGRESSIONS.find((p) => p.id === id) : undefined;
}

/** Ordered rungs of a chain from any exercise list (library + custom). */
export function chainLevels(exercises: Exercise[], progressionId: string): Exercise[] {
  return exercises.filter((e) => e.progressionId === progressionId).sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
}

/** The chain an exercise belongs to, as ordered rungs; empty when it is not in a chain. */
export function chainFor(exercises: Exercise[], exerciseId: string): Exercise[] {
  const ex = exercises.find((e) => e.id === exerciseId);
  if (!ex?.progressionId) return [];
  return chainLevels(exercises, ex.progressionId);
}

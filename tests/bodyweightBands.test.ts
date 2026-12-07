import { describe, expect, it } from 'vitest';
import { EXERCISE_LIBRARY } from '../src/data/exercises';
import { bodyweightBandsSession } from '../src/data/bodyweightBands';
import { Store } from '../src/store/store';
import { assess, lastPerformance } from '../src/lib/progression';
import { prescribeReps } from '../src/lib/prescribe';
import { resolveVariation } from '../src/lib/variation';
import type { WorkoutSession } from '../src/types';

function fixture() {
  const s = new Store();
  s.state.exercises = EXERCISE_LIBRARY;
  s.state.templates = [{ id: 'all', name: 'All supported exercises', exercises: EXERCISE_LIBRARY.map((e) => ({
    id: `slot_${e.id}`, exerciseId: e.id, sets: 3, repMin: e.timed ? 20 : 8, repMax: e.timed ? 40 : 15,
    restSec: 90, startWeight: 25, increment: 5,
  })) }];
  return s;
}

describe('bodyweight and bands only', () => {
  it('never prescribes added pounds for any library exercise, even with legacy weighted templates', () => {
    const s = fixture();
    for (const ex of EXERCISE_LIBRARY) {
      expect(['bodyweight', 'band']).toContain(ex.equipment);
      expect(ex.bandResistance || ex.repsOnly, ex.id).toBe(true);
    }
    for (const ex of s.previewWorkout('all')) {
      expect(ex, ex.name).toMatchObject({ weight: 0, suggestedWeight: 0, increment: 0 });
      expect(ex.sets.every((set) => set.weight === 0)).toBe(true);
    }
  });

  it('preserves weighted history and splits remaining active work without earning progression', () => {
    const s = fixture();
    const push = s.previewWorkout('all').find((e) => e.exerciseId === 'push-up')!;
    const active: WorkoutSession = { id: 'old', date: '2026-12-06', name: 'Old workout', status: 'active', startedAt: 1,
      exercises: [{ ...push, repsOnly: undefined, weight: 10, increment: 5, suggestedWeight: 10,
        sets: [{ reps: 15, weight: 10 }, { reps: null, weight: 10 }, { reps: null, weight: 10 }],
      }],
    };
    const completed = { ...active, status: 'completed' as const };
    expect(bodyweightBandsSession(completed, EXERCISE_LIBRARY)).toBe(completed);
    const updated = bodyweightBandsSession(active, EXERCISE_LIBRARY);
    expect(updated.exercises).toHaveLength(2);
    expect(updated.exercises[0]).toMatchObject(active.exercises[0]);
    const remaining = updated.exercises[1];
    expect(remaining).toMatchObject({ weight: 0, increment: 0, targetSets: 2, targetReps: [8, 8], partialExposure: true });
    remaining.sets = remaining.sets.map((set) => ({ ...set, reps: 15 }));
    updated.status = 'completed';
    expect(assess(remaining)).toBe('incomplete');
    expect(lastPerformance([updated], 'push-up')?.es.id).toBe(remaining.id);
    expect(resolveVariation([updated], EXERCISE_LIBRARY, { exerciseId: 'push-up' })?.exerciseId).toBe('push-up');
    expect(prescribeReps({ sets: 3, repMin: 8, repMax: 15, last: remaining })).toEqual([8, 8, 8]);
  });

  it('clears old weight targets on wholly unlogged active work', () => {
    const s = fixture();
    const ex = s.previewWorkout('all')[0];
    const active: WorkoutSession = { id: 'unlogged', date: '2026-12-06', name: 'Old workout', status: 'active', startedAt: 1,
      exercises: [{ ...ex, repsOnly: undefined, weight: 10, increment: 5, suggestedWeight: 10,
        sets: ex.sets.map((set) => ({ ...set, weight: 10 })), targetReps: [12, 12, 12] }],
    };
    const updated = bodyweightBandsSession(active, EXERCISE_LIBRARY).exercises[0];
    expect(updated).toMatchObject({ repsOnly: true, weight: 0, increment: 0, targetReps: [8, 8, 8] });
    expect(updated.sets.every((set) => set.weight === 0)).toBe(true);
  });
});

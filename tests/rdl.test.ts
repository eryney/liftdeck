import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../src/store/store';
import { closeDB, put } from '../src/lib/db';
import { TPL_FA } from '../src/data/fullBodyPlan';
import { buildBackup, parseBackup } from '../src/lib/backup';

const tick = () => new Promise((r) => setTimeout(r, 0));
const bilateral = 'band-romanian-deadlift';
const kickstand = 'band-kickstand-romanian-deadlift';
const single = 'band-single-leg-romanian-deadlift';
const rdl = (s: Store) => s.previewWorkout(TPL_FA).find((e) => e.progressionId === 'rdl')!;

beforeEach(async () => {
  await closeDB();
  await new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase('liftdeck');
    r.onsuccess = () => resolve(); r.onerror = () => reject(r.error);
  });
});
afterEach(closeDB);

function logRdl(s: Store, reps: (number | null)[], deload = false) {
  const id = s.startWorkout(TPL_FA);
  const ex = s.activeSession()!.exercises.find((e) => e.progressionId === 'rdl')!;
  if (deload) s.setDeload(id, ex.id, true);
  reps.forEach((r, i) => s.logSet(id, ex.id, i, r));
  s.finishWorkout(id);
  return ex;
}

describe('Romanian deadlift progression', () => {
  it('advances through both unilateral rungs, resets targets, and never invents band pounds', async () => {
    const s = new Store(); await s.init();
    expect(rdl(s)).toMatchObject({ exerciseId: bilateral, targetReps: [8, 8, 8], level: 0, levelCount: 3 });
    logRdl(s, [15, 15, 15]);
    expect(rdl(s)).toMatchObject({ exerciseId: kickstand, perSide: true, variationBasis: 'advance', targetReps: [8, 8, 8] });
    logRdl(s, [15, 15, 15]);
    expect(rdl(s)).toMatchObject({ exerciseId: single, perSide: true, targetReps: [8, 8, 8] });
    for (let i = 0; i < 3; i++) logRdl(s, [15, 15, 15]);
    expect(rdl(s)).toMatchObject({ exerciseId: single, variationBasis: 'top', weight: 0, increment: 0 });
    expect(rdl(s).targetReps!.every((r) => r <= 15)).toBe(true);
    await tick();
  });

  it('holds after incomplete work, a missed ceiling, or a deload', async () => {
    const s = new Store(); await s.init();
    for (const reps of [[15, 15, null], [15, 15, 14]]) {
      logRdl(s, reps);
      expect(rdl(s).exerciseId).toBe(bilateral);
    }
    logRdl(s, [15, 15, 15], true);
    expect(rdl(s)).toMatchObject({ exerciseId: bilateral, targetReps: [9, 9, 9] });
    await tick();
  });

  it('supports manual stepping and keeps unilateral progress through reload and backup restore', async () => {
    const s = new Store(); await s.init();
    const id = s.startWorkout(TPL_FA);
    const esId = s.activeSession()!.exercises.find((e) => e.exerciseId === bilateral)!.id;
    s.shiftVariation(id, esId, 1); s.shiftVariation(id, esId, 1);
    expect(s.activeSession()!.exercises.find((e) => e.id === esId)).toMatchObject({ exerciseId: single, perSide: true, weight: 0, targetReps: [8, 8, 8] });
    s.shiftVariation(id, esId, -1);
    [0, 1, 2].forEach((i) => s.logSet(id, esId, i, 10));
    s.finishWorkout(id);
    await tick();
    const again = new Store(); await again.init();
    expect(rdl(again)).toMatchObject({ exerciseId: kickstand, targetReps: [9, 9, 9] });
    await again.importBackup(parseBackup(JSON.stringify(buildBackup(again.exportShape()))));
    expect(rdl(again)).toMatchObject({ exerciseId: kickstand, perSide: true, targetReps: [9, 9, 9] });
  });

  it('uses pre-chain RDL history after a library upgrade without rewriting that history', async () => {
    const s = new Store(); await s.init();
    logRdl(s, [15, 15, 15]);
    await tick();
    const old = structuredClone(s.state.sessions[0]);
    const ex = old.exercises.find((e) => e.exerciseId === bilateral)!;
    delete ex.progressionId; delete ex.level; delete ex.levelCount; delete ex.variationBasis;
    await put('sessions', old);
    const legacyExercise = { ...s.exerciseById(bilateral)! };
    delete legacyExercise.progressionId; delete legacyExercise.level;
    await put('exercises', legacyExercise);
    const upgraded = new Store(); await upgraded.init();
    expect(upgraded.state.sessions[0]).toEqual(old);
    expect(rdl(upgraded)).toMatchObject({ exerciseId: kickstand, targetReps: [8, 8, 8] });
  });
});

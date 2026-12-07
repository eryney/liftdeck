import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { updateStrengthTemplate, STRENGTH_REVIEW_MARKER } from '../src/data/strengthReview';
import { FULL_BODY_TEMPLATES, TPL_FA, TPL_FB } from '../src/data/fullBodyPlan';
import { Store } from '../src/store/store';
import { closeDB, put } from '../src/lib/db';

const tick = () => new Promise((r) => setTimeout(r, 0));
function oldB() {
  const t = structuredClone(FULL_BODY_TEMPLATES.find((t) => t.id === TPL_FB)!);
  t.exercises[2] = { ...t.exercises[2], id: 'fb_2_chair-dip', exerciseId: 'bench-dip-elevated', repMin: 5, repMax: 8, increment: 5 };
  t.exercises[8] = { ...t.exercises[8], id: 'fb_8_arch-raise', exerciseId: 'arch-raise', repMax: 15 };
  return t;
}

beforeEach(async () => {
  await closeDB();
  await new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase('liftdeck');
    r.onsuccess = () => resolve(); r.onerror = () => reject(r.error);
  });
});
afterEach(closeDB);

describe('strength program upgrade', () => {
  it('keeps slot identity, custom volume, rest, locks, and substituted exercises', () => {
    const old = oldB();
    old.exercises[2].sets = 4; old.exercises[2].restSec = 120;
    const next = updateStrengthTemplate(old);
    expect(next.exercises[2]).toMatchObject({ id: 'fb_2_chair-dip', exerciseId: 'band-shoulder-press', sets: 4, restSec: 120, repMin: 8, repMax: 15, increment: 0 });
    expect(next.exercises[8]).toMatchObject({ id: 'fb_8_arch-raise', exerciseId: 'single-leg-calf-raise', repMin: 12, repMax: 20 });
    old.exercises[2].lockVariation = true;
    old.exercises[8].exerciseId = 'prone-y-raise';
    expect(updateStrengthTemplate(old)).toEqual(old);
    expect(updateStrengthTemplate({ ...oldB(), id: 'custom' })).toEqual({ ...oldB(), id: 'custom' });
    expect(updateStrengthTemplate({ ...oldB(), archived: true })).toEqual({ ...oldB(), archived: true });
  });

  it('migrates once and preserves completed and active session snapshots', async () => {
    const s = new Store(); await s.init();
    s.saveTemplate(oldB());
    const completed = s.startWorkout(TPL_FB);
    s.logSet(completed, s.activeSession()!.exercises[0].id, 0, 6);
    s.finishWorkout(completed);
    s.startWorkout(TPL_FA);
    await tick();
    const snapshots = structuredClone(s.state.sessions);
    await put('settings', { ...s.state.settings, seedMarkers: s.state.settings.seedMarkers!.filter((m) => m !== STRENGTH_REVIEW_MARKER) });
    const upgraded = new Store(); await upgraded.init();
    expect(upgraded.templateById(TPL_FB)!.exercises[2].exerciseId).toBe('band-shoulder-press');
    expect(upgraded.state.sessions).toEqual(snapshots);
    upgraded.saveTemplate(oldB()); await tick();
    const again = new Store(); await again.init();
    expect(again.templateById(TPL_FB)!.exercises[2].exerciseId).toBe('bench-dip-elevated');
    expect(again.state.sessions).toEqual(snapshots);
  });
});

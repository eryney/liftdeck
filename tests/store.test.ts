import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../src/store/store';
import { bulkPut, closeDB, getDB, loadAll, put } from '../src/lib/db';
import { BAND_ROWS_MARKER, PLAN_ID, SEED_MARKER, SEED_PLAN, SEED_TEMPLATES, SPLIT_TEMPLATES, TPL_LA, TPL_UA, TPL_UB } from '../src/data/seedPlan';
import { EXERCISE_LIBRARY } from '../src/data/exercises';
import { v3Backup } from './backup.test';
import { buildBackup, parseBackup } from '../src/lib/backup';
import { detectStall } from '../src/lib/stall';
import { applyCalibration } from '../src/lib/calibrate';
import { FULL_BODY_MARKER, TPL_FA, TPL_FB } from '../src/data/fullBodyPlan';
import { HOME_SETUP_MARKER } from '../src/data/homeSetup';
import { SCHEMA_VERSION } from '../src/types';

async function wipe() {
  await closeDB();
  await new Promise<void>((res, rej) => {
    const r = indexedDB.deleteDatabase('liftdeck');
    r.onsuccess = () => res();
    r.onerror = () => rej(r.error);
    r.onblocked = () => res();
  });
}

/** Write a realistic v3 install straight into IndexedDB (as the previous app left it). */
async function seedV3(overrides: { activePlanId?: string | null } = {}) {
  await getDB();
  const b = v3Backup();
  await bulkPut('exercises', b.exercises);
  await bulkPut('templates', b.templates);
  await bulkPut('plans', b.plans);
  await bulkPut('sessions', b.sessions);
  await bulkPut('boxing', b.boxing);
  await bulkPut('measurements', b.measurements);
  await put('settings', { ...b.settings, ...(overrides.activePlanId !== undefined ? { activePlanId: overrides.activePlanId } : {}) });
  return b;
}

const tick = () => new Promise((r) => setTimeout(r, 0));
// Keep the legacy layout as an explicit fixture for progression-engine regression tests.
async function initSplitFixture(s: Store) {
  await s.init();
  for (const template of SPLIT_TEMPLATES) s.saveTemplate(structuredClone(template));
  await tick();
}
const sessionOf = (s: Store, id: string) => s.state.sessions.find((x) => x.id === id)!;

beforeEach(wipe);
afterEach(async () => {
  await closeDB();
});

describe('fresh install', () => {
  it('seeds the library and the program exactly once', async () => {
    const s = new Store();
    await s.init();
    expect(s.state.plans.map((p) => p.id)).toEqual([PLAN_ID]);
    expect(s.state.templates).toHaveLength(SEED_TEMPLATES.length);
    expect(s.state.exercises).toHaveLength(EXERCISE_LIBRARY.length);
    expect(s.state.exercises.find((e) => e.id === 'pull-up')).toMatchObject({ progressionId: 'pull', level: 3 });
    expect(s.state.exercises.find((e) => e.id === 'tuck-front-lever')).toMatchObject({ progressionId: 'frontlever', timed: true });
    expect(s.state.settings).toMatchObject({ schemaVersion: SCHEMA_VERSION, onboarded: false, seedMarkers: [SEED_MARKER, BAND_ROWS_MARKER, HOME_SETUP_MARKER, FULL_BODY_MARKER, 'steady-targets-v1', 'strength-hypertrophy-v1', 'bodyweight-bands-no-added-load-v1'] });
    const s2 = new Store();
    await s2.init();
    expect(s2.state.plans).toHaveLength(1);
    expect(s2.state.templates).toHaveLength(SEED_TEMPLATES.length);
    s2.completeOnboarding(PLAN_ID);
    expect(s2.activePlan()?.id).toBe(PLAN_ID);
  });

  it('calibration rewrites starting rungs on the seeded templates', async () => {
    const s = new Store();
    await s.init();
    for (const t of applyCalibration(s.state.templates, { pull: '0', push: '0-4', squat: 'squats', bands: false })) s.saveTemplate(t);
    const id = s.startWorkout(TPL_FA, '2026-09-01');
    expect(sessionOf(s, id).exercises[0]).toMatchObject({ exerciseId: 'negative-pull-up', variationBasis: 'start', level: 1 });
    expect(sessionOf(s, id).exercises[5]).toMatchObject({ exerciseId: 'incline-push-up', level: 0 });
  });
});

describe('upgrading a v3 install', () => {
  it('keeps history and measurements, resyncs the library, swaps the legacy program for the new one, and activates it', async () => {
    const raw = await seedV3();
    const s = new Store();
    await s.init();
    expect(s.state.sessions).toEqual(raw.sessions);
    expect(s.state.measurements).toEqual(raw.measurements);
    // library: gym rows and retired rungs gone, library rows refreshed, custom rows untouched
    expect(s.state.exercises.some((e) => e.id === 'db-bench-press')).toBe(false);
    expect(s.state.exercises.some((e) => e.id === 'mike-tyson-push-up')).toBe(false);
    expect(s.state.exercises.find((e) => e.id === 'pull-up')).toEqual(EXERCISE_LIBRARY.find((e) => e.id === 'pull-up'));
    expect(s.state.exercises.find((e) => e.id === 'ex_custom')).toMatchObject({ name: 'Towel Row', custom: true });
    expect(s.state.exercises.filter((e) => !e.custom)).toHaveLength(EXERCISE_LIBRARY.length);
    // plans: fixed plan and legacy flex plans removed, program added and active
    expect(s.state.plans.map((p) => p.id)).toEqual([PLAN_ID]);
    expect(s.state.templates.map((t) => t.id).sort()).toEqual(SEED_TEMPLATES.map((t) => t.id).sort());
    expect(s.state.settings).toMatchObject({ activePlanId: PLAN_ID, schemaVersion: SCHEMA_VERSION, onboarded: true, startDate: '2026-10-10' });
    expect(s.state.settings.seedMarkers).toContain(SEED_MARKER);
    // the pull-up chain picks up from the old history: 6,5,5 hit the floor targets → 7,6,6 next
    const id = s.startWorkout(TPL_FA, '2026-10-25');
    expect(sessionOf(s, id).exercises[0]).toMatchObject({ exerciseId: 'pull-up', variationBasis: 'hold', targetReps: [6, 6, 6] });
    // the retired rung's exposure is simply not part of the push chain any more
    expect(sessionOf(s, id).exercises[5]).toMatchObject({ exerciseId: 'push-up', variationBasis: 'start' });
    // second boot: nothing duplicated, nothing re-added
    s.deletePlan(PLAN_ID);
    await tick();
    const s2 = new Store();
    await s2.init();
    expect(s2.state.plans).toHaveLength(0);
    expect(s2.state.templates.filter((t) => t.id === TPL_FA)).toHaveLength(1);
  });

  it('a user-made plan stays active; the program is still added', async () => {
    await seedV3({ activePlanId: 'plan_mine' });
    await put('plans', { id: 'plan_mine', name: 'Mine', mode: 'flex', weeklyGoals: [{ id: 'g', kind: 'rotation', templateIds: ['tpl_cc_upper_a'], minimum: 1, target: 2 }] });
    const s = new Store();
    await s.init();
    expect(s.state.settings.activePlanId).toBe('plan_mine');
    expect(s.state.plans.map((p) => p.id).sort()).toEqual(['plan_bar_strength', 'plan_mine']);
  });

  it('an old backup imports through the full restore path and gets the same migration', async () => {
    const s = new Store();
    await s.init();
    await s.importBackup(parseBackup(JSON.stringify(v3Backup())));
    expect(s.state.sessions).toEqual(v3Backup().sessions);
    expect(s.state.plans.map((p) => p.id)).toEqual([PLAN_ID]);
    expect(s.state.settings.activePlanId).toBe(PLAN_ID);
    const again = parseBackup(JSON.stringify(buildBackup(s.exportShape())));
    expect(again.templates.find((t) => t.id === TPL_FA)?.warmup?.length).toBeGreaterThan(0);
  });
});

describe('sessions are immutable snapshots', () => {
  it('editing a template never rewrites past workouts', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const id = s.startWorkout(TPL_UA, '2026-09-01');
    const es = sessionOf(s, id).exercises[0];
    for (let i = 0; i < 3; i++) s.logSet(id, es.id, i, 8);
    s.finishWorkout(id);
    const before = JSON.stringify(sessionOf(s, id));
    const tpl = s.templateById(TPL_UA)!;
    s.saveTemplate({ ...tpl, exercises: tpl.exercises.map((te) => ({ ...te, sets: 5, repMax: 20 })) });
    await tick();
    expect(JSON.stringify(sessionOf(s, id))).toBe(before);
    const stored = (await loadAll()).sessions.find((x) => x.id === id)!;
    expect(stored.exercises[0].targetSets).toBe(3);
    expect(stored.exercises[0].result).toBe('increase');
  });

  it('finishing early marks incomplete and never triggers a step back; extra sets do not decide', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const id = s.startWorkout(TPL_UA, '2026-09-01');
    const [pull, push] = sessionOf(s, id).exercises;
    for (let i = 0; i < 3; i++) s.logSet(id, pull.id, i, 8);
    s.addSet(id, pull.id);
    s.logSet(id, pull.id, 3, 2); // bonus set, terrible reps
    s.logSet(id, push.id, 0, 2); // one set, below range
    const done = s.finishWorkout(id)!;
    expect(done.exercises[0].result).toBe('increase');
    expect(done.exercises[1].result).toBe('incomplete');
    const id2 = s.startWorkout(TPL_UA, '2026-09-04');
    expect(sessionOf(s, id2).exercises[0]).toMatchObject({ exerciseId: 'archer-pull-up', variationBasis: 'advance' });
    expect(sessionOf(s, id2).exercises[1]).toMatchObject({ exerciseId: 'push-up', variationBasis: 'hold' });
  });

  it('history edits recompute results and persist', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const id = s.startWorkout(TPL_UA, '2026-09-01');
    const es = sessionOf(s, id).exercises[0];
    for (let i = 0; i < 3; i++) s.logSet(id, es.id, i, 8);
    expect(s.finishWorkout(id)!.exercises[0].result).toBe('increase');
    s.logSet(id, es.id, 2, 6);
    expect(sessionOf(s, id).exercises[0].result).toBe('hold');
    await tick();
    expect((await loadAll()).sessions.find((x) => x.id === id)!.exercises[0].result).toBe('hold');
  });
});

describe('progression by variation (chains)', () => {
  it('Upper A starts on the template rungs, pairs antagonists, and carries warm-up + cues', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const id = s.startWorkout(TPL_UA, '2026-09-01');
    const ses = sessionOf(s, id);
    expect(ses.warmup?.length).toBeGreaterThan(0);
    const [pull, push, pike, row, fl, pl, core] = ses.exercises;
    expect(pull).toMatchObject({ exerciseId: 'pull-up', progressionId: 'pull', variationBasis: 'start', weight: 0, slotId: 'ua_0_pull-up', level: 3, levelCount: 9 });
    expect(pull.cue).toMatch(/Dead-hang/);
    expect(pull.gear).toBe('pull-up bar');
    expect(push.pairGroup).toBe(pull.pairGroup);
    expect(pike.pairGroup).toBeDefined();
    expect(pike.pairGroup).not.toBe(pull.pairGroup);
    expect(row.pairGroup).toBe(pike.pairGroup);
    expect(fl).toMatchObject({ exerciseId: 'band-pull-apart', targetReps: [12, 12, 12] });
    expect(pl.pairGroup).toBe(fl.pairGroup);
    expect(core.pairGroup).toBeUndefined();
  });

  it('hitting the rep ceiling on every set advances to the next rung; a hold stays; the top rung adds load', async () => {
    const s = new Store();
    await initSplitFixture(s);
    let id = s.startWorkout(TPL_UA, '2026-09-01');
    let push = sessionOf(s, id).exercises[1];
    for (let i = 0; i < 3; i++) s.logSet(id, push.id, i, 8);
    expect(s.finishWorkout(id)!.exercises[1].result).toBe('increase');
    // Upper B also has the push chain at the same range: diamond push-up, basis advance
    id = s.startWorkout(TPL_UB, '2026-09-03');
    push = sessionOf(s, id).exercises[3];
    expect(push).toMatchObject({ exerciseId: 'diamond-push-up', variationBasis: 'advance', fromExerciseId: 'push-up', fromName: 'Push-up', level: 2, weight: 0, targetReps: [5, 5, 5] });
    s.logSet(id, push.id, 0, 8);
    s.logSet(id, push.id, 1, 8);
    s.logSet(id, push.id, 2, 6);
    s.finishWorkout(id);
    id = s.startWorkout(TPL_UA, '2026-09-05');
    push = sessionOf(s, id).exercises[1];
    expect(push).toMatchObject({ exerciseId: 'diamond-push-up', variationBasis: 'hold', targetReps: [6, 6, 6] });
    s.abortWorkout(id);
    // At the top, bodyweight work stays unweighted and rep targets remain bounded.
    id = s.startWorkout(TPL_UA, '2026-09-07');
    push = sessionOf(s, id).exercises[1];
    for (let k = 0; k < 10; k++) s.shiftVariation(id, push.id, 1);
    push = sessionOf(s, id).exercises[1];
    expect(push).toMatchObject({ exerciseId: 'one-arm-push-up', variationBasis: 'manual', level: 7, levelCount: 8 });
    for (let i = 0; i < 3; i++) s.logSet(id, push.id, i, 8);
    s.finishWorkout(id);
    id = s.startWorkout(TPL_UA, '2026-09-09');
    expect(sessionOf(s, id).exercises[1]).toMatchObject({ exerciseId: 'one-arm-push-up', variationBasis: 'top', weight: 0, suggestedWeight: 0, targetReps: [6, 6, 6] });
  });

  it('two consecutive below-range exposures step back one rung; stepping down by hand sticks', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const below = (date: string) => {
      const id = s.startWorkout(TPL_UA, date);
      const pull = sessionOf(s, id).exercises[0];
      for (let i = 0; i < 3; i++) s.logSet(id, pull.id, i, 3);
      s.finishWorkout(id);
    };
    below('2026-09-01');
    let id = s.startWorkout(TPL_UA, '2026-09-03');
    expect(sessionOf(s, id).exercises[0]).toMatchObject({ exerciseId: 'pull-up', variationBasis: 'hold' });
    s.abortWorkout(id);
    below('2026-09-03');
    id = s.startWorkout(TPL_UA, '2026-09-05');
    expect(sessionOf(s, id).exercises[0]).toMatchObject({ exerciseId: 'band-assisted-pull-up', variationBasis: 'regress', fromExerciseId: 'pull-up' });
    s.abortWorkout(id);
    id = s.startWorkout(TPL_UA, '2026-09-07');
    let pull = sessionOf(s, id).exercises[0];
    s.shiftVariation(id, pull.id, -1);
    pull = sessionOf(s, id).exercises[0];
    expect(pull.exerciseId).toBe('negative-pull-up');
    for (let i = 0; i < 3; i++) s.logSet(id, pull.id, i, 6);
    s.finishWorkout(id);
    id = s.startWorkout(TPL_UA, '2026-09-09');
    expect(sessionOf(s, id).exercises[0]).toMatchObject({ exerciseId: 'negative-pull-up', variationBasis: 'hold' });
  });

  it('a locked slot never follows the chain; timed rungs advance in seconds; "replace in plan" targets the slot', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const tpl = s.templateById(TPL_LA)!;
    s.saveTemplate({ ...tpl, exercises: tpl.exercises.map((te, i) => (i === 0 ? { ...te, lockVariation: true } : te)) });
    let id = s.startWorkout(TPL_LA, '2026-09-01');
    let ses = sessionOf(s, id);
    expect(ses.exercises[0].progressionId).toBeUndefined();
    expect(ses.exercises[4]).toMatchObject({ exerciseId: 'hollow-body-hold', timed: true, progressionId: 'lsit', targetReps: [15, 15, 15] });
    for (let i = 0; i < 4; i++) s.logSet(id, ses.exercises[0].id, i, 8);
    for (let i = 0; i < 3; i++) s.logSet(id, ses.exercises[4].id, i, 30);
    s.finishWorkout(id);
    id = s.startWorkout(TPL_LA, '2026-09-03');
    ses = sessionOf(s, id);
    expect(ses.exercises[0].exerciseId).toBe('bulgarian-split-squat-bw');
    expect(ses.exercises[4]).toMatchObject({ exerciseId: 'tuck-l-sit', variationBasis: 'advance', timed: true, targetReps: [15, 15, 15] });
    s.substituteExercise(id, ses.exercises[4].id, 'dead-hang', true);
    expect(s.templateById(TPL_LA)!.exercises[4].exerciseId).toBe('dead-hang');
    expect(sessionOf(s, id).exercises[4]).toMatchObject({ exerciseId: 'dead-hang', substitutedFor: 'Tuck L-sit', timed: true });
    expect(sessionOf(s, id).exercises[4].progressionId).toBeUndefined();
  });
});

describe('exact rep targets', () => {
  it('starts at the floor, climbs +1 per set while targets are hit, resets at the floor on a new rung or load, and previews without side effects', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const pv = s.previewWorkout(TPL_UA);
    expect(pv[0].targetReps).toEqual([5, 5, 5]);
    expect(pv[0].pairGroup).toBe(pv[1].pairGroup);
    expect(s.state.sessions).toHaveLength(0);

    let id = s.startWorkout(TPL_UA, '2026-09-01');
    let pull = sessionOf(s, id).exercises[0];
    for (let i = 0; i < 3; i++) s.logSet(id, pull.id, i, 5);
    s.finishWorkout(id);

    id = s.startWorkout(TPL_UA, '2026-09-03');
    pull = sessionOf(s, id).exercises[0];
    expect(pull.targetReps).toEqual([6, 6, 6]);
    s.logSet(id, pull.id, 0, 6);
    s.logSet(id, pull.id, 1, 6);
    s.logSet(id, pull.id, 2, 5);
    s.finishWorkout(id);

    id = s.startWorkout(TPL_UA, '2026-09-05');
    pull = sessionOf(s, id).exercises[0];
    expect(pull.targetReps).toEqual([6, 6, 6]);
    for (let i = 0; i < 3; i++) s.logSet(id, pull.id, i, 8);
    s.finishWorkout(id);

    id = s.startWorkout(TPL_UA, '2026-09-07');
    pull = sessionOf(s, id).exercises[0];
    expect(pull).toMatchObject({ exerciseId: 'archer-pull-up', variationBasis: 'advance', targetReps: [5, 5, 5] });
    s.shiftVariation(id, pull.id, -1);
    expect(sessionOf(s, id).exercises[0]).toMatchObject({ exerciseId: 'pull-up', targetReps: [7, 7, 7] });
    s.setExerciseWeight(id, sessionOf(s, id).exercises[0].id, 10);
    expect(sessionOf(s, id).exercises[0]).toMatchObject({ weight: 0, targetReps: [7, 7, 7] });
  });
});

describe('stalls and deloads', () => {
  it('three flat sessions flag a stall; a deload resets targets to the floor, never advances, and restarts the climb one above the floor', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const flat = (date: string) => {
      const id = s.startWorkout(TPL_UA, date);
      const pull = sessionOf(s, id).exercises[0];
      s.logSet(id, pull.id, 0, 6);
      s.logSet(id, pull.id, 1, 6);
      s.logSet(id, pull.id, 2, 5);
      s.finishWorkout(id);
    };
    flat('2026-09-01');
    flat('2026-09-03');
    expect(detectStall(s.state.sessions, 'pull-up', 0)).toBeNull();
    flat('2026-09-05');
    expect(detectStall(s.state.sessions, 'pull-up', 0)).toEqual({ sessions: 3, from: 17, to: 17 });

    let id = s.startWorkout(TPL_UA, '2026-09-07');
    let pull = sessionOf(s, id).exercises[0];
    expect(pull.targetReps).toEqual([6, 6, 6]); // the engine keeps asking for the same thing; the UI offers the deload
    s.setDeload(id, pull.id, true);
    pull = sessionOf(s, id).exercises[0];
    expect(pull).toMatchObject({ deload: true, targetReps: [5, 5, 5] });
    s.setDeload(id, pull.id, false);
    expect(sessionOf(s, id).exercises[0].targetReps).toEqual([6, 6, 6]);
    expect(sessionOf(s, id).exercises[0].deload).toBeUndefined();
    s.setDeload(id, pull.id, true);
    for (let i = 0; i < 3; i++) s.logSet(id, pull.id, i, 8); // felt great, did the ceiling anyway
    const done = s.finishWorkout(id)!;
    expect(done.exercises[0].result).toBe('hold'); // a deload can never advance the chain

    id = s.startWorkout(TPL_UA, '2026-09-09');
    pull = sessionOf(s, id).exercises[0];
    expect(pull).toMatchObject({ exerciseId: 'pull-up', variationBasis: 'hold', targetReps: [6, 6, 6] });
    expect(pull.deload).toBeUndefined();
    expect(detectStall(s.state.sessions, 'pull-up', 0)).toBeNull(); // window restarted
  });

  it('stepping down a rung is the other way out, and shifting clears a pending deload', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const id = s.startWorkout(TPL_UA, '2026-09-01');
    const pull = sessionOf(s, id).exercises[0];
    s.setDeload(id, pull.id, true);
    s.shiftVariation(id, pull.id, -1);
    expect(sessionOf(s, id).exercises[0]).toMatchObject({ exerciseId: 'band-assisted-pull-up', targetReps: [5, 5, 5] });
    expect(sessionOf(s, id).exercises[0].deload).toBeUndefined();
  });
});

describe('program edits', () => {
  it('restoring the default program rewrites templates and plan but leaves history alone', async () => {
    const s = new Store();
    await s.init();
    const id = s.startWorkout(TPL_FA, '2026-09-01');
    s.logSet(id, sessionOf(s, id).exercises[0].id, 0, 8);
    s.finishWorkout(id);
    const tpl = s.templateById(TPL_FA)!;
    s.saveTemplate({ ...tpl, name: 'My upper', exercises: tpl.exercises.slice(0, 2) });
    s.savePlan({ ...SEED_PLAN, name: 'Mine', weeklyGoals: SEED_PLAN.weeklyGoals.slice(0, 1) });
    s.restoreDefaultProgram();
    await tick();
    expect(s.templateById(TPL_FA)).toEqual(SEED_TEMPLATES.find((t) => t.id === TPL_FA));
    expect(s.activePlan()).toEqual(SEED_PLAN);
    expect(s.state.sessions).toHaveLength(1);
    expect((await loadAll()).templates.find((t) => t.id === TPL_FA)?.name).toBe('Full Body A');
  });

  it('deleting a template removes it from the rotation; measurements are one per day', async () => {
    const s = new Store();
    await s.init();
    s.completeOnboarding(PLAN_ID);
    s.deleteTemplate(TPL_FB);
    const rot = s.activePlan()!.weeklyGoals.find((g) => g.kind === 'rotation')!;
    expect(rot.kind === 'rotation' && rot.templateIds).toEqual([TPL_FA]);
    s.addMeasurement('2026-09-01', 180, 34);
    s.addMeasurement('2026-09-01', 179.5);
    expect(s.state.measurements).toHaveLength(1);
    expect(s.state.measurements[0]).toMatchObject({ weightLb: 179.5, waistIn: 34 });
  });
});


describe('band rows upgrade and progression', () => {
  it('migrates old row slots once without rewriting history, active sessions, or other programming', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const tpl = s.templateById(TPL_UA)!;
    const legacy = { ...tpl, exercises: tpl.exercises.map((e) => e.exerciseId === 'band-bent-over-row'
      ? { ...e, exerciseId: 'table-row', sets: 4, repMin: 6, repMax: 10, startWeight: 10 } : e) };
    await put('templates', legacy);
    await put('settings', { ...s.state.settings, seedMarkers: [SEED_MARKER] });
    const oldRow = { ...s.previewWorkout(TPL_UA)[3], exerciseId: 'table-row', name: 'Table row (horizontal)', progressionId: 'row', sets: [{ reps: 10, weight: 10 }] };
    const completed = { id: 'old-row-session', date: '2026-09-01', name: 'Upper A', status: 'completed' as const, startedAt: 1, exercises: [oldRow] };
    const active = { ...completed, id: 'active-row-session', status: 'active' as const };
    await bulkPut('sessions', [completed, active]);

    const upgraded = new Store();
    await upgraded.init();
    expect(upgraded.templateById(TPL_UA)!.exercises[3]).toMatchObject({
      id: legacy.exercises[3].id, exerciseId: 'band-bent-over-row', sets: 4, repMin: 8, repMax: 15, startWeight: 0,
    });
    expect(upgraded.templateById(TPL_UA)!.exercises[0]).toEqual(legacy.exercises[0]);
    expect(sessionOf(upgraded, completed.id)).toEqual(completed);
    expect(sessionOf(upgraded, active.id).exercises[0]).toMatchObject(active.exercises[0]);
    expect(sessionOf(upgraded, active.id).exercises[0].skippedReason).toContain('Previously logged sets are preserved');
    expect(sessionOf(upgraded, active.id).exercises[1]).toMatchObject({ exerciseId: 'table-row', repsOnly: true, weight: 0, targetSets: 2 });
    expect(upgraded.previewWorkout(TPL_UA)[3]).toMatchObject({ exerciseId: 'band-bent-over-row', variationBasis: 'start', weight: 0 });
    expect(upgraded.state.settings.seedMarkers).toContain(BAND_ROWS_MARKER);

    // An intentional later edit survives boot; migration runs only once.
    await put('templates', legacy);
    const again = new Store();
    await again.init();
    expect(again.templateById(TPL_UA)).toEqual(legacy);
  });

  it('advances band-only rungs across both upper days without inventing pound increases', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const expected = ['band-bent-over-row', 'band-row-paused', 'band-row-slow', 'band-row-slow'];
    for (const [i, exerciseId] of expected.entries()) {
      const id = s.startWorkout(i % 2 ? TPL_UB : TPL_UA, `2026-09-0${i + 1}`);
      const row = sessionOf(s, id).exercises.find((e) => e.progressionId === 'bandrow')!;
      expect(row).toMatchObject({ exerciseId, bandResistance: true, weight: 0, suggestedWeight: 0, increment: 0 });
      for (let n = 0; n < row.targetSets; n++) s.logSet(id, row.id, n, row.repMax);
      s.finishWorkout(id);
      await tick();
    }
  });

  it('keeps manual swaps within band resistance or bodyweight progression', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const id = s.startWorkout(TPL_UA);
    const row = sessionOf(s, id).exercises[3];
    s.substituteExercise(id, row.id, 'band-seated-row', false);
    expect(sessionOf(s, id).exercises[3]).toMatchObject({ bandResistance: true, weight: 0, increment: 0 });
    s.substituteExercise(id, row.id, 'pull-up', false);
    expect(sessionOf(s, id).exercises[3].bandResistance).toBeUndefined();
    expect(sessionOf(s, id).exercises[3]).toMatchObject({ increment: 0, repsOnly: true, weight: 0 });
  });
});

describe('upright bar setup migration', () => {
  it('restores old backups through both equipment migrations and keeps logged sets intact', async () => {
    const s = new Store();
    await initSplitFixture(s);
    const backup = buildBackup(s.exportShape());
    backup.settings.seedMarkers = [SEED_MARKER];
    backup.templates = backup.templates.map((t) => t.id !== TPL_UA ? t : {
      ...t, exercises: t.exercises.map((e, i) => i === 3 ? { ...e, exerciseId: 'table-row' }
        : i === 4 ? { ...e, exerciseId: 'tuck-front-lever', repMin: 10, repMax: 20 } : e),
    });
    const lever = {
      ...s.previewWorkout(TPL_UA)[4], exerciseId: 'tuck-front-lever', name: 'Tuck front lever',
      timed: true, progressionId: 'frontlever', bandResistance: undefined,
      repMin: 10, repMax: 20, targetReps: [10, 10, 10],
      sets: [{ reps: 12, weight: 0 }, { reps: null, weight: 0 }, { reps: null, weight: 0 }],
    };
    const completed = { id: 'old-completed', name: 'Upper A', date: '2026-11-01', startedAt: 1, status: 'completed' as const, exercises: [lever] };
    const active = { ...completed, id: 'old-active', status: 'active' as const, templateId: TPL_UA, startedAt: 2 };
    backup.sessions = [completed, active];
    await s.importBackup(parseBackup(JSON.stringify(backup)));
    expect(s.templateById(TPL_UA)!.exercises[3].exerciseId).toBe('band-bent-over-row');
    expect(s.templateById(TPL_UA)!.exercises[4]).toMatchObject({ exerciseId: 'band-pull-apart', repMin: 12, repMax: 20 });
    expect(sessionOf(s, completed.id)).toEqual(JSON.parse(JSON.stringify(completed)));
    const upgraded = sessionOf(s, active.id);
    expect(upgraded.exercises).toHaveLength(2);
    expect(upgraded.exercises[0].sets).toEqual(lever.sets);
    expect(upgraded.exercises[1]).toMatchObject({ exerciseId: 'band-pull-apart', targetSets: 2 });
    s.logSet(active.id, upgraded.exercises[0].id, 1, 10);
    expect(sessionOf(s, active.id).exercises[0].sets[1].reps).toBeNull();
    await tick();
    const again = new Store();
    await again.init();
    expect(sessionOf(again, active.id)).toEqual(upgraded);
    expect(again.state.settings.seedMarkers).toContain(HOME_SETUP_MARKER);
  });

  it('keeps floor core on the floor at the rep ceiling with no automatic load', async () => {
    const s = new Store();
    await initSplitFixture(s);
    for (let i = 0; i < 4; i++) {
      const id = s.startWorkout(TPL_UA);
      const core = sessionOf(s, id).exercises[6];
      expect(core).toMatchObject({ exerciseId: 'dead-bug', repsOnly: true, weight: 0, increment: 0 });
      expect(core.progressionId).toBeUndefined();
      for (let n = 0; n < core.targetSets; n++) s.logSet(id, core.id, n, core.repMax);
      s.finishWorkout(id);
    }
  });
});

describe('consistent-target upgrade', () => {
  it('refreshes untouched active exercises once while preserving started exercises and completed history', async () => {
    const s = new Store(); await s.init();
    const id = s.startWorkout(TPL_FA);
    const active = structuredClone(sessionOf(s, id));
    active.exercises[0].targetReps = [8, 6, 6];
    active.exercises[1].targetReps = [12, 9, 9];
    active.exercises[1].sets[0].reps = 12;
    const completed = { ...structuredClone(active), id: 'preserved-history', status: 'completed' as const, startedAt: active.startedAt - 86400000, completedAt: active.startedAt - 80000000 };
    completed.exercises[0].sets.forEach((set, i) => { set.reps = [8, 6, 6][i]; });
    await tick();
    await put('sessions', active); await put('sessions', completed);
    await put('settings', { ...s.state.settings, seedMarkers: s.state.settings.seedMarkers?.filter((m) => m !== 'steady-targets-v1') });
    const upgraded = new Store(); await upgraded.init();
    expect(sessionOf(upgraded, id).exercises[0].targetReps).toEqual([7, 7, 7]);
    expect(sessionOf(upgraded, id).exercises[1]).toEqual(active.exercises[1]);
    expect(sessionOf(upgraded, 'preserved-history')).toEqual(completed);
    const again = new Store(); await again.init();
    expect(sessionOf(again, id)).toEqual(sessionOf(upgraded, id));
  });
});

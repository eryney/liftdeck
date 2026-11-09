import { describe, expect, it } from 'vitest';
import { EXERCISE_LIBRARY } from '../src/data/exercises';
import { exerciseGuide } from '../src/data/exerciseGuides';

describe('exercise references', () => {
  it('has specific cues and muscles for every bundled exercise; photo references use local assets', () => {
    for (const exercise of EXERCISE_LIBRARY) {
      const guide = exerciseGuide(exercise.id)!;
      expect(guide, exercise.id).not.toBeNull();
      expect(guide.main.length, exercise.id).toBeGreaterThan(0);
      expect(guide.detail, exercise.id).toBe(exercise.cue);
      if (guide.photos) {
        expect(guide.photos).toHaveLength(2);
        for (const photo of guide.photos) { expect(photo.src).toMatch(/^exercises\/.+\/[01]\.jpg$/); expect(photo.label.length).toBeGreaterThan(0); }
      }
    }
  });
  it('uses matching band equipment, reverses negative reps, and leaves unmatched variations with written instructions', () => {
    expect(exerciseGuide('band-shoulder-press')!.photos![0].src).toContain('Shoulder_Press_-_With_Bands');
    expect(exerciseGuide('negative-pull-up')!.photos![0].src).toBe(exerciseGuide('pull-up')!.photos![1].src);
    expect(exerciseGuide('bulgarian-split-squat-bw')!.photos).toBeUndefined();
    expect(exerciseGuide('band-row-paused')!.detail).toContain('2 s');
    expect(exerciseGuide('ex_custom')).toBeNull();
  });
});

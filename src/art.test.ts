import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import exercises from './data/exercises.json';
import photos from './data/photos.json';
import { photoOk } from './icons';

const photoMap = photos as Record<string, string>;

describe('exercise art', () => {
  it('keeps kettlebell and goblet photos and drops barbell and dumbbell shots', () => {
    const ids = (exercises as { id: string }[]).map(e => e.id);
    const withPhoto = ids.filter(id => photoMap[id] && photoOk(photoMap[id]));
    expect(withPhoto.length).toBeGreaterThan(5);
    for (const path of Object.values(photoMap)) {
      expect(photoOk(path), path).toBe(true);
      expect(/barbell|dumbbell/i.test(path), path).toBe(false);
      expect(existsSync(`public/${path}`)).toBe(true);
    }
    expect(photoOk('moves/Barbell_Deadlift.webp')).toBe(false);
    expect(photoOk('moves/One-Arm_Kettlebell_Swings.webp')).toBe(true);
    expect(photoMap.sandbag_swing).toMatch(/Kettlebell/i);
  });
});

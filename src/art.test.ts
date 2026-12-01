import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import exercises from './data/exercises.json';
import photos from './data/photos.json';

const photoMap = photos as Record<string, string>;

describe('exercise art', () => {
  it('gives a bundled photo or leaves the move for a pattern icon', () => {
    const ids = (exercises as { id: string }[]).map(e => e.id);
    const withPhoto = ids.filter(id => photoMap[id]);
    const withIcon = ids.filter(id => !photoMap[id]);
    expect(withPhoto.length).toBe(92);
    expect(withIcon.length).toBe(17);
    for (const id of withPhoto) expect(existsSync(`public/${photoMap[id]}`)).toBe(true);
    expect(withIcon).toContain('cossack_squat_bear_hug');
    expect(withIcon).toContain('forward_toss');
  });
});

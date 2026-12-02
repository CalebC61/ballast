import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assetBase } from '../vite.config';
import { backExitsApp } from './native';

describe('native shell', () => {
  it('the Android back button leaves only from the Train root', () => {
    expect(backExitsApp('')).toBe(true);
    expect(backExitsApp('#train')).toBe(true);
    expect(backExitsApp('#today')).toBe(true);
    expect(backExitsApp('#overview')).toBe(false);
    expect(backExitsApp('#logging')).toBe(false);
    expect(backExitsApp('#profile-training')).toBe(false);
    expect(backExitsApp('#summary/abc')).toBe(false);
  });

  it('the native build does not use the GitHub Pages /ballast/ prefix', () => {
    expect(assetBase('app')).toBe('./');
    expect(assetBase('production')).toBe('./');
    expect(assetBase('app')).not.toBe('/ballast/');
    const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
    expect(config).toContain("mode === 'app'");
    expect(config).not.toContain("'/ballast/'");
  });
});

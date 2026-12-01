import { buildSession, type AppState, type Data, type Profile, type Readiness, type Session } from './engine';

export const PRESETS = [
  { id: 'full', label: 'Full body', kind: 'full' as const, code: 'S' as const },
  { id: 'conditioning', label: 'Conditioning', kind: 'wod' as const, code: 'C' as const },
] as const;

export type PresetId = (typeof PRESETS)[number]['id'];

/** A preset is a finished session. The caller opens it. Nothing is logged and the week stays put until Start. */
export function buildPreset(d: Data, p: Profile, st: AppState, o: { id: PresetId; date: string; minutes: number; readiness?: Readiness; seed?: number }): Session {
  const preset = PRESETS.find(x => x.id === o.id) ?? PRESETS[0];
  const session = buildSession(d, p, st, {
    date: o.date,
    minutes: o.minutes,
    readiness: o.readiness ?? 'normal',
    kind: preset.kind,
    code: preset.code,
    seed: o.seed,
  });
  session.dayName = preset.label;
  return session;
}

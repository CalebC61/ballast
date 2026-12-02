import raw from '../data/week.json';
import { DATA } from './data';
import { weekStart } from './program';
import type { Goal, Profile, SessionCode } from './types';

export type DayKind = SessionCode | 'X';
const TEMPLATES = raw as Record<Goal, Record<string, SessionCode[]>>;

export function goalOf(p: Profile): Goal {
  if (p.goal === 'general' || p.goal === 'strength' || p.goal === 'hybrid' || p.goal === 'ruck') return p.goal;
  return DATA.programs.find(x => x.id === p.programId)?.goal ?? (p.programId === 'hybrid' ? 'hybrid' : 'general');
}

export function daysWanted(p: Profile) {
  return Math.min(6, Math.max(2, Math.round(p.daysPerWeek || 3))) as 2 | 3 | 4 | 5 | 6;
}

export function templateKinds(goal: Goal, days: number): SessionCode[] {
  const row = TEMPLATES[goal] ?? TEMPLATES.general;
  return [...(row[String(Math.min(6, Math.max(2, days)))] ?? row['3'])];
}

export function hardCap(level: 1 | 2 | 3, days: number) {
  if (level <= 1) return days >= 5 ? 2 : 1;
  if (level === 2) return 2;
  return 3;
}

const HARD_COND = new Set<DayKind>(['C', 'I', 'H']);
const IMPACT = new Set<DayKind>(['I', 'H', 'L']);

export function isHard(kind: DayKind, minutes = 45, loadPct = 0) {
  if (kind === 'X' || kind === 'E' || kind === 'R') return false;
  if (kind === 'L') return minutes >= 60 || loadPct >= 0.2;
  return true;
}

function capKinds(kinds: SessionCode[], level: 1 | 2 | 3, days: number) {
  const next = [...kinds];
  const cap = hardCap(level, days);
  const order: SessionCode[] = ['H', 'I', 'C'];
  while (next.filter(k => HARD_COND.has(k)).length > cap) {
    let idx = -1;
    for (const k of order) idx = Math.max(idx, next.lastIndexOf(k));
    if (idx < 0) break;
    next[idx] = 'E';
  }
  return next;
}

/** Place the template onto a Monday-first week, skipping a day when two hard days would become three or two impact days would touch. */
export function placeKinds(kinds: SessionCode[], minutes = 45, loadPct = 0): DayKind[] {
  const out: DayKind[] = [];
  for (const kind of kinds) {
    while (out.length < 6 && blocked(out, kind, minutes, loadPct)) out.push('X');
    out.push(kind);
  }
  while (out.length < 7) out.push('X');
  return out.slice(0, 7);
}

function blocked(out: DayKind[], kind: SessionCode, minutes: number, loadPct: number) {
  const prev = [...out].reverse().find(k => k !== 'X');
  if (!prev) return false;
  if (IMPACT.has(kind) && IMPACT.has(prev)) return true;
  if (!isHard(kind, minutes, loadPct)) return false;
  let streak = 0;
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] === 'X') break;
    if (!isHard(out[i], minutes, loadPct)) break;
    streak++;
  }
  return streak >= 2;
}

export interface PlannedDay { date: string; kind: DayKind; hard: boolean }
export interface PlannedWeek { weekStart: string; days: PlannedDay[]; deload: boolean; reasons: string[] }

export function buildWeekPlan(p: Profile, anyDate: string, opts?: { minutes?: number; loadPct?: number; deload?: boolean }): PlannedWeek {
  const minutes = opts?.minutes ?? p.sessionMinutes ?? 45;
  const loadPct = opts?.loadPct ?? 0.1;
  const days = daysWanted(p);
  const kinds = capKinds(templateKinds(goalOf(p), days), p.experience, days);
  const placed = placeKinds(kinds, minutes, loadPct);
  const start = weekStart(anyDate);
  return {
    weekStart: start,
    deload: !!opts?.deload,
    reasons: opts?.deload ? ['DELOAD'] : [],
    days: placed.map((kind, i) => {
      const date = new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10);
      return { date, kind, hard: kind !== 'X' && isHard(kind, minutes, loadPct) };
    }),
  };
}

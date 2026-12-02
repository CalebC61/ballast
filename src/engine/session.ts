import type { AppState, Data, Exercise, Finisher, Profile, Readiness, Session, SessionCode, SessionItem, SessionKind, WorkoutBlock } from './types';
import { buildBlocks, describeFormat } from './blocks';
import { legCutFraction, LEG_PATTERNS } from '../crosstalk';
import { fitSession } from './time';
import { coachNote } from './coach';
import { workoutName } from '../names';
import { intensityOf, scaledSets } from '../readiness';
import { addDays, daysBetween, eli, exById, hashSeed, ownedEquipment, rng, snapToBag } from './core';
import { getProgram, programPosition, weekStart } from './program';

export interface BuildOpts { date: string; readiness: Readiness; minutes: number; swaps?: Record<string, string>; extraExclude?: string[]; kind?: SessionKind; formatId?: string; code?: SessionCode; seed?: number; bare?: boolean; vary?: boolean }

export function isEligible(ex: Exercise, p: Profile, st: AppState, date: string, readiness: Readiness, exclude: string[]): boolean {
  if (p.excluded.includes(ex.id) || exclude.includes(ex.id)) return false;
  const until = st.paused[ex.id]; if (until && date < until) return false;
  if (p.bodyweightOnly && ex.usesBag) return false;
  if (ex.equipment === 'kettlebell' && !(p.kettlebells ?? []).some(k => k.weight > 0)) return false;
  if (ex.usesBag && ownedEquipment(p, ex.needsHandles).length === 0) return false;
  if (readiness === 'beat' && ex.ballistic) return false;
  // Guardrail 5: advanced ballistic/overhead moves locked until unlocked or an easier rung of the same ladder is logged.
  if ((ex.ballistic || ex.overhead) && ex.level >= 3 && !p.unlockAdvanced) {
    const logged = st.log.some(l => l.results?.some(r => r.ladder === ex.ladder));
    if (!logged) return false;
  }
  if (p.painAreas.includes('shoulder') && ex.overhead) return false;
  if (p.painAreas.includes('lower back') && ex.ballistic && ex.pattern !== 'carry') return false;
  if (p.painAreas.includes('knee') && (ex.stance === 'single_leg' || ex.stance === 'lateral')) return false;
  return true;
}

function startRung(p: Profile) { return p.experience - 1; }

function hardSetsThisWeek(st: AppState, d: Data, date: string) {
  const ws = weekStart(date); const out: Record<string, number> = {};
  for (const l of st.log) if (l.kind === 'session' && l.date >= ws && l.date < date && !l.session?.deload)
    for (const it of l.session?.items ?? []) { const pat = exById(d, it.exerciseId)?.pattern ?? ''; out[pat] = (out[pat] ?? 0) + it.sets; }
  return out;
}

export function buildSession(d: Data, p: Profile, st: AppState, o: BuildOpts): Session {
  if (!(p.bodyweight > 0)) throw new Error('Set your bodyweight in Settings first');
  const prog = getProgram(d, p); const pos = programPosition(prog, p, o.date);
  const salt = o.vary ? `|vary:${o.seed ?? 0}` : (o.seed ? `|seed:${o.seed}` : '');
  const r = rng(hashSeed(`${p.startDate}|${o.date}|${JSON.stringify(o.swaps ?? {})}|${(o.extraExclude ?? []).join()}${salt}`));
  const ws = weekStart(o.date);
  const doneThisWeek = st.log.filter(l => l.kind === 'session' && l.date >= ws && l.date < o.date).length;
  const dayIndex = Math.max(0, Math.round((Date.parse(o.date) - Date.parse(ws)) / 86400000));
  const tmpl = prog.dayTemplates[(doneThisWeek + dayIndex) % prog.dayTemplates.length];
  const exclude = o.extraExclude ?? [];
  const used = new Set<string>(); const reasons: string[] = [];
  const cap = d.engine.eliCapPct;
  const lastSession = [...st.log].filter(l => l.kind === 'session').sort((a, b) => b.date.localeCompare(a.date))[0];
  const returning = lastSession && daysBetween(lastSession.date, o.date) >= d.engine.returnAfterDays;
  const weekly = hardSetsThisWeek(st, d, o.date);
  const baseSets = (pos.block.deload ? 2 : 3) + (st.weekAdjFor === ws ? st.weekSetAdj : 0);
  const [lo, hi] = pos.block.repRange;

  const pickFromPattern = (pattern: string, slot: string): SessionItem | null => {
    const ladders = d.ladders.filter(l => l.pattern === pattern);
    const isAnchor = slot === 'primary';
    // anchors use the main ladder; accessories rotate by seed
    const order = isAnchor && !o.vary ? ladders : [...ladders].sort(() => r() - 0.5);
    for (const lad of order) {
      const ps = st.patterns[lad.id];
      let rung = Math.min(ps?.rung ?? startRung(p), lad.rungs.length - 1);
      if (slot === 'pair2') rung = Math.max(0, rung - 1);
      const forced = o.swaps?.[`${slot}:${pattern}`];
      let candidates = forced ? [forced] : [...lad.rungs.slice(0, rung + 1)].reverse();
      if (o.vary && !forced && candidates.length > 1) {
        const shift = Math.floor(r() * candidates.length);
        candidates = candidates.slice(shift).concat(candidates.slice(0, shift));
      }
      for (const id of candidates) {
        const ex = exById(d, id); if (!ex || used.has(id)) continue;
        if (id === 'upright_row' && slot !== 'primary') continue;
        if (!isEligible(ex, p, st, o.date, o.readiness, exclude)) continue;
        used.add(id);
        const why: string[] = [];
        if (isAnchor) why.push('ANCHOR');
        if (id !== lad.rungs[rung]) why.push('EXCLUDED');
        const w = weekly[pattern] ?? 0; const tgt = d.engine.weeklyHardSets[pattern];
        if (tgt && w < tgt[0] && !isAnchor) why.push('PAT_NEED');
        let sets = Math.max(1, baseSets + (isAnchor ? 1 : 0) + (ps?.extraSets ?? 0));
        let reps = ps?.reps?.length ? [...ps.reps] : Array.from({ length: sets }, (_, i) => Math.max(lo, hi - 2 - i));
        if (ps?.reps?.length && ps.reps.length !== sets) reps = Array.from({ length: sets }, (_, i) => ps.reps[Math.min(i, ps.reps.length - 1)]);
        if (ps && ps.reps?.length && ps.reps[0] > lo) why.push('REP_LADDER');
        let load; let e: number | undefined;
        if (ex.usesBag) {
          const prev = ps?.lastEli;
          const maxEli = prev ? prev * (1 + cap / 100) : (ps?.weight ? eli(ex, ps.weight, p.bodyweight, true, d.factors) : Infinity);
          const target = prev ? maxEli : startEliMax(p);
          const ceiling = Math.min(maxEli, target * intensityOf(o.readiness));
          const s = snapToBag(ex, ceiling, p, d.factors);
          if (s) { load = s.load; e = s.eli; why.push(s.fits ? 'BAG_SNAP' : 'CAP_HOLD'); if (!s.fits) reps = reps.map(x => Math.max(lo - 2, x - 2)); }
        }
        if (o.readiness === 'beat') why.push('BEAT_UP');
        if (o.readiness === 'fresh') why.push('FRESH');
        if (ps?.tempo) why.push('TEMPO');
        if (ps?.extraSets) why.push('DENSITY');
        if (returning) { sets = Math.max(1, Math.round(sets * d.engine.returnVolumePct / 100)); reps = reps.slice(0, sets); why.push('RETURN'); }
        const cut = LEG_PATTERNS.includes(pattern) ? legCutFraction(st, o.date) : 0;
        if (cut > 0) { sets = Math.max(1, Math.round(sets * (1 - cut))); reps = reps.slice(0, sets); why.push('LEGS_EASY'); }
        if (pos.block.deload) why.push('DELOAD');
        if (slot === 'power') why.push('POWER_FIRST');
        let amount: number | undefined;
        if (ex.dose === 'distance') { amount = pattern === 'locomotion' ? 200 : 40; reps = Array(sets).fill(1); }
        if (ex.dose === 'time') { amount = 30; reps = Array(sets).fill(1); }
        if (slot === 'power') reps = Array(sets).fill(Math.min(5, lo));
        if (pattern === 'core') { load = undefined; e = undefined; reps = Array(sets).fill(8); why.push('CORE_HOLD'); }
        return { slot, exerciseId: id, name: ex.name, ladder: lad.id, load, eli: e, sets, reps: reps.slice(0, sets), dose: ex.dose, amount, reasons: [...new Set(why)], anchor: isAnchor };
      }
    }
    return null;
  };

  const kind: SessionKind = o.kind ?? 'full';
  const items: SessionItem[] = [];
  if (kind === 'full') for (const slot of tmpl.slots) {
    const [kind, arg] = slot.split(':');
    if (kind === 'warmup' || kind === 'finisher') continue;
    if (kind === 'power') { if (o.readiness === 'beat') { reasons.push('BEAT_UP'); continue; } const it = pickFromPattern('power', 'power'); if (it) items.push(it); }
    else if (kind === 'primary') { const it = pickFromPattern(arg, 'primary'); if (it) items.push(it); }
    else if (kind === 'pair') { arg.split('+').forEach((pat, i) => { const it = pickFromPattern(pat, i ? 'pair2' : 'pair'); if (it) items.push(it); }); }
    else { const it = pickFromPattern(kind, kind); if (it) items.push(it); }
  }
  // One or two main lifts, then a single accessory pair. Extra weekly moves used to pile on.
  const shaped = focusWork(items, o.minutes, kind);
  items.length = 0;
  items.push(...shaped);

  if (kind === 'wod' && o.minutes >= 40 && !o.bare) {
    const legsCut = legCutFraction(st, o.date) > 0;
    const primers = (o.minutes >= 80 ? ['squat', 'pull', 'hinge', 'core'] : o.minutes >= 55 ? ['squat', 'pull', 'hinge'] : ['pull', 'hinge']).filter(p => !(legsCut && p === 'squat'));
    for (const pat of primers) {
      const it = pickFromPattern(pat, 'primer');
      if (!it) continue;
      it.sets = Math.min(3, it.sets);
      it.reps = it.reps.slice(0, it.sets);
      it.anchor = false;
      items.push(it);
    }
  }
  separateGrip(d, items);

  let finisher: Finisher | undefined;
  if (kind === 'wod') {
    const wodFormats = ['emom', 'amrap', 'fortime', 'tabata', ...tmpl.finisherFormats.filter(f => !['emom', 'amrap', 'fortime', 'tabata'].includes(f))].filter(f => o.minutes < 55 || f !== 'tabata');
    const chosen = o.formatId && d.formats.some(f => f.id === o.formatId) ? o.formatId : wodFormats[Math.floor(r() * wodFormats.length)];
    finisher = buildFinisher(d, p, st, o, chosen, used, r, prog.id === 'hybrid', 4, primaryPattern(tmpl));
    const room = Math.max(8, o.minutes - (o.minutes >= 40 ? 18 : 10));
    finisher.minutes = Math.min(metconMinutes(finisher.formatId), o.formatId ? Math.max(8, o.minutes - 8) : Math.max(8, Math.min(finisher.formatId === 'tabata' ? finisher.minutes : 20, room)));
  } else if (o.minutes >= 40 && tmpl.slots.includes('finisher')) finisher = buildFinisher(d, p, st, o, tmpl.finisherFormats[Math.floor(r() * tmpl.finisherFormats.length)], used, r, prog.id === 'hybrid', o.minutes >= 50 ? 3 : 2, primaryPattern(tmpl));
  if (finisher && kind !== 'wod') {
    const room = moveCap(o.minutes) - items.length;
    finisher.items = finisher.items.slice(0, Math.max(0, room));
    if (!finisher.items.length) finisher = undefined;
  }

  // fit time: warmup 5 + items + finisher; drop finisher, then pair, never anchor
  const est = () => 5 + items.reduce((s, i) => s + i.sets * 2, 0) + (finisher?.minutes ?? 0);
  let shortened = false;
  if (est() > o.minutes && finisher) { const room = o.minutes - (est() - finisher.minutes); if (room >= 6) finisher.minutes = Math.floor(room); else finisher = undefined; shortened = true; }
  // keep a full session: trim accessory sets to 2 before removing any exercise
  for (const it of [...items].reverse()) { while (est() > o.minutes && !it.anchor && it.sets > 2) { it.sets--; it.reps = it.reps.slice(0, it.sets); shortened = true; } }
  for (const drop of ['pair2', 'core', 'carry', 'pair', 'power']) { while (est() > o.minutes) { const i = items.findIndex(x => x.slot === drop && !x.anchor); if (i < 0) break; items.splice(i, 1); shortened = true; } }
  while (est() > o.minutes) { const a = items.find(x => x.anchor); if (!a || a.sets <= 2) break; a.sets--; a.reps = a.reps.slice(0, a.sets); shortened = true; }
  if (o.readiness !== 'normal') {
    for (const it of items) {
      const n = scaledSets(it.sets, o.readiness);
      if (n === it.sets) continue;
      const base = it.reps[it.reps.length - 1] ?? it.reps[0] ?? 8;
      it.reps = Array.from({ length: n }, (_, i) => it.reps[i] ?? base);
      it.sets = n;
    }
  }
  if (shortened) reasons.push('SHORTENED');
  if (pos.block.deload) reasons.push('DELOAD');
  if (returning) reasons.push('RETURN');
  if (items.some(i => i.reasons.includes('LEGS_EASY'))) reasons.push('LEGS_EASY');
  if (o.readiness === 'beat') reasons.push('BEAT_UP');
  if (o.readiness === 'fresh') reasons.push('FRESH');
  separateGrip(d, items);
  const anchor = items.find(i => i.anchor);
  const why = kind === 'wod' ? `${pos.block.name} block, week ${pos.week}: conditioning WOD. Warm up, then one ${d.formats.find(f => f.id === finisher?.formatId)?.name ?? ''} piece.` : `${pos.block.name} block, week ${pos.week}: ${tmpl.name}. ` + (anchor ? `${anchor.name} is your anchor${anchor.reasons.includes('REP_LADDER') ? ', one more rep than last time' : ''}. ` : '') +
    ([...new Set(reasons)].map(c => d.reasons[c]).filter(Boolean)[0] ?? `Leave ${pos.block.rir} in the tank on each set.`);
  const code = o.code ?? (kind === 'wod' ? 'C' : 'S');
  const base = { kind, code, date: o.date, dayName: kind === 'wod' ? 'WOD' : tmpl.name, programId: prog.id, blockName: pos.block.name, week: pos.week, deload: pos.block.deload, readiness: o.readiness, minutes: o.minutes, items, finisher, why, reasons: [...new Set(reasons)] };
  const fitted = fitSession({ ...base, blocks: buildBlocks(d, p, st, o, base, used) }, o.minutes);
  for (const b of fitted.blocks) {
    const rounds = b.rounds ?? b.clock.rounds ?? (b.formatId === 'flow' ? (b.kind === 'cooldown' ? 1 : 2) : undefined);
    const info = describeFormat(b.formatId, b.clock, b.exercises.length, rounds, b.restSec);
    b.formatName = info.name;
    b.summary = info.summary;
    b.howTo = info.howTo;
  }
  for (const b of fitted.blocks) for (const ex of b.exercises) ex.load = ownedOrNone(p, ex.load);
  if (!fitted.nameLocked) fitted.dayName = workoutName(fitted, o.seed ?? 0, prog.id);
  fitted.why = coachNote(fitted, st);
  return ensureWarmup(d, p, fitted);
}

/** How many working moves a session of this length should carry. Warm-up is extra. */
export function moveCap(minutes: number) {
  if (minutes < 35) return 4;
  if (minutes < 50) return 6;
  return 7;
}

/** Keep a day to one style: two straight lifts and one accessory pair, fewer when time is short. */
export function focusWork(items: SessionItem[], minutes: number, kind: SessionKind): SessionItem[] {
  if (kind === 'wod') return items.slice(0, Math.min(2, moveCap(minutes)));
  const reserve = minutes >= 50 ? 3 : minutes >= 40 ? 2 : 0;
  const cap = Math.max(3, moveCap(minutes) - reserve);
  const main = items.filter(i => i.anchor || i.slot === 'primary' || i.slot === 'power').slice(0, 2);
  const pair = items.filter(i => !main.includes(i) && (i.slot === 'pair' || i.slot === 'pair2')).slice(0, 2);
  const rest = items.filter(i => !main.includes(i) && !pair.includes(i));
  const out = [...main, ...pair];
  for (const extra of rest) {
    if (out.length >= cap) break;
    out.push(extra);
  }
  return out.slice(0, cap);
}

export function ensureWarmup(d: Data, p: Profile, session: Session): Session {
  let warm = session.blocks.find(b => b.kind === 'warmup');
  if (!warm) {
    warm = { id: 'warmup', kind: 'warmup', title: 'Warm-up', formatId: 'flow', formatName: 'Warm-up', summary: 'Easy', howTo: ['Easy pace. Get warm, not tired.'], clock: { mode: 'countup', minutes: 5 }, rounds: 2, exercises: [] };
    session.blocks.unshift(warm);
  }
  const lead = session.items[0] ?? session.blocks.find(b => b.kind === 'main')?.exercises[0];
  const pat = lead ? exById(d, lead.exerciseId)?.pattern : undefined;
  const has = (pattern?: string) => !!pattern && warm!.exercises.some(e => exById(d, e.exerciseId)?.pattern === pattern);
  if (pat && !has(pat)) {
    const easy = d.exercises.find(e => e.pattern === pat && e.level <= 2 && !e.ballistic && e.id !== lead?.exerciseId) ?? exById(d, lead!.exerciseId);
    if (easy) {
      const light = easy.usesBag ? snapToBag(easy, startEliMax(p) * 0.35, p, d.factors) : null;
      warm.exercises.unshift({ exerciseId: easy.id, name: easy.name, sets: 2, reps: [8, 8], dose: easy.dose, cue: easy.cue, load: light?.fits ? light.load : undefined });
    }
  }
  if (warm.exercises.length < 2) {
    const extra = d.exercises.find(e => e.level <= 1 && !e.ballistic && !warm!.exercises.some(x => x.exerciseId === e.id));
    if (extra) warm.exercises.push({ exerciseId: extra.id, name: extra.name, sets: 2, reps: [8, 8], dose: extra.dose, cue: extra.cue });
  }
  for (const ex of warm.exercises) {
    if (ex.sets < 2) { ex.sets = 2; ex.reps = [ex.reps[0] ?? 8, ex.reps[0] ?? 8]; }
  }
  return session;
}

function ownedOrNone(p: Profile, load: SessionItem['load']) {
  if (!load) return load;
  const owned = ownedEquipment(p, false);
  if (owned.some(l => l.weight === load.weight)) return load;
  return owned[0];
}

const GRIP_HOLDS = new Set(['handles', 'suitcase', 'offset']);

function metconMinutes(formatId: string) {
  if (formatId === 'tabata') return 16;
  if (formatId === 'emom' || formatId === 'e2mom' || formatId === 'deathby') return 16;
  if (formatId === 'chipper') return 15;
  return 20;
}

/** A heavy carry does not follow a max-grip pull. Bubble the carry later, or ahead of that pull. */
function separateGrip(d: Data, items: SessionItem[]) {
  const ex = (it: SessionItem) => exById(d, it.exerciseId);
  for (let pass = 0; pass < items.length; pass++) {
    let moved = false;
    for (let i = 1; i < items.length; i++) {
      const prev = ex(items[i - 1]);
      const cur = ex(items[i]);
      if (!(prev?.pattern === 'pull' && GRIP_HOLDS.has(prev.hold) && cur?.pattern === 'carry')) continue;
      if (i < items.length - 1) {
        const tmp = items[i]; items[i] = items[i + 1]; items[i + 1] = tmp;
      } else {
        const tmp = items[i - 1]; items[i - 1] = items[i]; items[i] = tmp;
      }
      moved = true;
    }
    if (!moved) break;
  }
}

function shellBlock(id: string, kind: WorkoutBlock['kind'], formatId: string, minutes: number): WorkoutBlock {
  return { id, kind, title: id, formatId, formatName: id, summary: '', howTo: [], clock: { mode: 'steady', minutes }, exercises: [] };
}

/** Build any session kind and fit it to the requested minutes. */
export function buildPlanned(d: Data, p: Profile, st: AppState, o: { date: string; minutes: number; code: SessionCode; readiness?: Readiness }): Session {
  const readiness = o.readiness ?? 'normal';
  if (o.code === 'S' || o.code === 'C') return buildSession(d, p, st, { date: o.date, minutes: o.minutes, readiness, kind: o.code === 'C' ? 'wod' : 'full', code: o.code });
  const formatId = o.code === 'H' ? 'racesim' : o.code === 'I' ? 'intervals' : o.code === 'L' ? 'ruck_long' : 'run_easy';
  const draft: Session = {
    kind: 'wod', code: o.code, date: o.date, dayName: o.code, programId: p.programId, blockName: 'Base', week: 1, deload: false,
    readiness, minutes: o.minutes, items: [], why: '', reasons: [],
    blocks: [shellBlock('warmup', 'warmup', 'flow', 5), shellBlock('main', 'main', formatId, 20), shellBlock('cooldown', 'cooldown', 'flow', 3)],
  };
  draft.why = coachNote(draft);
  return fitSession(draft, o.minutes);
}

/** First-time ELI ceiling from experience: beginner 0.25, intermediate 0.35, advanced 0.5 of bodyweight-equivalent. */
export function startEliMax(p: Profile) { return [0.25, 0.35, 0.5][p.experience - 1]; }

function primaryPattern(tmpl: { slots: string[] }) {
  return tmpl.slots.find(s => s.startsWith('primary:'))?.split(':')[1];
}

function buildFinisher(d: Data, p: Profile, st: AppState, o: BuildOpts, formatId: string, used: Set<string>, r: () => number, hybrid: boolean, count = 3, dayPattern?: string): Finisher {
  const fmt = d.formats.find(f => f.id === formatId)!;
  const banned = new Set<string>(dayPattern === 'hinge' || dayPattern === 'hpress' || dayPattern === 'vpress' ? ['squat'] : []);
  const pool = d.exercises.filter(e => ['locomotion', 'carry', 'lunge', 'core', 'shoulder', 'complex', 'squat', 'hinge', 'hpress', 'vpress'].includes(e.pattern) && !banned.has(e.pattern) && !used.has(e.id) && e.level <= 3 &&
    isEligible(e, p, st, o.date, o.readiness, o.extraExclude ?? []) &&
    !(fmt.rules.banPatterns ?? []).includes(e.pattern) && !(fmt.rules.banOverhead && e.overhead));
  const avoid = new Set([...used].map(id => exById(d, id)?.pattern).filter((p): p is string => !!p));
  const pick = (pred: (e: Exercise) => boolean) => {
    let c = pool.filter(e => pred(e) && !used.has(e.id));
    const fresh = c.filter(e => !avoid.has(e.pattern));
    if (fresh.length) c = fresh;
    if (!c.length) return undefined;
    const e = c[Math.floor(r() * c.length)];
    used.add(e.id);
    avoid.add(e.pattern);
    return e;
  };
  let picks: (Exercise | undefined)[];
  if (formatId === 'racesim' || (hybrid && formatId === 'ruckhybrid')) picks = [pool.find(e => e.id === 'run'), pick(e => e.id === 'walking_lunge_front_load' || e.id === 'walking_lunge_shoulder'), pick(e => e.pattern === 'carry'), pick(e => e.id === 'bag_over_burpee_shuttle' || e.id === 'sandbag_burpee_over')];
  else {
    const lead = dayPattern === 'hinge'
      ? (e: Exercise) => e.pattern === 'hinge' || e.pattern === 'carry'
      : dayPattern === 'hpress' || dayPattern === 'vpress'
        ? (e: Exercise) => e.pattern === 'shoulder' || e.pattern === 'hpress' || e.pattern === 'vpress' || e.pattern === 'core'
        : dayPattern === 'lunge'
          ? (e: Exercise) => e.pattern === 'lunge' || e.pattern === 'core'
          : (e: Exercise) => !e.ballistic && (e.pattern === 'squat' || e.pattern === 'lunge');
    picks = [pick(lead), pick(e => e.pattern === 'carry' || e.pattern === 'core' || e.pattern === dayPattern), pick(e => e.pattern === 'core' || e.pattern === 'carry'), ...(count > 3 ? [pick(e => e.pattern === 'shoulder' || e.pattern === 'complex' || (dayPattern !== 'hinge' && e.pattern === 'lunge'))] : [])];
  }
  const exs = picks.filter(Boolean) as Exercise[];
  if (fmt.rules.requireNonBallistic && !exs.some(e => !e.ballistic)) { const nb = pick(e => !e.ballistic && !banned.has(e.pattern)); if (nb) exs.push(nb); }
  const minutes = formatId === 'tabata' ? 4 * Math.max(1, Math.min(3, exs.length)) : formatId === 'racesim' || formatId === 'ruckhybrid' ? 20 : 12;
  const items = exs.map(e => {
    const s = e.usesBag ? snapToBag(e, startEliMax(p) * 0.8, p, d.factors) : null;
    const amount = e.dose === 'distance' ? (e.id === 'run' ? '400 m' : '25 m') : e.dose === 'time' ? '30 s' : formatId === 'tabata' ? 'max reps' : formatId === 'emom' || formatId === 'intervals' ? '8 reps' : '10 reps';
    return { exerciseId: e.id, name: e.name, amount, load: s?.load };
  });
  return { formatId, minutes, items };
}
export { addDays };

export type Units = 'lb' | 'kg';
export type Rating = 'easy' | 'right' | 'hard';
export type Readiness = 'fresh' | 'normal' | 'beat';
export type Goal = 'general' | 'strength' | 'hybrid' | 'ruck';
export type SessionCode = 'S' | 'C' | 'I' | 'E' | 'L' | 'H' | 'R';
export interface Bag { id: string; name: string; weight: number; handles: boolean; adjustable: boolean; minFill?: number; maxFill?: number; step?: number }
export interface Kettlebell { id: string; weight: number }
/** A sandbag with kettlebell-style handles. Its own implement, with its own owned weights. */
export interface KbSandbag { id: string; weight: number }
export type Equipment = 'sandbag' | 'kettlebell' | 'kettlebell-sandbag' | 'bodyweight';
export interface Profile {
  units: Units; bodyweight: number; bags: Bag[]; kettlebells: Kettlebell[]; kbSandbags?: KbSandbag[];
  experience: 1 | 2 | 3; programId: string; eventDate?: string; startDate: string;
  daysPerWeek: number; sessionMinutes: number; excluded: string[]; painAreas: string[]; unlockAdvanced: boolean; restCompound?: number; restAccessory?: number;
  name?: string; notify?: boolean; favorites?: string[]; trainingDays?: number[]; preferredTypes?: string[];
  goal?: Goal; variety?: 'strict' | 'mix'; ruckConservative?: boolean; paceRun?: number;
  dumbbells?: Kettlebell[];
  /** Plates or a vest used for rucking, separate from the sandbags. */
  ruckPlates?: Kettlebell[];
  pullupBar?: boolean;
  bands?: boolean;
  plyoBox?: boolean;
  machines?: string[];
  bodyweightOnly?: boolean;
}
export interface Exercise { id: string; name: string; pattern: string; hold: string; stance: string; plane: string; level: number; ballistic: boolean; overhead: boolean; needsHandles: boolean; usesBag: boolean; equipment?: Equipment; dose: 'reps' | 'time' | 'distance'; cue: string; demoSearch: string; ladder: string; videoUrl?: string; muscles?: string[] }
export interface Ladder { id: string; pattern: string; rungs: string[] }
export interface Factors { position: Record<string, number>; stance: Record<string, number>; plane: Record<string, number>; grip: Record<string, number> }
export interface EngineCfg { eliCapPct: number; returnAfterDays: number; returnVolumePct: number; beatUpVolumeCut: number; painExcludeDays: number; weeklyHardSets: Record<string, [number, number]>; rest?: { compound: number; accessory: number } }
export interface Block { name: string; weeks: number; repRange: [number, number]; rir: number; focus: string; deload: boolean }
export interface DayTemplate { name: string; slots: string[]; finisherFormats: string[] }
export interface Program {
  id: string; name: string; weeks: number; daysPerWeek: number; countBackFromEvent?: boolean;
  blocks: Block[]; dayTemplates: DayTemplate[]; default?: boolean;
  pitch?: string; who?: string; split?: string; formats?: string[]; progression?: string; deloadNote?: string;
  goal?: Goal; splits?: Partial<Record<string, SessionCode[]>>;
}
export interface Format { id: string; name: string; timer: 'rest' | 'countdown' | 'countup' | 'interval'; desc: string; rules: { banPatterns?: string[]; banOverhead?: boolean; requireNonBallistic?: boolean; technicalFirst?: boolean } }
export interface Load { bagId: string; bagName: string; weight: number; handles: boolean }
export interface PatternState { rung: number; reps: number[]; weight?: number; lastEli?: number; missStreak: number; pendingRungUp?: boolean; blockName?: string; tempo?: boolean; extraSets?: number; bigJump?: boolean }
export interface SessionItem {
  slot: string; exerciseId: string; name: string; ladder: string; load?: Load; eli?: number;
  sets: number; reps: number[]; dose: 'reps' | 'time' | 'distance'; amount?: number; reasons: string[]; anchor?: boolean;
}
export interface Finisher { formatId: string; minutes: number; items: { exerciseId: string; name: string; amount: string; load?: Load }[] }
export type ClockMode = 'rest' | 'emom' | 'amrap' | 'fortime' | 'tabata' | 'countup' | 'interval' | 'steady';
export interface ClockCfg { mode: ClockMode; minutes: number; window?: number; work?: number; rest?: number; rounds?: number; ready?: number; names?: string[] }
export interface BlockExercise { exerciseId: string; name: string; sets: number; reps: number[]; dose: 'reps' | 'time' | 'distance'; amount?: number | string; load?: Load; setWeights?: number[]; cue: string; itemIdx?: number; tag?: string }
export interface WorkoutBlock { id: string; kind: 'warmup' | 'main' | 'finisher' | 'cooldown'; title: string; formatId: string; formatName: string; summary: string; howTo: string[]; clock: ClockCfg; restSec?: number; rounds?: number; exercises: BlockExercise[] }
export type SessionKind = 'full' | 'wod';
export interface Session { kind?: SessionKind; code?: SessionCode; blocks: WorkoutBlock[]; date: string; dayName: string; nameLocked?: boolean; programId: string; blockName: string; week: number; deload: boolean; readiness: Readiness; minutes: number; items: SessionItem[]; finisher?: Finisher; why: string; reasons: string[]; cardio?: CardioPlan }
export interface CardioPlan { kind: 'run' | 'ruck' | 'walk'; mode: 'steady' | 'intervals' | 'runwalk' | 'sim'; minutes: number; meters?: number; loadLb?: number; paceTarget?: string; reps?: { workSec?: number; workM?: number; restSec: number; n: number }; cues: string[] }
export interface ItemResult { exerciseId: string; ladder: string; repsDone: number[]; rating?: Rating; pain?: string; deload?: boolean }
export interface LogEntry {
  id: string; date: string; kind: 'session' | 'offplan'; session?: Session; results?: ItemResult[]; note?: string;
  offplan?: { type: string; minutes: number; effort: 'low' | 'moderate' | 'hard'; distanceM?: number; ruck?: number; kcal?: number };
  finisherScore?: string; title?: string; volume?: number; kcal?: number; xp?: number; seconds?: number; sets?: number; distanceM?: number; liked?: boolean; photo?: string;
  /** Health Connect record ids for this workout, so a delete can remove the same session. */
  health?: { sessionId: string; distanceId?: string; caloriesId?: string; start?: string; end?: string };
}
export interface SavedWorkout { id: string; name: string; exerciseIds: string[]; created: string }
export interface WeightPoint { date: string; weight: number }
export interface AppState { patterns: Record<string, PatternState>; paused: Record<string, string>; weekSetAdj: number; weekAdjFor?: string; log: LogEntry[]; workouts?: SavedWorkout[]; weightLog?: WeightPoint[] }
export interface Data { exercises: Exercise[]; ladders: Ladder[]; factors: Factors; engine: EngineCfg; programs: Program[]; formats: Format[]; reasons: Record<string, string> }

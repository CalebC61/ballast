import { createContext, useContext, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { AppState, Profile } from './engine';
import type { Clock } from './useClock';
import type { Screen } from './route';
import type { ActiveRun, Today } from './today';
import type { WeekPlan } from './week';

export interface Toast { text: string; undo?: () => void }
export interface AppCtx {
  profile: Profile;
  setProfile: Dispatch<SetStateAction<Profile>>;
  state: AppState;
  setState: Dispatch<SetStateAction<AppState>>;
  today: Today | null;
  setToday: Dispatch<SetStateAction<Today | null>>;
  run: ActiveRun | null;
  setRun: Dispatch<SetStateAction<ActiveRun | null>>;
  week: WeekPlan | null;
  setWeek: Dispatch<SetStateAction<WeekPlan | null>>;
  route: Screen;
  go: (s: Screen) => void;
  back: () => void;
  clock: Clock;
  toast: (t: Toast) => void;
}

const C = createContext<AppCtx | null>(null);
export function AppProvider({ value, children }: { value: AppCtx; children: ReactNode }) {
  return <C.Provider value={value}>{children}</C.Provider>;
}
export function useApp() {
  const v = useContext(C);
  if (!v) throw new Error('Ballast is not ready');
  return v;
}

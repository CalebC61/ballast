import type { BlockExercise } from './engine';
import { doseParts } from './plan';

export function Rx({ ex, units, hideSets = false }: { ex: BlockExercise; units: string; hideSets?: boolean }) {
  const d = doseParts(ex);
  return (
    <div className="rx">
      {!hideSets && d.sets && <span className="sets">{d.sets}</span>}
      <span className="work">{d.work}</span>
      {d.load && <span className="load">{d.load} {units}</span>}
    </div>
  );
}

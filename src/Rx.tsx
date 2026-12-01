import type { BlockExercise } from './engine';
import { doseParts } from './plan';

export function Rx({ ex, units }: { ex: BlockExercise; units: string }) {
  const d = doseParts(ex);
  return (
    <div className="rx">
      {d.sets && <span className="sets">{d.sets}</span>}
      <span className="work">{d.work}</span>
      {d.load && <span className="load">{d.load} {units}</span>}
    </div>
  );
}

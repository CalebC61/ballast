import type { ReactNode } from 'react';
import { DATA, exById } from './engine';
import { demoClips, thumbUrl, youtubeIntentUrl, youtubeWatchUrl } from './demo';
import { isNativeApp, openExternal } from './native';
import { Glyph } from './icons';

function onAndroid() {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

/** The first clip for a move, when the library has one. */
const NO_STILL = new Set(['sandbag_box_squat', 'upright_row', 'shoulder_squat']);

export function moveClip(exerciseId?: string) {
  if (!exerciseId || NO_STILL.has(exerciseId)) return undefined;
  const lib = exById(DATA, exerciseId);
  if (!lib) return undefined;
  return demoClips(lib)[0];
}

/** A square thumbnail. A video still when one exists, otherwise a neutral pattern tile. */
export function MoveThumb({ exerciseId, name, pattern, size = 48 }: { exerciseId?: string; name?: string; pattern?: string; size?: number }) {
  const clip = moveClip(exerciseId);
  const style = { width: size, height: size };
  if (clip) {
    return (
      <a
        className="movethumb"
        data-testid="demo-thumb"
        href={youtubeWatchUrl(clip.id)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open ${clip.title || name || 'demo'} on YouTube`}
        style={style}
        onClick={event => {
          event.stopPropagation();
          if (isNativeApp()) {
            event.preventDefault();
            void openExternal(youtubeWatchUrl(clip.id));
            return;
          }
          if (!onAndroid()) return;
          event.preventDefault();
          window.location.assign(youtubeIntentUrl(clip.id));
        }}
      >
        <img src={thumbUrl(clip.id)} alt="" />
      </a>
    );
  }
  return (
    <span className="movethumb plain" style={style} aria-hidden>
      <Glyph pattern={pattern} size={Math.round(size * 0.62)} name={name} />
    </span>
  );
}

/** One list row: thumbnail, name, a muted dose line. */
export function ExerciseLine({
  exerciseId, name, pattern, detail, onOpen, trailing, testId,
}: {
  exerciseId?: string;
  name: string;
  pattern?: string;
  detail?: string;
  onOpen?: () => void;
  trailing?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="exrow" data-testid={testId}>
      <MoveThumb exerciseId={exerciseId} name={name} pattern={pattern} size={32} />
      {onOpen ? (
        <button className="mid" data-testid="exercise-open" onClick={onOpen}>
          <b className="ename" data-testid="move-name">{name}</b>
          {detail && <div className="small muted dose">{detail}</div>}
        </button>
      ) : (
        <div className="mid">
          <b className="ename" data-testid="move-name">{name}</b>
          {detail && <div className="small muted dose">{detail}</div>}
        </div>
      )}
      {trailing}
    </div>
  );
}

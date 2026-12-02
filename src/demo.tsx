import demos from './data/demos.json';
import { isNativeApp, openExternal } from './native';
import { demoUrl } from './track';

export interface DemoClip { id: string; title: string; url: string }

const CLIPS = demos as Record<string, DemoClip[]>;

const TITLE_CARD = /greatest|what happened|for a year|how to perform|shoulder exercises|you won.t|workout routine|exercises ever/i;

/** A produced title card, or a squat still on a move that is not a squat. */
export function clipFits(pattern: string | undefined, title: string) {
  if (TITLE_CARD.test(title)) return false;
  if (pattern && pattern !== 'squat' && pattern !== 'lunge' && /squat/i.test(title)) return false;
  return true;
}

/** The same lookup the Library uses when a move is searched. */
export function demoClips(ex: { id?: string; name: string; videoUrl?: string; pattern?: string }): DemoClip[] {
  const fromUrl = youtubeClip(ex.videoUrl, ex.name);
  const rows = fromUrl ? [fromUrl] : (ex.id ? (CLIPS[ex.id] ?? []) : []);
  return rows.filter(c => clipFits(ex.pattern, c.title));
}

export function youtubeClip(url: string | undefined, title: string): DemoClip | undefined {
  if (!url) return;
  const id = url.match(/(?:youtu\.be\/|v=|embed\/)([\w-]{11})/)?.[1];
  if (!id) return;
  return { id, title, url: youtubeWatchUrl(id) };
}

export function thumbUrl(id: string) {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export function youtubeWatchUrl(id: string) {
  return `https://www.youtube.com/watch?v=${id}`;
}

/** Android Chrome hands this to the YouTube app, and opens the watch page when that app is missing. */
export function youtubeIntentUrl(id: string) {
  const watch = youtubeWatchUrl(id);
  return `intent://www.youtube.com/watch?v=${id}#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=${encodeURIComponent(watch)};end`;
}

function onAndroid() {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

/** Thumbnails for one move. A tap leaves the app and opens that video on YouTube. */
export function DemoThumbs({ exercise }: { exercise: { id?: string; name: string; videoUrl?: string; equipment?: string; usesBag?: boolean } }) {
  const clips = demoClips(exercise);
  if (!clips.length) {
    return <a className="pilllink" data-testid="video-fallback" href={demoUrl(exercise)} target="_blank" rel="noopener noreferrer">Watch demo</a>;
  }
  return (
    <div className="demorow" data-testid="demo-thumbs">
      {clips.map(c => (
        <a
          key={c.id}
          className="demothumb"
          data-testid="demo-thumb"
          href={youtubeWatchUrl(c.id)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${c.title || exercise.name} on YouTube`}
          onClick={event => {
            if (isNativeApp()) {
              event.preventDefault();
              void openExternal(youtubeWatchUrl(c.id));
              return;
            }
            if (!onAndroid()) return;
            event.preventDefault();
            window.location.assign(youtubeIntentUrl(c.id));
          }}
        >
          <img src={thumbUrl(c.id)} alt="" />
          <span>{c.title || exercise.name}</span>
        </a>
      ))}
    </div>
  );
}

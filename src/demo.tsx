import { useState } from 'react';
import demos from './data/demos.json';
import { demoUrl } from './track';

export interface DemoClip { id: string; title: string; url: string }

const CLIPS = demos as Record<string, DemoClip[]>;

/** The same lookup the Library uses when a move is searched. */
export function demoClips(ex: { id?: string; name: string; videoUrl?: string }): DemoClip[] {
  const fromUrl = youtubeClip(ex.videoUrl, ex.name);
  if (fromUrl) return [fromUrl];
  return ex.id ? (CLIPS[ex.id] ?? []) : [];
}

export function youtubeClip(url: string | undefined, title: string): DemoClip | undefined {
  if (!url) return;
  const id = url.match(/(?:youtu\.be\/|v=|embed\/)([\w-]{11})/)?.[1];
  if (!id) return;
  return { id, title, url: `https://www.youtube.com/watch?v=${id}` };
}

export function thumbUrl(id: string) {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** Thumbnails for one move. A YouTube search link stands in when none were found. */
export function DemoThumbs({ exercise }: { exercise: { id?: string; name: string; videoUrl?: string; equipment?: string; usesBag?: boolean } }) {
  const clips = demoClips(exercise);
  const [open, setOpen] = useState<string | null>(null);
  if (!clips.length) {
    return <a className="pilllink" data-testid="video-fallback" href={demoUrl(exercise)} target="_blank" rel="noreferrer">Watch demo</a>;
  }
  return (
    <div className="demorow" data-testid="demo-thumbs">
      {clips.map(c => (
        <button key={c.id} type="button" className="demothumb" data-testid="demo-thumb" onClick={() => setOpen(open === c.id ? null : c.id)}>
          <img src={thumbUrl(c.id)} alt="" />
          <span>{c.title || exercise.name}</span>
        </button>
      ))}
      {open && (
        <div className="demoplay">
          <iframe title={exercise.name} src={`https://www.youtube.com/embed/${open}`} allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen />
          <a href={`https://www.youtube.com/watch?v=${open}`} target="_blank" rel="noreferrer">Open on YouTube</a>
        </div>
      )}
    </div>
  );
}

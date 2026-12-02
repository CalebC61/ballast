import { DATA, exById } from './engine';
import photos from './data/photos.json';
import phosphor from './data/phosphor.json';

export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill="#00D4FF" />
      <rect x="8" y="12" width="16" height="12" rx="5" fill="#111" />
      <path d="M12 12c0-2.4 1.8-4 4-4s4 1.6 4 4" stroke="#111" strokeWidth="2.2" fill="none" />
    </svg>
  );
}

function Ico({ d, size = 24 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export const IconTrain = () => <Ico d="M6 9h12v8a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V9zM9 9V7a3 3 0 0 1 6 0v2M8 13h8" />;
export const IconProgress = () => <Ico d="M4 19V11M10 19V5M16 19v-6M22 19H2" />;
export const IconFeed = () => <Ico d="M5 8a7 7 0 0 1 14 0c0 5 2 6.5 2 6.5H3S5 13 5 8zM9 19a3 3 0 0 0 6 0" />;
export const IconLibrary = () => <Ico d="M5 5h6v14H5zM13 5h6v14h-6z" />;
export const IconProfile = () => <Ico d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zM5 20a7 7 0 0 1 14 0" />;
export const IconGear = () => <Ico d="M12 15.5a3.5 3.5 0 1 0-3.5-3.5A3.5 3.5 0 0 0 12 15.5zM12 3.5v2M12 18.5v2M4.8 6.2l1.5 1.5M17.7 16.3l1.5 1.5M3.5 12h2M18.5 12h2M4.8 17.8l1.5-1.5M17.7 7.7l1.5-1.5" />;
export const IconBack = () => <Ico d="M15 5 8 12l7 7" />;
export const IconPlus = ({ size = 22 }: { size?: number }) => <Ico size={size} d="M12 5v14M5 12h14" />;
export const IconGenerate = () => <Ico d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />;
export const IconRun = () => <Ico d="M14 5a2 2 0 1 0-2-2M4 20l4-5 2 2 5-7 4 3" />;
export const IconRuck = () => <Ico d="M8 7h8v12H8zM9 7V5h6v2M10 11h4M10 15h4" />;
export const IconTimer = () => <Ico d="M12 8v5l3 2M12 21a8 8 0 1 0-8-8M12 3v2" />;
export const IconDots = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
    <circle cx="6" cy="12" r="1.7" fill="currentColor" />
    <circle cx="12" cy="12" r="1.7" fill="currentColor" />
    <circle cx="18" cy="12" r="1.7" fill="currentColor" />
  </svg>
);
export const IconSearch = () => <Ico d="M11 18a7 7 0 1 0-7-7 7 7 0 0 0 7 7zM20 20l-3.5-3.5" />;
export const IconHeart = ({ on }: { on?: boolean }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
    <path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z" fill={on ? '#00D4FF' : 'none'} stroke={on ? '#00D4FF' : 'currentColor'} strokeWidth="1.7" />
  </svg>
);
export const IconCheck = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
    <path d="M5 12.5 10 17l9-10" />
  </svg>
);
export const IconUp = () => <Ico size={14} d="M6 14l6-6 6 6" />;
export const IconShare = () => <Ico size={18} d="M12 16V4M8 8l4-4 4 4M6 14v5h12v-5" />;

const PHOTO = photos as Record<string, string>;

/** Keep sandbag and kettlebell photos. Barbell and dumbbell shots fall back to the icon. */
export function photoOk(path: string) {
  const file = path.split('/').pop() ?? '';
  if (/barbell|dumbbell|cable|sled|treadmill|box_jump|harness|box_squat/i.test(file)) return false;
  return /kettlebell|goblet/i.test(file);
}
const PATHS = phosphor as Record<string, string>;

function iconKey(pattern?: string) {
  if (pattern === 'locomotion') return 'person-simple-run';
  if (pattern === 'lunge') return 'person-simple-walk';
  if (pattern === 'carry') return 'backpack';
  if (pattern === 'core') return 'person';
  if (pattern === 'power') return 'lightning';
  if (pattern === 'complex') return 'arrows-clockwise';
  if (pattern === 'conditioning') return 'heartbeat';
  return 'barbell';
}

export function Glyph({ pattern = 'squat', size = 48, exerciseId, name }: { pattern?: string; size?: number; exerciseId?: string; name?: string }) {
  const photo = exerciseId && PHOTO[exerciseId] && photoOk(PHOTO[exerciseId]) ? PHOTO[exerciseId] : undefined;
  if (photo) {
    const label = name || (exerciseId ? exById(DATA, exerciseId)?.name : '') || 'Exercise';
    return <img className="moveart" src={`${import.meta.env.BASE_URL}${photo}`} width={size} height={size} alt={label} />;
  }
  return (
    <span className="pattern-icon" style={{ width: size, height: size }} aria-hidden>
      <svg width={Math.round(size * 0.62)} height={Math.round(size * 0.62)} viewBox="0 0 256 256" fill="currentColor">
        <path d={PATHS[iconKey(pattern)]} />
      </svg>
    </span>
  );
}

export function BodyFig({ zone }: { zone: string }) {
  const c = (z: string) => (zone === z || zone === 'full' ? '#00D4FF' : '#3a3a3e');
  return (
    <svg width="36" height="64" viewBox="0 0 36 64" aria-hidden>
      <circle cx="18" cy="7" r="5" fill={c('shoulders')} />
      <rect x="4" y="16" width="6" height="16" rx="3" fill={c('arms')} />
      <rect x="26" y="16" width="6" height="16" rx="3" fill={c('arms')} />
      <rect x="11" y="14" width="14" height="8" rx="3" fill={c('shoulders')} />
      <rect x="12" y="22" width="12" height="14" rx="3" fill={c('core')} />
      <rect x="12" y="20" width="5" height="12" rx="2" fill={c('back')} opacity={zone === 'back' ? 1 : 0} />
      <rect x="11" y="38" width="6" height="18" rx="3" fill={c('legs')} />
      <rect x="19" y="38" width="6" height="18" rx="3" fill={c('legs')} />
    </svg>
  );
}

export function Ring({ value, size = 54, text }: { value: number; size?: number; text?: string }) {
  const r = 18;
  const circ = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  const dash = circ * pct / 100;
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden>
      <circle cx="22" cy="22" r={r} stroke="#2a2a2e" strokeWidth="3.5" fill="none" />
      <circle cx="22" cy="22" r={r} stroke="#00D4FF" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeDasharray={`${dash} ${circ - dash}`} transform="rotate(-90 22 22)" />
      {text && <text x="22" y="23.5" textAnchor="middle" fontSize="8" fill="#fff" fontWeight="700">{text}</text>}
    </svg>
  );
}

export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill="#D6FF3C" />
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
    <path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z" fill={on ? '#D6FF3C' : 'none'} stroke={on ? '#D6FF3C' : 'currentColor'} strokeWidth="1.7" />
  </svg>
);
export const IconCheck = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
    <path d="M5 12.5 10 17l9-10" />
  </svg>
);
export const IconUp = () => <Ico size={14} d="M6 14l6-6 6 6" />;
export const IconShare = () => <Ico size={18} d="M12 16V4M8 8l4-4 4 4M6 14v5h12v-5" />;

export function Glyph({ pattern = 'squat', size = 48 }: { pattern?: string; size?: number }) {
  const pose = pattern === 'locomotion' ? 'run' : pattern === 'hinge' ? 'hinge' : pattern === 'pull' ? 'pull' : pattern === 'carry' ? 'carry' : pattern === 'core' ? 'core' : (pattern === 'hpress' || pattern === 'vpress' || pattern === 'shoulder') ? 'press' : 'squat';
  const bag = pose === 'press' ? 'M30 14h12v9a4 4 0 0 1-4 4H34a4 4 0 0 1-4-4v-9z' : pose === 'carry' ? 'M38 28h12v10a4 4 0 0 1-4 4H42a4 4 0 0 1-4-4V28z' : pose === 'hinge' ? 'M34 30h14v8a3 3 0 0 1-3 3H37a3 3 0 0 1-3-3v-8z' : 'M26 24h14v10a4 4 0 0 1-4 4H30a4 4 0 0 1-4-4V24z';
  const body = pose === 'run'
    ? 'M24 18l8 6-2 8M22 32l10 4M18 40l8-6'
    : pose === 'hinge'
      ? 'M28 20l12 10M24 42l8-12 10 2'
      : pose === 'pull'
        ? 'M30 16v12M22 22h10M18 28l8 10'
        : pose === 'press'
          ? 'M28 22v14M20 18h16M22 36h10'
          : pose === 'core'
            ? 'M16 34h24M28 22v8'
            : 'M28 20v10M22 38l6-8 6 8M20 24h8';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="glyph">
      <rect width="64" height="64" rx="16" fill="#16180f" />
      <circle cx={pose === 'hinge' ? 30 : 26} cy={pose === 'core' ? 24 : 16} r="4" fill="#D6FF3C" />
      <path d={body} stroke="#f4f4f4" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={bag} fill="#D6FF3C" />
    </svg>
  );
}

export function BodyFig({ zone }: { zone: string }) {
  const c = (z: string) => (zone === z || zone === 'full' ? '#D6FF3C' : '#3a3a3e');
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
      <circle cx="22" cy="22" r={r} stroke="#D6FF3C" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeDasharray={`${dash} ${circ - dash}`} transform="rotate(-90 22 22)" />
      {text && <text x="22" y="23.5" textAnchor="middle" fontSize="8" fill="#fff" fontWeight="700">{text}</text>}
    </svg>
  );
}

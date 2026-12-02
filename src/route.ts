export type TabName = 'train' | 'progress' | 'feed' | 'library' | 'profile';

export type Screen =
  | { name: 'train'; sheet?: boolean }
  | { name: 'progress' }
  | { name: 'feed' }
  | { name: 'library'; sheet?: boolean }
  | { name: 'profile'; section?: 'training' | 'gear' | 'data' | 'equipment' }
  | { name: 'privacy' }
  | { name: 'overview'; menu?: boolean }
  | { name: 'active'; warn?: boolean }
  | { name: 'logging'; focus?: 'rest' | 'loads' }
  | { name: 'replace' }
  | { name: 'save' }
  | { name: 'summary'; id?: string }
  | { name: 'share'; id?: string }
  | { name: 'cardio'; kind?: 'run' | 'jog' | 'ruck' | 'hiit'; date?: string }
  | { name: 'exercise'; id?: string }
  | { name: 'manual'; forDate?: string };

const TABS: TabName[] = ['train', 'progress', 'feed', 'library', 'profile'];

export function isTab(name: Screen['name']): name is TabName {
  return (TABS as string[]).includes(name);
}

export function fromHash(raw: string): Screen {
  const h = raw.replace(/^#\/?/, '');
  const [head, id, extra] = h.split('/');
  switch (head) {
    case 'progress': return { name: 'progress' };
    case 'feed': return { name: 'feed' };
    case 'library': return { name: 'library' };
    case 'library-new': return { name: 'library', sheet: true };
    case 'profile': return { name: 'profile' };
    case 'profile-training': return { name: 'profile', section: 'training' };
    case 'profile-gear': return { name: 'profile', section: 'gear' };
    case 'profile-data': return { name: 'profile', section: 'data' };
    case 'profile-equipment': return { name: 'profile', section: 'equipment' };
    case 'privacy': return { name: 'privacy' };
    case 'overview': return { name: 'overview' };
    case 'menu': return { name: 'overview', menu: true };
    case 'active': return { name: 'active' };
    case 'finish': return { name: 'active', warn: true };
    case 'logging': return { name: 'logging' };
    case 'rest': return { name: 'logging', focus: 'rest' };
    case 'loads': return { name: 'logging', focus: 'loads' };
    case 'replace': return { name: 'replace' };
    case 'save': return { name: 'save' };
    case 'summary': return { name: 'summary', id };
    case 'share': return { name: 'share', id };
    case 'cardio': {
      const kind = id === 'run' || id === 'jog' || id === 'ruck' || id === 'hiit' ? id : undefined;
      return { name: 'cardio', kind, date: extra };
    }
    case 'exercise': return { name: 'exercise', id };
    case 'manual':
    case 'build': return { name: 'manual', forDate: id };
    case 'add': return { name: 'train', sheet: true };
    case 'timer': return { name: 'cardio' };
    case 'log': return { name: 'feed' };
    case 'settings': return { name: 'profile' };
    case 'today':
    case 'train':
    case '': return { name: 'train' };
    default: return { name: 'train' };
  }
}

export function toHash(s: Screen): string {
  switch (s.name) {
    case 'train': return s.sheet ? '#add' : '#train';
    case 'library': return s.sheet ? '#library-new' : '#library';
    case 'profile': return s.section ? `#profile-${s.section}` : '#profile';
    case 'privacy': return '#privacy';
    case 'overview': return s.menu ? '#menu' : '#overview';
    case 'active': return s.warn ? '#finish' : '#active';
    case 'logging': return s.focus === 'rest' ? '#rest' : s.focus === 'loads' ? '#loads' : '#logging';
    case 'summary': return s.id ? `#summary/${s.id}` : '#summary';
    case 'share': return s.id ? `#share/${s.id}` : '#share';
    case 'exercise': return s.id ? `#exercise/${s.id}` : '#exercise';
    case 'manual': return s.forDate ? `#build/${s.forDate}` : '#build';
    case 'cardio': return s.kind ? `#cardio/${s.kind}${s.date ? `/${s.date}` : ''}` : '#cardio';
    default: return `#${s.name}`;
  }
}

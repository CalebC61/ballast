import type { ReactNode } from 'react';

/** First card stays put. The rest sit indented under it, joined by a bracket. */
export function Linked({ children }: { children: ReactNode[] }) {
  const rows = children.filter(c => c != null);
  if (rows.length < 2) return <>{rows}</>;
  const [head, ...tail] = rows;
  return (
    <div className="linkgroup" data-testid="linked-group">
      {head}
      <div className="linkrest">{tail}</div>
    </div>
  );
}

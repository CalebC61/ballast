/** Sweaty-thumb targets. Log, rest and set controls are at least this tall in CSS. */
export const TAP_MIN_PX = 56;
/** A sideways move has to clear this before it replaces or deletes. Small slips do not. */
export const SWIPE_COMMIT_PX = 56;

export function swipeCommit(dx: number): 'replace' | 'delete' | null {
  if (dx >= SWIPE_COMMIT_PX) return 'replace';
  if (dx <= -SWIPE_COMMIT_PX) return 'delete';
  return null;
}

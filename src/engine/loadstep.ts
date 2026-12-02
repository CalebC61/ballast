/** 10% is the normal step. Up to 15% is allowed only as the single next bag the user owns. */
export function classifyJump(prevEli: number, nextEli: number): 'ok' | 'big' | 'block' {
  if (!(prevEli > 0)) return 'ok';
  const ratio = nextEli / prevEli;
  if (ratio <= 1.1 + 1e-9) return 'ok';
  if (ratio <= 1.15 + 1e-9) return 'big';
  return 'block';
}

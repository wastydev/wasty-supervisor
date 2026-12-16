// Progress bar üretici: ▰▰▱▱▱ şeklinde ilerleme çubuğu.
export function makeProgressBar(current, target, segments = 10, filled = '▰', empty = '▱') {
  const safeTarget = target <= 0 ? 1 : target;
  const ratio = Math.min(1, Math.max(0, current / safeTarget));
  const filledCount = Math.round(ratio * segments);
  return filled.repeat(filledCount) + empty.repeat(Math.max(0, segments - filledCount));
}

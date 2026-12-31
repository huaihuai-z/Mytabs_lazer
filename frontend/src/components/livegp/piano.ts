// LiveGP © 2026 bpbd — https://github.com/bpbdq/LiveGP — https://space.bilibili.com/5928152
// Adapted for Mytabs-lazer, see licenses/LiveGP.txt. Original code used with permission.
// MIDI 21–108. Keep a stable view through rests and small phrase changes.
export function pianoRange(
  now: number[],
  next: number[],
  width: number,
  previous?: number[],
) {
  const inside = (n: number) => n >= 21 && n <= 108;
  const held = now.filter(inside),
    preview = next.filter(inside);
  const base = Math.max(17, Math.min(49, Math.floor(width / 26)));
  const focus = held.length ? held : preview.slice(0, 1);
  if (!focus.length && previous) return previous;
  if (!focus.length) focus.push(60);
  let lo = Math.min(...focus),
    hi = Math.max(...focus);
  for (const n of preview) {
    if (Math.max(hi, n) - Math.min(lo, n) > Math.max(base + 6, hi - lo)) break;
    lo = Math.min(lo, n);
    hi = Math.max(hi, n);
  }
  const span = Math.min(87, Math.max(base - 1, hi - lo + 5));
  if (
    previous &&
    lo >= previous[0] &&
    hi <= previous[1] &&
    previous[1] - previous[0] <= span + 8
  )
    return previous;
  const left = Math.max(
    21,
    Math.min(108 - span, Math.round((lo + hi - span) / 2)),
  );
  return [left, left + span];
}

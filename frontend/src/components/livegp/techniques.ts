// LiveGP © 2026 bpbd — https://github.com/bpbdq/LiveGP — https://space.bilibili.com/5928152
// Adapted for Mytabs-lazer, see licenses/LiveGP.txt. Original code used with permission.
// alphaTab bend offsets span 0..60, values are quarter tones.
export function bendAt(points, fraction: number) {
  const offset = fraction * 60;
  let value = points[0].value;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    if (offset >= b.offset) value = b.value;
    else {
      const t =
        Math.max(0, offset - a.offset) / Math.max(1, b.offset - a.offset);
      value = a.value + (b.value - a.value) * t;
      break;
    }
  }
  return value / 2;
}
const unit = (t: number) => Math.max(0, Math.min(t, 1));
const smooth = (t: number) => unit(t) ** 2 * (3 - 2 * unit(t));

export function technique(row, tick: number) {
  const n = row.note,
    beat = n.beat;
  const elapsed = Math.max(0, Math.min(tick, row.end) - row.at);
  const t = unit(elapsed / Math.max(1, row.end - row.at));
  const attack = unit(elapsed / Math.min(360, row.end - row.at));
  const pulse = (1 - attack) ** 2;
  let fret = n.fret,
    offset = 0,
    impact = 0;
  const tags: string[] = [];
  const to = n.slideOutType,
    from = n.slideInType;
  if (from && (!to || t < 0.5)) {
    const dir = from === 1 ? -1 : 1;
    fret +=
      dir *
      Math.min(2, dir < 0 ? Math.max(0, n.fret - 1) : 2) *
      (1 - smooth(t / 0.35));
    tags.push(dir < 0 ? "→" : "←");
  } else if (to) {
    const end =
      to <= 2 ? n.slideTarget?.fret : n.fret + ([3, 6].includes(to) ? 3 : -3);
    if (end != null) {
      fret += (Math.max(0, end) - n.fret) * smooth((t - 0.45) / 0.55);
      tags.push(end > n.fret ? "→" : "←");
    }
  }
  if (n.bendPoints?.length) {
    const bend = bendAt(n.bendPoints, t);
    offset += Math.min(0.42, bend * 0.17);
    tags.push("B" + (bend > 0 ? "+" : "") + Number(bend.toFixed(1)));
  }
  const vibrato = n.vibrato || beat?.vibrato;
  if (vibrato) {
    offset +=
      Math.sin((elapsed * Math.PI) / 120) * (vibrato === 2 ? 0.17 : 0.1);
    tags.push("~");
  }
  if (n.hammerPullOrigin) {
    const hammer = n.fret > n.hammerPullOrigin.fret;
    offset += (hammer ? 0.32 : -0.32) * pulse;
    impact = pulse;
    tags.push(hammer ? "H" : "P");
  }
  if (beat?.slap || beat?.pop || beat?.tap || n.isLeftHandTapped) {
    impact = pulse;
    offset +=
      (beat?.slap ? -0.28 : 0.28) * Math.sin(attack * Math.PI * 3) * pulse;
    tags.push(beat?.slap ? "Slap" : beat?.pop ? "Pop" : "Tap");
  }
  if (!tags.length) return null;
  return {
    fret,
    offset: Math.max(-0.42, Math.min(0.42, offset)),
    impact,
    tag: tags.join(" "),
  };
}

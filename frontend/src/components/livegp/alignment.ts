// LiveGP © 2026 bpbd — https://github.com/bpbdq/LiveGP — https://space.bilibili.com/5928152
// Adapted for Mytabs-lazer, see licenses/LiveGP.txt. Original code used with permission.
// Ticks are performance ticks, so repeated measures have distinct positions.
// GP sync point offsets from alphaTab already include signed FramePadding.
export type SyncPoint = {time:number; audio:number};
export function validPoints(points:SyncPoint[]) {
  return Array.isArray(points) && points.length<=4096 && points.every((p,i)=>
    p && Number.isFinite(p.time) && Number.isFinite(p.audio) && p.time>=0 &&
    (!i || (p.time>points[i-1].time && p.audio>points[i-1].audio)));
}
export function alignment(timeline, padding = 0, lastRate = 1, custom?:SyncPoint[]) {
  let seconds = 0;
  const segments = [],
    anchors = [];
  for (const mb of timeline) {
    let pos = mb.start,
      bpm = mb.tempo;
    for (const change of [...mb.tempoChanges, { tick: mb.end, tempo: bpm }]) {
      if (change.tick > pos) {
        const step = 60 / (960 * bpm);
        segments.push({ tick: pos, time: seconds, step });
        seconds += (change.tick - pos) * step;
      }
      pos = change.tick;
      bpm = change.tempo;
    }
  }
  function locate(rows, key, value) {
    let lo = 0,
      hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid][key] <= value) lo = mid + 1;
      else hi = mid;
    }
    return rows[Math.max(0, lo - 1)];
  }
  function time(tick) {
    const s = locate(segments, "tick", tick);
    return s ? s.time + (tick - s.tick) * s.step : 0;
  }
  function tickAt(t) {
    const s = locate(segments, "time", t);
    return s ? s.tick + (t - s.time) / s.step : 0;
  }
  for (const mb of timeline) {
    mb.seconds = time(mb.start);
    for (const point of mb.masterBar.syncPoints ?? []) {
      const v = point.syncPointValue;
      if (v.barOccurence !== mb.visit - 1) continue;
      const at = mb.start + point.ratioPosition * (mb.end - mb.start);
      anchors.push({
        time: time(at),
        audio: v.millisecondOffset / 1000,
        rate: lastRate,
      });
    }
  }
  if (validPoints(custom)) {
    anchors.length=0;
    for (const {time,audio} of custom) anchors.push({time,audio,rate:lastRate});
  }
  anchors.sort((a, b) => a.time - b.time);
  const points:SyncPoint[]=anchors.map(({time,audio})=>({time,audio}));
  const count = anchors.length;
  if (custom && count && anchors[0].time>0)
    anchors.unshift({time:0,audio:anchors[0].audio-anchors[0].time,rate:1});
  else if (!count || anchors[0].time > 0)
    anchors.unshift({ time: 0, audio: -padding / 44100, rate: 1 });
  for (let i = 0; i + 1 < anchors.length; i++) {
    const a = anchors[i],
      b = anchors[i + 1];
    const ratio = (b.audio - a.audio) / (b.time - a.time);
    a.rate = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  }
  const anchor = (t) => locate(anchors, "time", t);
  const audioAt = (t) => {
    const a = anchor(t);
    return a.audio + (t - a.time) * a.rate;
  };
  return { seconds, time, tickAt, anchors, points, count, anchor, audioAt };
}

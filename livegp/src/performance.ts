// Source bar numbers may recur. All performance intervals use unshifted player ticks.
export function visits(timeline, sections) {
  const byBar = new Map<number, any[]>(),
    runs = [];
  let duration = 0;
  for (const [i, mb] of timeline.entries()) {
    const bar = mb.masterBar.index;
    if (!byBar.has(bar)) byBar.set(bar, []);
    const list = byBar.get(bar);
    mb.order = i;
    mb.visit = list.length + 1;
    list.push(mb);
    const section = sections.filter((s) => s.bar <= bar).at(-1);
    if (
      !i ||
      section !== runs.at(-1).section ||
      timeline[i - 1].masterBar.index + 1 !== bar
    )
      runs.push({
        section,
        bar,
        label: section?.label || "第 " + (bar + 1) + " 小节",
        name: section?.name || "",
        start: mb.start,
        elapsed: duration,
        visit: mb.visit,
      });
    const run = runs.at(-1);
    run.end = mb.end;
    run.last = bar;
    mb.run = run;
    let cursor = mb.start,
      bpm = mb.tempo;
    for (const change of mb.tempoChanges) {
      duration += (change.tick - cursor) / bpm;
      cursor = change.tick;
      bpm = change.tempo;
    }
    duration += (mb.end - cursor) / bpm;
    run.duration = duration - run.elapsed;
  }
  for (let i = timeline.length - 1; i >= 0; i--) {
    const mb = timeline[i],
      next = timeline[i + 1];
    mb.boundary =
      next && next.masterBar.index === mb.masterBar.index + 1
        ? next.boundary
        : mb.end;
  }
  for (const r of runs)
    if (byBar.get(r.bar).length > 1) r.label += " · 第 " + r.visit + " 遍";
  return { byBar, runs: sections.length || runs.length > 1 ? runs : [] };
}

export function atVisit(byBar, bar, around) {
  const list = byBar.get(bar) || [];
  return (
    list.find((x) => x.run === around?.run) ??
    list.find((x) => around && x.boundary === around.boundary) ??
    list.find((x) => x.visit === around?.visit) ??
    list[0]
  );
}

export function projectEvents(events, timeline, carry = false) {
  const result = [];
  const lower = (pos) => {
    let lo = 0,
      hi = events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (events[mid].at < pos) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  for (const mb of timeline) {
    const base = mb.masterBar.start;
    const i = lower(base);
    if (
      carry &&
      mb.order > 0 &&
      timeline[mb.order - 1].masterBar.index >= mb.masterBar.index &&
      events[i]?.at !== base
    )
      result.push({
        ...events[i - 1],
        at: mb.start,
        order: mb.order,
        clear: i === 0,
      });
    for (
      let j = i;
      j < events.length && events[j].at < base + mb.end - mb.start;
      j++
    ) {
      result.push({
        ...events[j],
        at: mb.start + events[j].at - base,
        order: mb.order,
      });
    }
  }
  return result;
}
export function capoRange(tracks) {
  const strings = tracks.filter((t) => t.strings);
  return {
    low: Math.max(-12, ...strings.map((x) => 0 - x.staff.capo)),
    high: Math.min(12, ...strings.map((x) => x.frets - x.max - x.staff.capo)),
  };
}

// v0.3.0 saved boosted defaults alongside manual mixer changes.
export function restoreVolume(t, channel) {
  if (channel.volumeEdited || channel.volume !== 115) return channel.volume;
  return t.drum ||
    (!t.strings &&
      (/vocal|voice|singer|piano|keys|keyboard|人声|主唱|键盘|钢琴|ボーカル|ピアノ/i.test(
        t.t.name,
      ) ||
        t.program < 8))
    ? 100
    : channel.volume;
}

// Store the longest remaining end tick at each index. Searches can stop as soon
// as no earlier note is sounding, without a fixed 100-beat lookback.
export function indexNotes(rows, timeline, strings, pedals = []) {
  rows.sort((a, b) => a.at - b.at);
  const next = new Map();
  let i = timeline.length - 1;
  for (let j = rows.length - 1; j >= 0; j--) {
    const row = rows[j],
      n = row.note;
    while (i > 0 && row.at < timeline[i].start) i--;
    row.end = Math.min(row.end, timeline[i].boundary);
    if (strings && n.string > 0) {
      const later = next.get(n.string);
      row.limit = Math.min(timeline[i].boundary, later?.at ?? Infinity);
      if (later && later.at > row.at) row.end = Math.min(row.end, later.at);
      next.set(n.string, row);
    } else {
      const release = pedals.find((p) => p.at <= row.end && row.end < p.end);
      if (release) row.end = Math.min(release.end, timeline[i].boundary);
      // A new attack releases the preceding sustained key in the same voice.
      if(release && Number.isFinite(n.realValue)){
        const later=next.get(row.voice+":"+n.realValue);
        if(later && later.at>row.at)row.end=Math.min(row.end,later.at);
      }
      if(Number.isFinite(n.realValue))next.set(row.voice+":"+n.realValue,row);
    }
  }
  let max = -Infinity;
  for (const row of rows) {
    max = Math.max(max, row.end);
    row.maxEnd = max;
  }
  return rows;
}
export function noteFrame(rows, tick, voice, linger = 0, melody: Set<any> | null = null) {
  let lo = 0,
    hi = rows.length;
  while (lo < hi) {
    let m = (lo + hi) >> 1;
    if (rows[m].at <= tick) lo = m + 1;
    else hi = m;
  }
  const active = [],
    notes = [],
    future = [],
    visible = (r) => (voice < 0 || r.voice === voice) && (!melody || melody.has(r.note));
  let seenVoices = 0;
  for (let j = lo - 1; j >= 0 && rows[j].maxEnd + linger > tick; j--) {
    const r = rows[j];
    if (!visible(r)) continue;
    if (melody && (seenVoices & (1 << r.voice))) continue;
    seenVoices |= 1 << r.voice;
    const tail = r.note.isStaccato || r.note.isPalmMute ? 0 : linger;
    if (r.end > tick || (tick < r.limit && tick < r.end + tail)) {
      active.push(r);
      notes.push(r.note);
    }
    // Never revive a previous pedal/let-ring note after the melody moves on.
    if (melody && voice >= 0) break;
  }
  for (let j = lo; j < rows.length && future.length < 32; j++) {
    if (rows[j].at > tick + 7680) break;
    if (visible(rows[j])) future.push(rows[j].note);
  }
  return { notes, active, future, index: lo };
}

export function pedalIntervals(track, timeline) {
  const result = [];
  let down = null;
  for (const mb of timeline) {
    const markers = track.t.staves
      .flatMap((st) => st.bars[mb.masterBar.index]?.sustainPedals || [])
      .sort((a, b) => a.ratioPosition - b.ratioPosition);
    for (const m of markers) {
      const at = mb.start + Math.round((mb.end - mb.start) * m.ratioPosition);
      if (m.pedalType === 2) {
        if (down != null) result.push({ at: down, end: at });
        down = null;
      } else down ??= at;
    }
    if (down != null && mb.end === mb.boundary) {
      result.push({ at: down, end: mb.end });
      down = null;
    }
  }
  return result;
}

// alphaTab 1.9 does not emit CC64 for GP pedal marks. Extend note-offs directly
// so repeated keys release before re-attack and no pedal sticks across jumps.
export function syncReleases(A, file, tracks, timeline) {
  for (const track of tracks) {
    track.pedals =
      track.strings || track.drum ? [] : pedalIntervals(track, timeline);
    indexNotes(track.notes, timeline, track.strings, track.pedals);
  }
  const shift = file.tickShift || 0;
  for (const lane of file.tracks) {
    const next = new Map(),
      offs = new Map();
    for (let j = lane.events.length - 1; j >= 0; j--) {
      const e = lane.events[j],
        key = e.channel * 128 + e.noteKey;
      if (e.type === A.midi.MidiEventType.NoteOff) {
        const release = tracks[e.track]?.pedals.find(
          (p) => p.at <= e.tick - shift && e.tick - shift < p.end,
        );
        if (release)
          e.tick = Math.min(release.end + shift, next.get(key) ?? Infinity);
        if (!offs.has(key)) offs.set(key, []);
        offs.get(key).push(e);
      } else if (e.type === A.midi.MidiEventType.NoteOn) {
        next.set(key, e.tick);
        const off = offs.get(key)?.pop();
        if (!off) continue;
        let lo = 0,
          hi = timeline.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (timeline[m].start <= e.tick - shift) lo = m + 1;
          else hi = m;
        }
        off.tick = Math.min(
          off.tick,
          timeline[Math.max(0, lo - 1)].boundary + shift,
        );
      }
    }
    lane.events.sort((a, b) => a.tick - b.tick);
  }
}


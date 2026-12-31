// Project each voice to its own numbered staff without altering the score.
export function numberedStaves(track, indices, silent) {
  return indices.map((voiceIndex, index) => {
    const staff = Object.create(track.staff);
    staff.index = index;
    const notes = new Map();
    let previous;
    staff.bars = track.staff.bars.map(original => {
      const bar = Object.create(original);
      // alphaTab keys renderer lookup by staff type + bar id. A second
      // numbered line must not overwrite the first line's tie endpoints.
      if (index > 0) bar.id = -1 - (index - 1) * track.staff.bars.length - original.index;
      bar.staff = staff;
      Object.defineProperty(bar, 'filledVoices', {value:new Set([0])});
      const hands = track.t.staves.map(st => st.bars[bar.index]?.voices[voiceIndex]);
      hands[0] ??= silent(null, bar);
      const source = melodyVoice(bar, hands);
      const voice = Object.create(source);
      voice.bar = bar;
      voice.index = 0;
      bar.voices = [voice];
      const tuplets = new Map();
      voice.beats = source.beats.map((beat,i) => {
        const copy = Object.create(beat);
        copy.voice = voice;
        // Beam helpers are keyed by displayed beats, including tuplet endpoints.
        if (beat.tupletGroup) {
          let group = tuplets.get(beat.tupletGroup);
          if (!group) {
            group = Object.create(beat.tupletGroup);
            group.voice = voice;
            group.beats = [];
            tuplets.set(beat.tupletGroup, group);
          }
          group.beats.push(copy);
          copy.tupletGroup = group;
        }
        // alphaTab looks up tie coordinates by beat identity within a staff.
        // Each displayed note must point back to this line's displayed beat.
        copy.notes = beat.notes.map(originalNote => {
          const note = Object.create(originalNote);
          note.beat = copy;
          note.liveGPSource = originalNote;
          notes.set(originalNote, note);
          return note;
        });
        copy.index = i;
        copy.previousBeat = previous ?? null;
        copy.nextBeat = null;
        if (previous) previous.nextBeat = copy;
        previous = copy;
        return copy;
      });
      bar._isRestOnly = voice.beats.every(b => b.isEmpty || b.isRest);
      bar._isEmpty = voice.beats.every(b => b.isEmpty);
      return bar;
    });
    staff.bars.forEach((bar,i) => {
      bar.previousBar = staff.bars[i-1] ?? null;
      bar.nextBar = staff.bars[i+1] ?? null;
    });
    for (const [source, note] of notes) {
      note.tieOrigin = notes.get(source.tieOrigin) ?? null;
      note.tieDestination = notes.get(source.tieDestination) ?? null;
      if (!note.tieOrigin) note.isTieDestination = false;
      if (source.effectSlurOrigin) note.effectSlurOrigin = notes.get(source.effectSlurOrigin) ?? null;
      if (source.effectSlurDestination) note.effectSlurDestination = notes.get(source.effectSlurDestination) ?? null;
    }
    return staff;
  });
}

// Keep the two hands of a grand staff on a single numbered line. The view
// borrows the original beat ids for cursor lookup, never editing the MIDI data.
export function melodyVoice(bar, voices) {
  const first = voices[0];
  if (!first || voices.length < 2) return first;
  const pitch = (beat) => beat.notes.reduce((p,n)=>n.isDead?p:Math.max(p,n.realValue),-1);
  const starts = new Map<number,any>();
  const grace = new Set<any>();
  for(const v of voices) {
    if (!v) continue;
    for(const beat of v.beats) {
      if(beat.graceType) {
        if(v===first)grace.add(beat);
        continue;
      }
      const existing = starts.get(beat.displayStart);
      if(!existing || pitch(beat)>pitch(existing))starts.set(beat.displayStart,beat);
    }
  }
  const result = [];
  let end = -Infinity, held = -1;
  for (const beat of [...starts.values()].sort((a,b)=>a.displayStart-b.displayStart)) {
    // A bass note held through the entry of the right hand must not mask it.
    if(beat.displayStart<end && pitch(beat)<=held)continue;
    result.push(beat);
    held=pitch(beat);
    end=beat.isRest ? -Infinity : beat.displayStart+beat.displayDuration;
  }
  if(!result.some(b=>b.voice!==first))return first;
  const view=Object.create(first);
  view.bar=bar;
  view.index=0;
  view.beats=[...result,...grace].sort((a,b)=>a.displayStart-b.displayStart).map((beat,index)=>{
    const copy=Object.create(beat);
    copy.voice=view;
    copy.index=index;
    // Trim rests and overlapping long notes to the next melody onset.
    const next = beat.graceType ? null : result[result.indexOf(beat)+1];
    if (next && next.displayStart < beat.displayStart + beat.displayDuration) {
      const span = next.displayStart - beat.displayStart;
      copy.displayDuration = span;
      for (const dots of [0,1,2,3]) {
        const duration = 3840 * (2 - 2 ** -dots) / span;
        if (Number.isInteger(Math.log2(duration)) && duration >= 1 && duration <= 256) {
          copy.duration = duration;
          copy.dots = dots;
          copy.tupletNumerator = copy.tupletDenominator = -1;
          break;
        }
      }
    }
    return copy;
  });
  view.beats.forEach((beat,i)=>{
    beat.previousBeat=view.beats[i-1]??first.beats[0]?.previousBeat;
    beat.nextBeat=view.beats[i+1]??first.beats.at(-1)?.nextBeat;
  });
  return view;
}


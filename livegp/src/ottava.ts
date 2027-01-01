// alphaTab counts staff steps downwards from the top line (0..8).
// Only change the engraving, never the authored ottava or sounding pitch.
export function autoOttava(
  staff,
  count: number,
  lines: number,
  inferFromPitch = true,
) {
  let voices = 0,
    written = false;
  for (const bar of staff.bars) {
    voices = Math.max(voices, bar.voices.length);
    for (const voice of bar.voices)
      for (const beat of voice.beats) {
        if (beat.liveGPOttava !== undefined) delete beat.liveGPOttava;
        if (beat.ottava === 1 || beat.ottava === 3) written = true;
      }
  }
  if (!count || (!inferFromPitch && !written)) return;
  for (let i = 0; i < voices; i++) {
    if (inferFromPitch) markRuns(staff, i, count, lines);
    joinAcrossRests(staff, i);
  }
}

function markRuns(staff, i: number, count: number, lines: number) {
  let run = [],
    direction = 0,
    attacks = 0;
  function flush() {
    if (attacks >= count) for (const b of run) b.liveGPOttava = direction;
    run = [];
    direction = attacks = 0;
  }
  for (const bar of staff.bars) {
    const voice = bar.voices[i];
    if (
      !voice ||
      bar.masterBar.isRepeatStart ||
      bar.previousBar?.masterBar.isRepeatEnd
    )
      flush();
    if (!voice) continue;
    for (const beat of voice.beats) {
      const notes = beat.notes.filter(
        (n) => n.isVisible && !n.isPercussion && !n.isDead,
      );
      if (!notes.length || beat.isRest || beat.ottava !== 2) {
        flush();
        continue;
      }
      const steps = notes.map((n) => n.liveGPSteps);
      const high = Math.min(...steps),
        low = Math.max(...steps);
      // Avoid moving a wide chord onto the opposite set of ledger lines.
      const side =
        high <= -2 * lines && low <= 1
          ? 1
          : low >= 8 + 2 * lines && high >= 7
            ? 3
            : 0;
      // A hammer-on or pull-off can land back in the normal register.
      // End the octave line before that note, even between two high runs.
      if (direction !== side) flush();
      // Repeated pitched strokes keep their notes in GP. They may extend
      // an octave line, but a run of bare rhythm slashes must not start one.
      if (!side || (beat.slashed && !direction)) continue;
      direction = side;
      run.push(beat);
      if (notes.some((n) => !n.isTieDestination) && !beat.graceType) attacks++;
    }
  }
  flush();
}

// GP often writes the octave on each note but leaves the intervening rests
// unmarked. Only add display marks to those rests, never to the source notes.
function joinAcrossRests(staff, i: number) {
  const rests = [];
  let mark: number | undefined;
  for (const bar of staff.bars) {
    const beats = bar.voices[i]?.beats;
    const silent = !beats || beats.every((b) => b.isRest || b.isEmpty);
    const previous = bar.previousBar?.masterBar;
    if (
      silent ||
      bar.masterBar.isRepeatStart ||
      previous?.isRepeatEnd ||
      previous?.directions?.size ||
      bar.masterBar.directions?.size ||
      (previous && previous.alternateEndings !== bar.masterBar.alternateEndings)
    ) {
      mark = undefined;
      rests.length = 0;
      if (silent) continue;
    }
    for (const b of beats) {
      if (
        mark != null &&
        b.isRest &&
        b.ottava === 2 &&
        !b.slashed &&
        !b.graceType
      ) {
        rests.push(b);
        continue;
      }
      // Match the renderer's effective octave. Written shifts are already
      // qualified regardless of the threshold for automatic note grouping.
      const side = b.liveGPOttava ?? b.ottava;
      const next =
        !b.isRest && !b.isEmpty && (side === 1 || side === 3)
          ? side
          : undefined;
      if (mark != null && mark === next)
        for (const rest of rests) rest.liveGPOttava = mark;
      mark = next;
      rests.length = 0;
    }
  }
}

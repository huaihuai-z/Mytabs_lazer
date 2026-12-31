// Standard notation only. AlphaTab can move secondary rests after layout, but
// a full-bar rest in voice 1 has already reserved its position by then.
export function voiceRestSteps(beat, fallback, restHeights) {
  const bar = beat.voice.bar;
  if (!bar.isMultiVoice || bar.staff.isPercussion ||
      bar.staff.standardNotationLineCount !== 5 || bar.filledVoices.size !== 2 ||
      !bar.filledVoices.has(0) || !bar.filledVoices.has(1)) return fallback;

  const positioned = b => Number.isFinite(b.restDisplayTone) && Number.isFinite(b.restDisplayOctave);
  // Align by written time. The voices can subdivide a beat differently and
  // playbackStart can move under swing. Identical rests still share one glyph.
  if (restHeights && beat.isRest && !beat.isFullBarRest && !beat.isEmpty &&
      !beat.slashed && !beat.graceType && !positioned(beat)) {
    const partner = bar.voices[1 - beat.voice.index]?.beats.find(b =>
      b.displayStart === beat.displayStart && b.isRest && !b.isEmpty &&
      !b.isFullBarRest && !b.graceType && !b.slashed);
    if (partner && !positioned(partner) && beat.playbackDuration !== partner.playbackDuration) {
      const [top, bottom] = beat.voice.index ? [partner, beat] : [beat, partner];
      const distance = restHeights(top.duration)[1] + restHeights(bottom.duration)[0];
      const gap = Math.max(4, Math.ceil((distance + 1) / 2) * 2);
      const upper = Math.round((8 - gap) / 4) * 2;
      return beat === top ? upper : upper + gap;
    }
  }
  if (beat.index !== 0) return fallback;
  const whole = bar.voices[0]?.beats[0], other = bar.voices[1]?.beats[0];
  if (!whole?.isFullBarRest || whole.isEmpty || !other || other.isEmpty ||
      other.isFullBarRest || other.slashed || other.graceType ||
      whole.displayStart !== other.displayStart) return fallback;
  if (positioned(whole) || (other.isRest && positioned(other))) return fallback;

  // Staff steps run from 0 (top line) to 8 (bottom line). A whole rest
  // hangs below its line. Keep the shorter opening rest above it.
  if (other.isRest) return beat === whole ? 8 : 0;
  if (beat !== whole) return fallback;
  const heads = other.notes.filter(n => n.isVisible).map(n => n.liveGPSteps);
  if (!heads.length || !heads.every(Number.isFinite)) return fallback;
  // The rest spans [line, line + 1], a notehead [y - 1, y + 1]. Keep
  // one extra step of space. Try the default, then the outer staff lines.
  // For very dense chords keep the position with the largest gap.
  let best = fallback, largest = -1;
  for (const line of [fallback, 0, 8, 4, 6]) {
    const gap = Math.min(...heads.map(y => Math.abs(y - (line + 0.5))));
    if (gap >= 2.5) return line;
    if (gap > largest) {
      largest = gap;
      best = line;
    }
  }
  return best;
}


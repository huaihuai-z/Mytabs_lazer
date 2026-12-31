// GP8 stores both the user's overrides and the last automatic layout. Splitting
// a part or changing its clef can leave the old part's directions on the beats.
// Check the original staff once, using only unambiguous, unbeamed notes.
export function staleStemHint(beat) {
  const hint = beat.liveGPStemHint;
  if (hint == null || beat.preferredBeamDirection != null || beat.invertBeamDirection ||
      beat.isRest || beat.slashed || beat.graceType || beat.duration < 2 || beat.duration > 4)
    return false;
  const bar = beat.voice.bar;
  if (bar.isMultiVoice || bar.staff.isPercussion || bar.staff.standardNotationLineCount !== 5)
    return false;
  let pitched = false;
  for (const note of beat.notes) {
    if (!note.isVisible) continue;
    if (note.isDead || note.isPercussion || note.harmonicType) return false;
    const y = note.liveGPSteps;
    if (!Number.isFinite(y) || !(hint === 0 ? y < 4 : y > 4)) return false;
    pitched = true;
  }
  return pitched;
}

// Called by the standard staff renderer after manual directions have won.
// Return null for alphaTab's normal handling, including non-GP8 formats.
export function gpStemDirection(helper) {
  const first = helper.beats[0];
  if (!first || first.isRest || first.liveGPStemHint === undefined) return null;
  const { bar, index } = helper.voice;
  const hint = first.liveGPStemHint;
  if (bar.staff.isPercussion || bar.staff.standardNotationLineCount !== 5 ||
      first.graceType || helper.slashBeats?.length) return hint;
  if (bar.isMultiVoice) return index < 2 ? index : hint;
  if (hint != null && !bar.staff.liveGPStaleStems && !bar.liveGPReflowStems &&
      !helper.invertBeamDirection && !helper.beats.some(b => b.liveGPOttava != null))
    return hint;

  // One stem direction per beam group. Staff positions grow downwards,
  // so a positive balance below the middle line calls for upward stems.
  let balance = 0, pitched = false;
  for (const beat of helper.beats) for (const note of beat.notes) {
    if (!note.isVisible || note.isPercussion) continue;
    const y = note.liveGPSteps;
    if (!Number.isFinite(y)) return null;
    balance += y - 4;
    pitched = true;
  }
  return pitched ? (balance > 0 ? 0 : 1) : null;
}


import test from "node:test";
import assert from "node:assert/strict";
import { voiceRestSteps } from "../scripts/voice-rest.mjs";

function pair(...steps) {
  const bar = {
    staff: { standardNotationLineCount: 5, isPercussion: false },
    isMultiVoice: true,
    filledVoices: new Set([0, 1]),
    voices: [],
  };
  const make = (duration, notes) => {
    const voice = { index: bar.voices.length, bar };
    const beat = {
      index: 0, displayStart: 0, voice, duration, notes,
      isRest: !notes.length, isFullBarRest: duration === 1,
      restDisplayTone: NaN, restDisplayOctave: NaN,
    };
    voice.beats = [beat];
    bar.voices.push(voice);
    return beat;
  };
  const whole = make(1, []);
  const other = make(4, steps.map(liveGPSteps => ({ liveGPSteps, isVisible: true })));
  return { bar, whole, other };
}

test("A full rest and a shorter opening rest use separate staff lines", () => {
  const { whole, other } = pair();
  assert.equal(voiceRestSteps(whole, 2), 8);
  assert.equal(voiceRestSteps(other, 4), 0);
  assert.equal(voiceRestSteps({ ...other, index: 1, displayStart: 960 }, 4), 4);
  other.isFullBarRest = true;
  assert.equal(voiceRestSteps(whole, 2), 2);
});

test("An eighth and a quarter rest at the same written time do not cover each other", () => {
  const {whole: a, other: b} = pair();
  const heights = duration => duration === 4 ? [3, 3] : [2, 2];
  Object.assign(a, {isFullBarRest:false, index:3, duration:8, playbackDuration:480, displayStart:960, playbackStart:1000});
  Object.assign(b, {index:1, duration:4, playbackDuration:960, displayStart:960, playbackStart:960});
  const both = () => [a,b].map(r => voiceRestSteps(r,4,heights));
  const [top,bottom] = both();
  assert.ok(top < 4 && bottom > 4 && top + 2 < bottom - 3);
  b.restDisplayTone = 0;
  b.restDisplayOctave = 4;
  assert.deepEqual(both(),[4,4]);
  b.restDisplayTone = NaN;
  b.displayStart = 1440;
  assert.deepEqual(both(),[4,4]);
  Object.assign(b,{displayStart:960, duration:8, playbackDuration:480});
  assert.deepEqual(both(),[4,4]);
});

test("Rest placement follows visible noteheads including ties, high chords and clef changes", () => {
  const { whole, other } = pair(4, 1);
  other.notes[0].isTieDestination = true;
  other.notes[1].isVisible = false;
  assert.equal(voiceRestSteps(whole, 2), 0);
  other.notes[1].isVisible = true;
  assert.equal(voiceRestSteps(whole, 2), 8);
  other.notes[0].liveGPSteps = 8;
  assert.equal(voiceRestSteps(whole, 2), 4);
  assert.equal(voiceRestSteps(pair(5, 8).whole, 2), 2);
  assert.equal(voiceRestSteps(pair(0).whole, 2), 2);
  assert.equal(voiceRestSteps(pair(NaN).whole, 2), 2);
});

test("Do not override manual rest positions, percussion, filtered voices or other layouts", () => {
  for (const change of [
    ({ whole }) => Object.assign(whole, { restDisplayTone: 0, restDisplayOctave: 4 }),
    ({ other }) => Object.assign(other, { restDisplayTone: 2, restDisplayOctave: 5 }),
    ({ bar }) => bar.staff.isPercussion = true,
    ({ bar }) => bar.staff.standardNotationLineCount = 1,
    ({ bar }) => bar.isMultiVoice = false,
    ({ bar }) => bar.filledVoices.add(2),
    ({ bar }) => bar.voices.pop(),
    ({ whole }) => whole.isFullBarRest = false,
    ({ other }) => other.isEmpty = true,
    ({ other }) => other.slashed = true,
    ({ other }) => other.displayStart = 960,
    ({ other }) => other.graceType = 1,
  ]) {
    const row = pair();
    change(row);
    assert.equal(voiceRestSteps(row.whole, 2), 2, String(change));
    assert.equal(voiceRestSteps(row.other, 4), 4, String(change));
  }
});


import test from "node:test";
import assert from "node:assert/strict";
import { gpStemDirection, staleStemHint } from "../scripts/gp-stems.mjs";

const up = 0, down = 1;
function group(...positions) {
  const staff = { standardNotationLineCount: 5 };
  const voice = { index: 0, bar: { staff } };
  const beats = positions.map(steps => ({
    voice, duration: 4, liveGPStemHint: null, preferredBeamDirection: null,
    notes: steps.map(liveGPSteps => ({ isVisible: true, liveGPSteps })),
  }));
  return { beats, voice };
}

test("GP8 automatic directions can go stale after a staff is split", () => {
  const g = group([2], [3], [4], [5]);
  for (const beat of g.beats) beat.liveGPStemHint = up;
  assert.deepEqual(g.beats.map(staleStemHint), [true, true, false, false]);
  g.voice.bar.staff.liveGPStaleStems = g.beats.some(staleStemHint);
  assert.deepEqual(g.beats.map(b => gpStemDirection({voice:g.voice,beats:[b]})),
    [down, down, down, up]);
  const chord = group([7, 5, 1]);
  chord.beats[0].liveGPStemHint = down;
  assert.equal(staleStemHint(chord.beats[0]), false);
  assert.equal(gpStemDirection(chord), down);
  chord.voice.bar.liveGPReflowStems = true;
  assert.equal(gpStemDirection(chord), up);
});

test("GP8 reflows the visible notes as one group and preserves special layouts", () => {
  const g = group([8, 1, -1], [8, 3], [8, 2], [8, 1]);
  g.beats[0].notes.push({isVisible:false,liveGPSteps:-12});
  assert.equal(gpStemDirection(g), up);
  g.beats[0].liveGPStemHint = down;
  assert.equal(gpStemDirection(g), down);
  g.beats[1].liveGPOttava = 1;
  assert.equal(gpStemDirection(g), up);
  const bar = g.voice.bar;
  bar.isMultiVoice = true;
  assert.equal(gpStemDirection(g), up);
  g.voice.index = 1;
  assert.equal(gpStemDirection(g), down);
  g.voice.index = 2;
  assert.equal(gpStemDirection(g), down);
  g.beats[0].liveGPStemHint = up;
  assert.equal(gpStemDirection(g), up);
  g.voice.index = 1;
  bar.staff.isPercussion = true;
  assert.equal(gpStemDirection(g), up);
  bar.staff.isPercussion = false;
  g.slashBeats = [g.beats[0]];
  assert.equal(gpStemDirection(g), up);
  delete g.beats[0].liveGPStemHint;
  assert.equal(gpStemDirection(g), null);
});

test("Only independent pitched automatic stems can invalidate saved directions", () => {
  for (const change of [
    b => b.preferredBeamDirection = up,
    b => b.invertBeamDirection = true,
    b => b.voice.bar.isMultiVoice = true,
    b => b.voice.bar.staff.isPercussion = true,
    b => b.voice.bar.staff.standardNotationLineCount = 1,
    b => b.notes[0].isVisible = false,
    b => b.notes[0].isDead = true,
    b => b.graceType = 1,
    b => b.slashed = true,
    b => b.duration = 8,
    b => b.duration = 1,
  ]) {
    const beat = group([1]).beats[0];
    beat.liveGPStemHint = up;
    change(beat);
    assert.equal(staleStemHint(beat),false,String(change));
  }
});


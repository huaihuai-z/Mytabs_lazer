import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  visits,
  atVisit,
  projectEvents,
  capoRange,
  indexNotes,
  noteFrame,
  syncReleases,
} from "../src/performance.ts";
import {
  readPresets,
  patchId,
  presetFor,
  soundChanges,
} from "../src/presets.ts";
import * as A from "@coderline/alphatab";

function sequence() {
  const timeline = [0, 1, 2, 0, 1, 3].map((index, i) => ({
    masterBar: { index, start: index * 100 },
    start: i * 100,
    end: (i + 1) * 100,
    tempo: 120,
    tempoChanges: [],
  }));
  const mapping = visits(timeline, [
    { bar: 0, label: "A" },
    { bar: 3, label: "B" },
  ]);
  return { timeline, ...mapping };
}
test("Repeated visits, alternate endings and events use performed time", () => {
  const { timeline, byBar, runs } = sequence();
  assert.deepEqual(
    runs.map((x) => [x.start, x.end]),
    [
      [0, 300],
      [300, 500],
      [500, 600],
    ],
  );
  assert.equal(atVisit(byBar, 1, timeline[3]).start, 400);
  assert.deepEqual(
    timeline.map((x) => x.boundary),
    [300, 300, 300, 500, 500, 600],
  );
  const events = [
    { bar: 0, at: 10 },
    { bar: 2, at: 210 },
    { bar: 3, at: 365 },
  ];
  assert.deepEqual(
    projectEvents(events, timeline).map((e) => e.at),
    [10, 210, 310, 565],
  );
  assert.equal(
    projectEvents(events, timeline, true).find((e) => e.at === 300).clear,
    true,
  );
  assert.deepEqual(
    soundChanges({ sounds: events }, timeline).map((e) => e.at),
    [0, 10, 210, 300, 310, 565],
  );
});
test("Sustains survive dense passages, respect voice selection and stop on string reuse and jumps", () => {
  const { timeline } = sequence();
  const hold = { string: 2 };
  const rows = [
    { at: 0, end: 550, note: hold, voice: 1 },
    ...Array.from({ length: 140 }, (_, i) => ({
      at: i + 1,
      end: i + 2,
      note: { string: 1 },
      voice: 0,
    })),
    { at: 200, end: 400, note: { string: 2 }, voice: 0 },
  ];
  indexNotes(rows, timeline, true);
  assert.deepEqual(noteFrame(rows, 135, 1).notes, [hold]);
  assert.equal(noteFrame(rows, 135, -1).notes.length, 2);
  assert.equal(noteFrame(rows, 200, 1).notes.length, 0);
  assert.equal(noteFrame(rows, 300, -1).notes.length, 0);
});
test("Pedal release, reattack, jump cut and MIDI tick shift", () => {
  const { timeline } = sequence();
  const bars = [
    { sustainPedals: [{ ratioPosition: 0, pedalType: 0 }] },
    { sustainPedals: [{ ratioPosition: 0.5, pedalType: 2 }] },
    {},
    {},
  ];
  const track = {
    notes: [{ at: 10, end: 25, note: {} }],
    t: { staves: [{ bars }] },
  };
  const events = [10, 25, 75, 95, 270, 340].map((at, i) => ({
    tick: at + 8,
    track: 0,
    channel: 0,
    noteKey: 1,
    type: i % 2 ? A.midi.MidiEventType.NoteOff : A.midi.MidiEventType.NoteOn,
  }));
  syncReleases(A, { tickShift: 8, tracks: [{ events }] }, [track], timeline);
  assert.deepEqual(
    events.map((e) => e.tick),
    [18, 83, 83, 158, 278, 308],
  );
  assert.equal(track.notes[0].end, 150);
});
test("Capo shift is bounded by every guitar and bass", () => {
  const guitar = { strings: true, frets: 24, max: 19, staff: { capo: 2 } };
  const bass = { strings: true, frets: 24, max: 16, staff: { capo: 0 } };
  assert.deepEqual(capoRange([guitar]), { low: -2, high: 3 });
  assert.deepEqual(capoRange([guitar, bass]), { low: 0, high: 3 });
});
test("Real SoundFont banks, individual overrides and missing preset fallback", () => {
  for (const file of readdirSync("用户资料/SoundFonts").filter((n) =>
    /\.sf[23]$/i.test(n),
  )) {
    const list = readPresets(readFileSync("用户资料/SoundFonts/" + file));
    assert.ok(list.length > 0, file);
    if (file !== "GeneralUser-GS.sf2") continue;
    const presets = new Map(list.map((p) => [patchId(p), p]));
    assert.equal(list.length, 287);
    assert.ok(list.filter((x) => x.program === 0).length > 1);
    const track = { program: 30, t: { playbackInfo: { bank: 0 } } };
    const mix = { policy: "指定替换", replace: { one: 1054, two: 200000 } };
    const resolve = (id) => presetFor(presets, track, mix, { id });
    assert.equal(resolve("one").preset.name, "Feedback Guitar");
    assert.equal(resolve("two").missing, true);
    assert.equal(resolve("three").preset.bank, 0);
  }
  assert.throws(() => readPresets(new Uint8Array(12)));
});


import {test} from "node:test";
import assert from "node:assert/strict";
import * as A from "@coderline/alphatab";
import {fixture} from "../scripts/jump-fixtures.mjs";

for (const [dc,expected] of [
  [false,[1,2,3,1,2,4,5,6,7,8,9,10,5,6,7,11,12]],
  [true,[1,2,3,4,5,6,7,8,9,10,11,12,1,2,3,4,5,6]]
]) test(dc?"D.C. al Fine":"1/2 endings and D.S. al Coda",()=>{
  const settings=new A.Settings();
  const score=A.importer.ScoreLoader.loadScoreFromBytes(fixture(dc),settings);
  const gen=new A.midi.MidiFileGenerator(score,settings,new A.midi.AlphaSynthMidiFileHandler(new A.midi.MidiFile()));
  gen.generate();
  const bars=gen.tickLookup.masterBars;
  assert.deepEqual(bars.map(b=>b.masterBar.index+1),expected);
  for (const [i,b] of bars.entries()) {
    assert.equal(b.start,bars[i-1]?.end??0);
    assert.equal(b.end-b.start,expected[i]===6?2880:3840);
  }
});


import assert from "node:assert/strict";
import {identify,fingerboard} from "../frontend/src/components/chord.mjs";
assert.equal(identify([64,60,67,72]).name,"C");
assert.equal(identify([67,52,60]).name,"C/E");
assert.equal(identify([60,63,66,70]).name,"Cm7♭5");
assert.equal(identify([60,64,67,70,74]).name,"C9");
assert.equal(identify([60,67]).name,"C5");
assert.equal(identify([]).name,"休止");
assert.deepEqual(fingerboard([{string:2,fret:0},{string:5,fret:12},{string:4,fret:10}],6),
    {first:10,rows:5,frets:[null,0,null,10,12,null]});
console.log("PASS chord inversion, extended chords, open strings and upper positions");

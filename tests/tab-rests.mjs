import assert from "node:assert/strict";
import {findTabPlaceholders,tabRestInset} from "../scripts/tab-rests.mjs";

function staffFixture(){
    const staff={tuning:Array(6),bars:[]};
    for(let k=0;k<6;k++){
        const bar={staff,isMultiVoice:true,masterBar:{timeSignatureNumerator:4,timeSignatureDenominator:4},voices:[]};
        staff.bars.push(bar);
        const first={index:0,bar,beats:[]},second={index:1,bar,beats:[]};
        bar.voices.push(first,second);
        first.beats.push({voice:first,displayStart:0,notes:[{isVisible:true,string:4,fret:0}]});
        second.beats.push({voice:second,displayStart:0,duration:4,isRest:true,notes:[]});
    }
    return staff;
}
const staff=staffFixture();
assert.deepEqual([...findTabPlaceholders(staff)],[1]);
for(const change of [{isRest:false},{text:"cue"},{lyrics:["cue"]},{isFullBarRest:true},{chordId:"x"},{duration:2},{restDisplayTone:0},{automations:[{}]}]){
    const model=staffFixture();
    Object.assign(model.bars.at(-1).voices[1].beats[0],change);
    assert.equal(findTabPlaceholders(model).size,0);
}
const bar=staff.bars[0],beat=bar.voices[1].beats[0],other=bar.voices[0].beats[0];
const gap=tabRestInset(beat,10,14);
assert(gap>12);
other.notes[0].fret=12;
assert(tabRestInset(beat,10,14)>gap);
other.notes[0].string=1;
assert.equal(tabRestInset(beat,10,14),0);
other.notes[0].string=4;
other.displayStart=480;
assert.equal(tabRestInset(beat,10,14),0);
staff.isPercussion=true;
assert.equal(findTabPlaceholders(staff).size,0);
console.log("PASS placeholder detection, explicit rests, alignment, fret clearance");

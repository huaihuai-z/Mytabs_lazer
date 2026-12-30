import assert from 'node:assert/strict';
import * as at from '../backend/alphaTab.core.mjs';
import { applyGuitarPitch } from '../frontend/src/pages/guitarPitch.mjs';

const {MidiFile, MidiFileGenerator, AlphaSynthMidiFileHandler, MidiEventType:E}=at.midi;
function play(tex,mode) {
    const settings=new at.Settings();
    const importer=new at.importer.AlphaTexImporter();
    importer.initFromString(tex,settings);
    const score=importer.readScore();
    const midi=new MidiFile();
    const generator=new MidiFileGenerator(score,settings,new AlphaSynthMidiFileHandler(midi));
    generator.applyTranspositionPitches=false;
    generator.generate();
    applyGuitarPitch(at,score,settings,midi,mode);
    return midi.tracks[0].events;
}
for(const articulation of ['ss','h']) {
    const tex='3.2{'+articulation+'} 5.2';
    const events=play(tex,'natural');
    const attacks=events.filter(e=>e.type===E.NoteOn);
    const ends=events.filter(e=>e.type===E.NoteOff);
    assert.equal(attacks.length,1);
    assert.equal(ends.length,1);
    assert.equal(attacks[0].noteKey,ends[0].noteKey);
    const losses=events.filter(e=>e.mtLoss);
    assert(losses.length>=3);
    assert(losses.every((e,i)=>e.tick>attacks[0].tick && e.tick<ends[0].tick &&
        e.mtLoss>=(losses[i-1]?.mtLoss||0) && e.mtLoss<=10));
    assert.equal(play(tex,'score').filter(e=>e.type===E.NoteOn).length,2);
}
assert.equal(play('3.2 5.2','natural').filter(e=>e.type===E.NoteOn).length,2);
console.log('PASS: connected slides, hammer-ons, gain envelope, independent picking');

import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {decayPlugin} from '../frontend/build.mjs';

const id='/alphaTab.core.mjs';
const source=readFileSync('backend'+id,'utf8');
assert.equal(source,readFileSync('frontend/node_modules/@coderline/alphatab/dist'+id,'utf8'));
const temp=mkdtempSync(join(tmpdir(),'lazer-synth-'));
try {
    const engine=resolve(temp,'core.mjs');
    writeFileSync(engine,decayPlugin().transform(source,id).code+
        '\nexport { JsonConverter, Synthesizer, MidiSequencer, SynthMidiConverter, NoteBendEvent };');
    const at=await import(pathToFileURL(engine));
    const synth=new at.Synthesizer(48000);
    const sf=readFileSync('frontend/public/soundfont/sonivox.sf2');
    synth.loadSoundBank(sf.buffer.slice(sf.byteOffset,sf.byteOffset+sf.byteLength));
    synth.programChange(0,25);
    synth.noteOn(0,60,100);
    synth.noteOn(0,64,100);
    const buffer=new Float32Array(2048);
    synth.synthesize(buffer);
    assert(buffer.some(x=>Math.abs(x)>1e-6));
    const bend=new at.NoteBendEvent(0,100,0,60,2147483648);
    bend.mtLoss=6;
    const copy=at.JsonConverter.jsObjectToMidiEvent(at.JsonConverter.midiEventToJsObject(bend));
    const ev=at.SynthMidiConverter._convertEvent(copy,100,new at.SynthMidiConverter());
    assert.equal(ev.mtLoss,6);
    const seq=new at.MidiSequencer();
    synth.noteBend(0,60,9000);
    seq._dispatch(synth,ev);
    const voice=k=>Array.from({length:synth._pool.activeCount},(_,i)=>synth._pool.activeVoiceAt(i)).find(v=>v.key===k);
    assert.equal(voice(60).noteBendOffset,808);
    assert.equal(voice(64).mtTarget,1);
    let last=1;
    for(let i=0;i<5;i++){
        synth.synthesize(buffer);
        const gain=voice(60).mtLevel;
        assert(gain<last && gain>=Math.pow(10,-6/20));
        last=gain;
    }
    assert(last<.503);
    assert.equal(voice(64).mtLevel,1);
    console.log('PASS 48 kHz SF2, bend preserved, independent 6 dB fade',last);
} finally {rmSync(temp,{recursive:true,force:true})}

import {patchTabRests} from "../scripts/tab-rests.mjs";
﻿import original from './vite.config.node.mjs';
// Keep the extension local to the bundled 1.10.0 engine. A gain command
// must never reset the live per-note bend or affect other strings.
export function decayPlugin(){
 return {name:'mytabs-voice',enforce:'pre',transform(code,id){
 if(!id.endsWith('/alphaTab.core.mjs')||code.includes('this.mtLevel'))return;
 const patch=(a,b)=>{
   if(code.split(a).length!==2)throw Error('Unexpected alphaTab layout: '+a);
   code=code.replace(a,()=>b);
 };
 // Capture generated timing and percussion mapping without changing MIDI events.
 // Adapted from the LiveGP note callback for alphaTab 1.10.
 patch('generator.tickLookup.multiBarRestInfo = this._buildMultiBarRestInfo(score);',
       'generator.tickLookup.multiBarRestInfo = this._buildMultiBarRestInfo(score);generator.tickLookup.mtPracticeNotes=new Map();');
 patch('if (noteSoundDuration <= 0) return;', "if (noteSoundDuration <= 0) return;\n const mtNotes=this.tickLookup.mtPracticeNotes;\n if(mtNotes){\n   if(!mtNotes.has(track.index))mtNotes.set(track.index,[]);\n   const mutedInChord=note.isDead&&note.beat.notes.some(n=>!n.isDead&&!n.isStaccato);\n   const hold=note.isStringed&&!note.isStaccato&&(note.isPalmMute||mutedInChord);\n   mtNotes.get(track.index).push({note,voice:staff.index*32+note.beat.voice.index,at:noteStart,\n      end:noteStart+Math.max(1,noteSoundDuration,hold?beatDuration:0),pitch:noteKey});\n }\n ");
 const read='new NoteBendEvent(track, tick, JsonHelper.getValue(midiEvent, "channel"), JsonHelper.getValue(midiEvent, "noteKey"), JsonHelper.getValue(midiEvent, "value"))';
 patch('case 96: return '+read+';', 'case 96: {const e='+read+';e.mtLoss=JsonHelper.getValue(midiEvent,"mtLoss");return e;}');
 const write='o.set("noteKey", midiEvent.noteKey);\n\t\t\t\to.set("value", midiEvent.value);';
 patch(write,write+'if(midiEvent.mtLoss)o.set("mtLoss",midiEvent.mtLoss);');
 const convert='key: e.noteKey,\n\t\t\tvalue: e.value';
 patch(convert,convert+',mtLoss:e.mtLoss');
 const bend='synth.noteBend(ev.channel, ev.key + this._keyShift(ev.channel), ev.value * 16384 / 4294967296);';
 patch(bend,'if(ev.mtLoss>0)synth.mtFade(ev.channel,ev.key+this._keyShift(ev.channel),ev.mtLoss);else '+bend);
 patch('noteBend(channel, key, value) {',`
 mtFade(channel,key,loss){
   const gain=Math.pow(10,-loss/20),pool=this._pool;
   for(let i=pool.activeCount-1;i>=0;i--){
     const v=pool.activeVoiceAt(i);
     if(v.isActive&&v.channel===channel&&v.key===key)v.mtTarget=Math.min(v.mtTarget,gain);
   }
 }
 noteBend(channel, key, value) {`);
 const reset='this.noteBendOffset = 0;';
 patch(reset,reset+'this.mtLevel=this.mtTarget=1;this.mtRate=1-Math.exp(-1/(sampleRate*.014));');
 const sample='const sample = x * (volEnv[i] * finalGain);';
 patch(sample,'if(this.mtTarget<1){this.mtLevel+=(this.mtTarget-this.mtLevel)*this.mtRate;finalGain*=this.mtLevel;}'+sample);
 return {code:patchTabRests(code),map:null};
 }};
}
export default {...original,worker:{plugins:()=>[decayPlugin()]},plugins:[decayPlugin(),...original.plugins]};

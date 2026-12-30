import original from './vite.config.node.mjs';
// Apply the same voice envelope in the main, worker and worklet builds.
function decayPlugin(){
 return {name:'mytabs-voice',enforce:'pre',transform(code,id){
 if(!id.endsWith('/alphaTab.core.mjs')||code.includes('voice.mtLevel'))return;
 const patch=(a,b)=>{if(!code.includes(a))throw Error('Unexpected alphaTab version: '+a);code=code.replace(a,b)};
 patch('case MidiEventType.PerNotePitchBend: return new NoteBendEvent(track, tick, JsonHelper.getValue(midiEvent, "channel"), JsonHelper.getValue(midiEvent, "noteKey"), JsonHelper.getValue(midiEvent, "value"));',
 'case MidiEventType.PerNotePitchBend: {const e=new NoteBendEvent(track,tick,JsonHelper.getValue(midiEvent,"channel"),JsonHelper.getValue(midiEvent,"noteKey"),JsonHelper.getValue(midiEvent,"value"));e.mtLoss=JsonHelper.getValue(midiEvent,"mtLoss");return e;}');
 patch('o.set("noteKey", midiEvent.noteKey);\n\t\t\t\to.set("value", midiEvent.value);','o.set("noteKey", midiEvent.noteKey);if(midiEvent.mtLoss)o.set("mtLoss",midiEvent.mtLoss);o.set("value", midiEvent.value);');
 patch('let perNotePitchWheel = noteBend.value;',`if(noteBend.mtLoss>0){
 const ch=noteBend.channel;
 const k=noteBend.noteKey+(this._transpositionPitches.get(ch)||0)+(this._liveTranspositionPitches.get(ch)||0);
 const gain=Math.pow(10,-noteBend.mtLoss/20);
 for(const v of this._voices)if(v.playingChannel===ch&&v.playingKey===k&&v.playingPreset!==-1&&v.ampEnv.segment<VoiceEnvelopeSegment.Release)v.mtTarget=Math.min(v.mtTarget,gain);
 break;
 }
 let perNotePitchWheel = noteBend.value;`);
 patch('voice.playingKey = key;', 'voice.playingKey = key;voice.mtLevel=voice.mtTarget=1;voice.mtRate=1-Math.exp(-1/(this.outSampleRate*.014));');
 // Smooth at audio sample rate in each output layout. Reset every reused voice.
 const token='if (tmpLowpass.active) value = tmpLowpass.process(value);';
 if(code.split(token).length!==4)throw Error('voice layouts changed');
 code=code.replaceAll(token,token+'if(this.mtTarget<1){this.mtLevel+=(this.mtTarget-this.mtLevel)*this.mtRate;value*=this.mtLevel;}');
 return {code,map:null};
 }};
}
export default {...original,worker:{plugins:()=>[decayPlugin()]},plugins:[decayPlugin(),...original.plugins]};

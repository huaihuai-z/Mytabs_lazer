import test from 'node:test';
import assert from 'node:assert/strict';
import {chapterList,normalizeKit,drumFrame} from '../src/navigation.ts';
import {indexNotes,visits} from '../src/performance.ts';

test("chapter sources and custom overrides survive repeated visits",()=>{
 const model={sections:[{bar:1,label:"Verse"}],tracks:[{hints:[{bar:1,text:"Intro"},{bar:3,text:"[Bridge]"},{bar:4,text:"pick softly"},{bar:6,text:"Guitar Solo"}]}]};
 const list=chapterList(model,{3:"Bridge II",99:"out"},8);
 assert.deepEqual(list.map(x=>x.label),["Verse","Bridge II","Guitar Solo"]);
 const map=visits([0,1,2,3,4,3,4,6].map((index,i)=>({masterBar:{index},start:i*100,end:(i+1)*100,tempo:120,tempoChanges:[]})),list);
 assert.deepEqual(map.runs.filter(x=>x.section?.bar===3).map(x=>[x.start,x.end]),[[300,500],[500,700]]);
 assert.equal(chapterList(model,{},8)[1].label,"Bridge");
});
test("raw drum IDs conflict with the long map but indexed kits stay intact",()=>{
 function make(ids){
 const table=Array.from({length:95},(_,i)=>({id:i+30,outputMidiNumber:i+30}));
 const notes=ids.map(percussionArticulation=>({percussionArticulation}));
 return {percussionArticulations:table,staves:[{isPercussion:true,bars:[{voices:[{beats:[{notes}]}]}]}]};
 }
 const kit=make([36,38,42,46,49]);
 assert.equal(normalizeKit(kit),true);assert.equal(kit.percussionArticulations.length,0);
 for(const keys of [[0,1,2,3],[36,38,42,1],[60,61,62]])assert.equal(normalizeKit(make(keys)),false);
});
test("short simultaneous drum hits between frames show once without replay on seek",()=>{
 const notes=[{at:60,end:63,note:{id:1},voice:0},{at:60,end:66,note:{id:2},voice:1}];
 indexNotes(notes,[{start:0,boundary:4000}],false);
 assert.equal(drumFrame(notes,90,-1,42,200).notes.length,2);
 assert.equal(drumFrame(notes,90,0,42,200).notes.length,1);
 assert.equal(drumFrame(notes,100,-1,90,200).notes.length,0);
 assert.equal(drumFrame(notes,2000,-1,0,200).notes.length,0);
});

test("omitted GP5 drum tie keys follow the original stroke without another flash",()=>{
 const first={percussionArticulation:3},next={isTieDestination:true,tieOrigin:first,percussionArticulation:NaN};
 const end={...next,tieOrigin:next};
 const notes=[first,next,end];
 normalizeKit({percussionArticulations:[],staves:[{isPercussion:true,bars:[{voices:[{beats:[{notes}]}]}]}]});
 assert.deepEqual(notes.map(n=>n.percussionArticulation),[3,3,3]);
 assert.equal(drumFrame([{at:10,end:80,note:end}],20,-1,0,100).notes.length,0);
});

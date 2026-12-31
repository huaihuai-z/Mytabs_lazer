import {test} from "node:test";
import assert from "node:assert/strict";
import {alignment,validPoints} from "../src/alignment.ts";
import {visits,indexNotes,atVisit} from "../src/performance.ts";

test("Two hours of alternating meters, tempo steps and custom alignment",()=>{
  const bars=[];
  let tick=0, seconds=0;
  for(let i=0;i<4800;i++){
    const beats=i%2?3:4;
    bars.push({start:tick,end:tick+beats*960,masterBar:{index:i},tempo:120,
      tempoChanges:[{tick:tick+960,tempo:100}]});
    tick+=beats*960;
    seconds+=.5+(beats-1)*.6;
  }
  const points=[{time:0,audio:.2},{time:3600,audio:3601},{time:7200,audio:7200.5}];
  assert.ok(validPoints(points));
  assert.ok(!validPoints(points.slice().reverse()));
  const clock=alignment(bars,0,1,points);
  assert.ok(Math.abs(clock.seconds-seconds)<1e-6);
  assert.equal(clock.audioAt(5400),5400.75);
  for (const bar of bars) assert.ok(Math.abs(clock.tickAt(clock.time(bar.start+500))-bar.start-500)<1e-6);
});
test("Repeated passage selection crosses section labels and cuts pedal on reattack",()=>{
  const bars=[1,2,1,2,3].map((n,i)=>({start:i*100,end:i*100+100,masterBar:{index:n-1},tempo:120,tempoChanges:[]}));
  const {byBar}=visits(bars,[{bar:1,label:"B"},{bar:2,label:"C"}]);
  assert.equal(atVisit(byBar,1,bars[4]),bars[3]);
  const rows=[0,75,175].map(at=>({at,end:at+25,note:{realValue:60},voice:0}));
  indexNotes(rows,bars,false,[{at:0,end:300}]);
  assert.deepEqual(rows.map(row=>row.end),[75,175,200]);
});


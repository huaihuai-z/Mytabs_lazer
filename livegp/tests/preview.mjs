import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
const server = await createServer({configFile:false,server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}});
const {changes,upcoming} = await server.ssrLoadModule("/src/preview.ts");
await server.close();

const timeline = [0,1,0].map((index,order)=>({order,start:100*order,end:100*(order+1),masterBar:{start:100*index,index}}));
function track(count, program, index) {
  const staff = {tuning:Array(count).fill(0)};
  const beat = (at,notes)=>({at,v:0,b:{voice:{bar:{staff}},notes}});
  const note = (string,fret,realValue)=>({string,fret,realValue});
  const shape = [note(1,0,40),note(2,2,47)];
  return {staff,strings:true,program,t:{index,name:""},beats:[
    beat(0,[note(1,2,42)]),beat(10,shape),beat(20,shape),
    beat(50,[shape[0],{...shape[1],isDead:true}]),beat(110,[note(1,3,43),note(2,5,50)])]};
}
test("single notes and muted strings do not create chords, repeats and AB follow playback",()=>{
  for (const count of [4,5,6,7,8]) {
    const tr = track(count,count<6?33:27,0);
    const events = changes({tracks:[tr],chords:[]},tr,-1,timeline);
    assert.equal(events[0].shape.length,count);
    assert.equal(events[0].at,10);
    assert.equal(upcoming(events,10,{}).at,110);
    assert.equal(upcoming(events,115,{}).at,210);
    assert.equal(upcoming(events,215,{}),undefined);
    assert.equal(upcoming(events,115,{loop:true,a:40,b:160}).name,"E5");
    assert.equal(upcoming(events,40,{loop:true,a:20,b:110}),undefined);
  }
});
test("bass borrows names without copying guitar fingering, keyboard is excluded",()=>{
  const bass=track(4,33,1), keys=track(6,0,2);
  const model={tracks:[bass,keys],chords:[{at:10,track:0,name:"Am",obj:{strings:[0,1,2,2,0,-1]}}]};
  const e=changes(model,bass,-1,timeline)[0];
  assert.equal(e.name,"Am");
  assert.equal(e.obj,undefined);
  assert.deepEqual(changes(model,keys,-1,timeline),[]);
});
test("an unfamiliar symbol can still have a valid same-track diagram", async ()=>{
  const { createServer }=await import("vite");
  const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}});
  const nodes=new Map();
  const old=globalThis.document;
  try {
    const {preview}=await vite.ssrLoadModule("/src/preview.ts");
    const tr=track(4,33,0);
    tr.staff.capo=0;
    tr.frets=22;
    tr.beats=[tr.beats[0]];
    tr.beats[0].b.chord={name:"?",strings:[-1,2,2,0]};
    globalThis.document={getElementById(id){if(!nodes.has(id))nodes.set(id,{});return nodes.get(id)}};
    preview({tracks:[tr],chords:[]},tr,timeline,{voice:-1},0,0,x=>x,false,f=>f.join(","));
    assert.equal(nodes.get("previewShape").innerHTML,"0,2,2,-1");
    assert.equal(nodes.get("previewSource").textContent,"原谱");
  } finally {
    globalThis.document=old;
    await vite.close();
  }
});

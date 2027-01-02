import './articulation.mjs';
import './gp5-compat.mjs';
import {gp8Fixture} from './gp8-compat.mjs';
import {makeZip} from './zip-fixture.mjs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { levels } from '../frontend/src/components/guitarBench.ts';
import { scan } from '../backend/scoreAnalyzer.ts';
import { Settings, importer, exporter } from '../backend/alphaTab.core.mjs';

assert.equal(levels.length,32);
assert.equal(levels.reduce((sum,l)=>sum+l.samples,0),227);
assert.equal(new Set(levels.flatMap(l=>l.tracks.map(t=>t.artist))).size,204);
for(const pattern of ['0.6.4','(0.6 2.5 2.4 1.3 0.2 0.1).4']){
  const score=importer.ScoreLoader.loadAlphaTex(Array(4).fill(pattern).join(' '),new Settings());
  score.tracks[0].playbackInfo.program=25;
  const metrics=scan(score);
  assert.equal(metrics.tracks[0].motion.attacks,4);
  assert.equal(metrics.tracks[0].totalNotes,pattern.startsWith('(')?24:4);
  assert(metrics.autoDifficulty>=1.77&&metrics.autoDifficulty<=15.56);
  score.tracks[0].playbackInfo.program=33;
  assert.equal(scan(score).calibrationVersion,null);
}
assert.equal(levels.flatMap(t=>t.tracks).length,367);
levels.forEach((t,i)=>{assert.equal(t.stars,1+i/4);assert(t.tracks.length>=4)});
for (const type of ['bass','guitar']) {
  const bytes=readFileSync('extra/empty-'+type+'.gp');
  const score=importer.ScoreLoader.loadScoreFromBytes(bytes,new Settings());
  const a=scan(score);
  assert.equal(a.schemaVersion,8);
  assert(Number.isFinite(a.autoDifficulty));
}
const ukeScore=importer.ScoreLoader.loadAlphaTex('\\track "Ukulele" \\instrument 24 \\tuning A4 E4 C4 G4 . (0.4 0.3 0.2 3.1).4 0.3.4 2.2.4 0.1.4',new Settings());
const ukeBytes=new exporter.Gp7Exporter().export(ukeScore);
const ukeRound=importer.ScoreLoader.loadScoreFromBytes(ukeBytes,new Settings());
assert.deepEqual(ukeRound.tracks[0].staves[0].stringTuning.tunings,[69,64,60,67]);
assert.deepEqual(ukeRound.tracks[0].staves[0].bars[0].voices[0].beats[0].notes.map(n=>n.realValue).sort((a,b)=>a-b),[60,64,67,72]);
assert.equal(scan(ukeRound).calibrationVersion,null);
assert.equal(scan(ukeRound).tracks[0].instrument,'ukulele');
const assets=readdirSync('dist/assets').filter(n=>/^alphaTab[.-].*\.js$/.test(n));
const core=assets.find(n=>n.startsWith('alphaTab.core-'));
assert(core);
const engine=readFileSync('dist/assets/'+core,'utf8');
for(const marker of ['mtLoss','mtFade','mtTarget','mtLevel'])assert(engine.includes(marker),marker);
for(const prefix of ['alphaTab-','alphaTab.worker-','alphaTab.worklet-']){
  const file=assets.find(n=>n.startsWith(prefix));
  assert(file && readFileSync('dist/assets/'+file,'utf8').includes(core),prefix);
}
const dir=mkdtempSync(join(tmpdir(),'pulse-test-'));
const token=randomBytes(32).toString('hex');
const port=String(49000+Math.floor(Math.random()*9000));
const base='http://127.0.0.1:'+port;
const [cmd,...args]=process.argv[2]?[resolve(process.argv[2])]:['deno','run','--frozen','-A','backend/main.ts'];
const child=spawn(cmd,args,{windowsHide:true,stdio:'inherit',env:{...process.env,DATA_DIR:dir,MYTABS_PORT:port,MYTABS_SESSION:token,MYTABS_LAUNCH_BROWSER:'false'}});
const headers={'X-MyTabs-Session':token};
try{
  for(let i=0;i<180;i++){
    if(child.exitCode!==null)throw Error('Backend exited '+child.exitCode);
    try{if((await fetch(base,{headers})).headers.get('x-mytabs-ready')==='1')break}catch{}
    await delay(250);
  }
  assert.equal((await fetch(base)).status,403);
  assert.equal((await fetch(base,{headers:{...headers,origin:'https://example.invalid'}})).status,403);
  const get=async(path,method='GET')=>{
    const res=await fetch(base+path,{method,headers});
    assert.equal(res.status,200,path);
    const data=await res.json();assert.equal(data.ok,true);return data;
  };
  assert.deepEqual((await get('/api/tabs')).tabs,[]);
  await get('/api/new-tab/template/guitar','POST');
  assert.equal((await get('/api/tabs')).tabs.length,1);
  const created=await get('/api/new-tab/template/ukulele','POST');
  const ukeResponse=await fetch(base+'/api/tab/'+created.id+'/file',{headers});
  assert.equal(ukeResponse.status,200);
  const blankUke=importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(await ukeResponse.arrayBuffer()),new Settings());
  assert.deepEqual(blankUke.tracks[0].staves[0].stringTuning.tunings,[69,64,60,67]);
  assert.equal(scan(blankUke).tracks[0].instrument,'ukulele');
  // Two original GP exercises, identical bytes with a different name,
  // broken scores, and non-score resources mixed into one ZIP.
  const otherScore=importer.ScoreLoader.loadAlphaTex('\\title "Archive exercise" \\track "Guitar" . 0.6.4 2.6.4 4.6.4 5.6.4',new Settings());
  const otherBytes=new exporter.Gp7Exporter().export(otherScore);
  const zip=makeZip([
    {name:"nested/尤克里里.gp",bytes:ukeBytes,descriptor:true},
    {name:"another/duplicate.GP",bytes:ukeBytes,method:0},
    {name:"深层/子目录/练习.gp",bytes:otherBytes},
    {name:"broken.gp",bytes:"not a GP"},
    {name:"bad-crc.gp",bytes:otherBytes,crc:0},
    {name:"../outside.gp",bytes:otherBytes},
    {name:"README.txt",bytes:"not a score"}
  ]);
  const doArchive=async(body)=>{
    const result=await fetch(base+"/api/new-tab/archive",{method:"POST",headers:{...headers,"Content-Type":"application/zip"},body});
    assert.equal(result.status,200);
    const events=(await result.text()).trim().split("\n").map(JSON.parse);
    assert.equal(events[0].type,"start");assert.equal(events.at(-1).type,"done");
    return events;
  };
  const archiveEvents=await doArchive(zip),summary=archiveEvents.at(-1);
  assert.deepEqual([summary.total,summary.added,summary.skipped,summary.failed,summary.ignored],[6,2,1,3,1]);
  const imported=archiveEvents.filter(e=>e.type==="item"&&e.item.state==="added");
  assert.equal(imported.length,2);
  for(const e of imported){
    const tab=(await get("/api/tab/"+e.item.id)).tab;
    assert(tab.analytics?.score?.totalNotes>0);
    assert.equal(tab.title,e.item.title);
  }
  const repeat=(await doArchive(zip)).at(-1);
  assert.deepEqual([repeat.added,repeat.skipped,repeat.failed],[0,3,3]);
  assert.equal((await get("/api/tabs")).tabs.length,4);
  const emptyZip=await fetch(base+"/api/new-tab/archive",{method:"POST",headers,body:makeZip([{name:"README.txt",bytes:"ignore"}])});
  assert.equal(emptyZip.status,400);
  const gp8=await gp8Fixture();
  const upload=async(bytes,name,auto=true,title="Manual title",artist="")=>{
    const form=new FormData();form.append("file",new Blob([bytes]),name);form.append("title",title);form.append("artist",artist);if(auto)form.append("autoMetadata","1");
    const res=await fetch(base+"/api/new-tab",{method:"POST",headers,body:form});assert.equal(res.status,200,await res.clone().text());return (await res.json()).id;
  };
  const id8=await upload(gp8.nonstandard,"GP8 \u6d4b\u8bd5.gp");
  const info8=(await get("/api/tab/"+id8)).tab;
  assert.equal(info8.title,gp8.title);assert.equal(info8.artist,gp8.composer);assert.equal(info8.originalFilename,"GP8 \u6d4b\u8bd5.gp");assert(info8.analytics.score.totalNotes>0);
  const original=await fetch(base+"/api/tab/"+id8+"/file",{headers});assert.deepEqual(Buffer.from(await original.arrayBuffer()),gp8.nonstandard);
  const playback=await fetch(base+"/api/tab/"+id8+"/file?playback=1",{headers});assert.equal(playback.status,200);
  assert.equal(importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(await playback.arrayBuffer()),new Settings()).title,gp8.title);
  const compatible=await get("/api/tab/"+id8+"/playback-model");assert.equal(compatible.title,gp8.title);assert(compatible.xml.includes("GPIF"));
  assert.equal((await fetch(base+"/api/tab/"+id8+"/playback-model")).status,403);
  const event8=await doArchive(makeZip([{name:"GP8-original.gp",bytes:gp8.ordinary},{name:"gp8-other.gp",bytes:gp8.nonstandard}]));
  assert.equal(event8.at(-1).skipped,1);assert.equal(event8.at(-1).added,1);
  assert.equal(event8.find(e=>e.type==="item"&&e.item.state==="added").item.artist,gp8.composer);
  const olderId=await upload(gp8.ordinary,"older.gp",false);
  assert.equal((await get("/api/tab/"+olderId)).tab.title,"Manual title");
  const bulk=await get("/api/tabs/repair-metadata","POST");assert(bulk.repaired>=1);
  const bulkUpdated=(await get("/api/tab/"+olderId)).tab;
  assert.equal(bulkUpdated.title,"Manual title");assert.equal(bulkUpdated.artist,gp8.composer);
  const repaired=(await get("/api/tab/"+olderId+"/recover-metadata","POST")).tab;
  assert.equal(repaired.title,gp8.title);assert.equal(repaired.artist,gp8.composer);
  const mojibake=new TextDecoder("windows-1252").decode(new TextEncoder().encode(gp8.title));
  const corruptedId=await upload(gp8.ordinary,"legacy-title.gp",false,mojibake,"Manual artist");
  await get("/api/tabs/repair-metadata","POST");
  const repairedTitle=(await get("/api/tab/"+corruptedId)).tab;
  assert.equal(repairedTitle.title,gp8.title);assert.equal(repairedTitle.artist,"Manual artist");
  const cfgPath=join(dir,"tabs",corruptedId,"config.json");
  const config=JSON.parse(readFileSync(cfgPath,"utf8"));
  const scorePath=join(dir,"tabs",corruptedId,config.tab.filename);
  const originalBytes=readFileSync(scorePath);
  delete config.tab.analytics.compatRevision;
  config.tab.title=mojibake;config.tab.fav=true;config.tab.ratingSource="manual";config.tab.difficulty=6.25;
  writeFileSync(cfgPath,JSON.stringify(config));
  const compat=await get("/api/tabs/check-compatibility","POST");
  const issue=compat.issues.find(i=>i.id===corruptedId);
  assert(issue.repairable&&issue.reasons.includes("analysis")&&issue.reasons.includes("metadata"));
  const reimport=await fetch(base+"/api/tabs/reimport-compatibility",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({ids:[corruptedId]})});
  assert.equal(reimport.status,200);assert.equal((await reimport.json()).repaired,1);
  const afterRepair=JSON.parse(readFileSync(cfgPath,"utf8"));
  assert.equal(afterRepair.tab.title,gp8.title);assert.equal(afterRepair.tab.artist,"Manual artist");
  assert.equal(afterRepair.tab.fav,true);assert.equal(afterRepair.tab.difficulty,6.25);
  assert.deepEqual(afterRepair.audio,config.audio);assert.deepEqual(readFileSync(scorePath),originalBytes);
  writeFileSync(scorePath,"broken");
  assert((await get("/api/tabs/check-compatibility","POST")).issues.some(i=>i.id===corruptedId&&!i.repairable&&i.replaceable));
  const replaceSource=async bytes=>{
    const form=new FormData();form.append("file",new Blob([bytes]),"replacement.gp");
    return fetch(base+"/api/tab/"+corruptedId+"/reimport-source",{method:"POST",headers,body:form});
  };
  assert.equal((await replaceSource("invalid score")).status,400);
  assert.equal(readFileSync(scorePath,"utf8"),"broken");
  const replacement=await replaceSource(originalBytes);
  assert.equal(replacement.status,200);const replaced=(await replacement.json()).tab;
  assert.equal(replaced.id,corruptedId);assert.equal(replaced.fav,true);assert.equal(replaced.difficulty,6.25);
  assert.equal(readFileSync(scorePath,"utf8"),"broken");
  assert.deepEqual(readFileSync(join(dir,"tabs",corruptedId,replaced.filename)),originalBytes);
  assert(!(await get("/api/tabs/check-compatibility","POST")).issues.some(i=>i.id===corruptedId));
  console.log("PASS: compatibility scan, in-place reanalysis, protected originals and manual ratings, safe source replacement");
  console.log("PASS GP8 API: metadata import, original preservation, normalized playback, authenticated fallback and metadata recovery");
  console.log('PASS: ordinary ZIP batch import, nested GP metadata, deduplication, partial failure and reimport');
  console.log('PASS: ukulele GP decoding, tuning, playable pitches, template and non-guitar difficulty');
  console.log('PASS: benchmark, decoder, voice bundles, access control, empty library, template import');
}finally{
  if(child.exitCode===null){const end=once(child,'exit');child.kill();await end;}
  rmSync(dir,{recursive:true,force:true,maxRetries:4});
}

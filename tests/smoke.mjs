import './articulation.mjs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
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
  console.log('PASS: ukulele GP decoding, tuning, playable pitches, template and non-guitar difficulty');
  console.log('PASS: benchmark, decoder, voice bundles, access control, empty library, template import');
}finally{
  if(child.exitCode===null){const end=once(child,'exit');child.kill();await end;}
  rmSync(dir,{recursive:true,force:true,maxRetries:4});
}

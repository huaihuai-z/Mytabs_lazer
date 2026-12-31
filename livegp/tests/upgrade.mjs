import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {topNote, numberedPitch} from '../scripts/numbered.mjs';
import {melodyVoice, numberedStaves} from '../src/melody.ts';
import {noteFrame} from '../src/performance.ts';
import {existsSync} from 'node:fs';

test('Vocal cursor stays in bar 102 before the condensed rest', {
  skip: !existsSync('用户资料/TestGP/クリスマスのうた.gp')
}, async t=>{
  const server=await createServer({server:{host:'127.0.0.1',port:5301,open:false},logLevel:'error'});
  await server.listen();t.after(()=>server.close());
  const browser=await chromium.launch({channel:process.env.LIVEGP_BROWSER||'msedge'});
  t.after(()=>browser.close());
  const page=await browser.newPage({ locale: 'zh-CN' });
  page.setDefaultTimeout(10000);
  await page.route('**/src/main.ts*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:await response.text()+`
      window.pick=()=>openSong(library.find(x=>x.name.includes('クリスマスのうた')));
      window.checkMelody=()=>{
        const start=timeline.find(t=>t.masterBar.index===5).start;
        const row=tr.notes.find(r=>r.at>=start && r.voice===0 && r.note.realValue===73);
        const seen=[];
        const draw=stage.draw, follow=g.follow, saved=tick;
        try {
          stage.draw=(_,notes)=>seen.push(notes.map(n=>n.realValue));
          tick=row.at;
          for (g.follow of [true,false]) refresh(true);
          return seen;
        } finally {stage.draw=draw; g.follow=follow; tick=saved; refresh(true)}
      };
      window.go=n=>jump(timeline.find(t=>t.masterBar.index===n-1).start);
      window.restExit=()=>api.tickCache.multiBarRestInfo.get(102).at(-1)+2;
      window.sample=()=>{
        const el=document.querySelector('.at-cursor-beat');
        const bounds=document.querySelector('.at-cursor-bar').getBoundingClientRect();
        return [bar+1,(el.getBoundingClientRect().left-bounds.left)/bounds.width,tick];
      };`});
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('#play:enabled');
  await page.evaluate(()=>pick());
  await page.waitForSelector('#play:enabled');
  await page.selectOption('#voice','0');
  await page.selectOption('#view','5');
  await page.waitForSelector('#score text[style*="16px"]');
  const headings=await page.locator('#score text').filter({hasText:/^Intro-I{1,2}$/}).evaluateAll(nodes=>
    nodes.map(n=>n.getBoundingClientRect().top-n.closest('svg').getBoundingClientRect().top));
  assert.equal(headings.length,2);
  assert.ok(headings.every(y=>y>=0 && Math.abs(y-headings[0])<1),JSON.stringify(headings));
  assert.deepEqual(await page.evaluate(()=>checkMelody()),[[73],[73]]);
  await page.selectOption('#view','2');
  assert.deepEqual(await page.evaluate(()=>checkMelody().map(a=>a.sort())),[[69,73],[69,73]]);
  await page.selectOption('#view','5');
  await page.waitForSelector('#score text[style*="16px"]');
  await page.evaluate(()=>go(101));
  await page.click('#play');
  await page.waitForFunction(()=>sample()[0]===102);
  const points=await page.evaluate(async()=>{
    const a=[];
    while(a.length<42 && sample()[0]<=103){
      await new Promise(r=>setTimeout(r,100));
      a.push(sample());
    }
    return a;
  });
  const xs=points.filter(([n])=>n===102).map(([,x])=>x);
  assert.ok(xs.length>4 && xs.every((x,i)=>x>=-.05&&x<1.1&&(!i||x>=xs[i-1]-.02)) && xs.at(-1)>.8,JSON.stringify(xs));
  assert.ok(points.some(([n,x])=>n===103 && x>=0 && x<1));
  const exit=await page.evaluate(()=>restExit());
  await page.evaluate(n=>go(n-1),exit);
  await page.waitForFunction(n=>sample()[0]===n,exit);
  await page.waitForTimeout(380);
  const after=await page.evaluate(()=>sample());
  assert.ok(after[1]>=-.02 && after[1]<1,JSON.stringify(after));
  await page.evaluate(()=>go(118));
  await page.waitForTimeout(450);
  const [bar,x]=await page.evaluate(()=>sample());
  assert.ok(bar===118 && x>=0 && x<1,JSON.stringify({bar,x}));
});

test('Numbered ties resolve both endpoints on their own voice line',()=>{
  const bars=[0,1].map(index=>({id:index,index,voices:[0,1].map(()=>({beats:[{notes:[{}]}]}))}));
  const staff={bars};
  for (const v of [0,1]) {
    const [from,to]=bars.map(b=>b.voices[v].beats[0].notes[0]);
    from.tieDestination=to;
    to.tieOrigin=from;
    to.isTieDestination=true;
  }
  const lines=numberedStaves({staff,t:{staves:[staff]}},[0,1]);
  assert.equal(new Set(lines.flatMap(s=>s.bars.map(b=>b.id))).size,4);
  for (const line of lines) {
    const [from,to]=line.bars.map(b=>b.voices[0].beats[0]);
    assert.equal(from.notes[0].tieDestination.beat,to);
    assert.equal(to.notes[0].tieOrigin.beat,from);
    assert.equal(from.notes[0].beat.voice.bar,line.bars[0]);
  }
});
test('Grand staff allows a higher entry during sustained bass without editing playback',()=>{
  const right={beats:[]},left={beats:[]};
  right.beats=[{voice:right,notes:[],isRest:true,displayStart:0,displayDuration:960},
    {voice:right,notes:[{realValue:73}],displayStart:960,displayDuration:2880}];
  left.beats=[{voice:left,notes:[{realValue:48}],displayStart:0,displayDuration:3840,duration:1}];
  const view=melodyVoice({},[right,left]);
  assert.deepEqual(view.beats.map(b=>b.displayDuration),[960,2880]);
  assert.equal(view.beats[0].duration,4);
  assert.equal(left.beats[0].displayDuration,3840);
});

test('GB/T 46845 §6.2.7 middle 1 and relative minor 6 in all 15 signatures',()=>{
  // Cb Gb Db Ab Eb Bb F C G D A E B F# C# (written pitches, MIDI C4=60).
  const ones=[59,66,61,68,63,58,65,60,67,62,69,64,59,66,61];
  for(let ks=-7;ks<=7;ks++){
    const root=(ks*4+28)%7;
    for(let step=-14;step<=14;step++){
      const index=(step+14)%7;
      const letter=(root+index)%7;
      const order=ks<0?[6,2,5,1,4,0,3]:[3,0,4,1,5,2,6];
      for(const change of [-1,0,1]){
        const accidentalOffset=(order.indexOf(letter)<Math.abs(ks)?Math.sign(ks):0)+change;
        const value=ones[ks+7]+12*Math.floor(step/7)+[0,2,4,5,7,9,11][index]+change;
        assert.deepEqual(numberedPitch(ks,value,{degree:letter,accidentalOffset}),{digit:String(index+1),dots:Math.floor(step/7)});
      }
    }
  }
  assert.equal(topNote({notes:[{realValue:40},{realValue:61},{realValue:65,isDead:true},{realValue:44}]}).realValue,61);
});
test('Numbered stage filters both current and upcoming notes without reviving pedal or finger tails',()=>{
  const [low,high,other,next]=[69,73,80,60].map(realValue=>({realValue}));
  const rows=[low,high,other,next].map((note,i)=>({note,voice:i===2?1:0,
    at:i===3?100:0,end:i===3?150:300,maxEnd:300,limit:400}));
  const frame=t=>noteFrame(rows,t,0,20,new Set([high,other,next]));
  assert.deepEqual(frame(0).notes,[high]);
  assert.deepEqual(frame(0).future,[next]);
  assert.deepEqual(frame(105).active,[rows[3]]);
  assert.deepEqual(frame(175).notes,[]);
  assert.equal(noteFrame(rows,105,-1).notes.length,4);
  assert.deepEqual(noteFrame(rows,105,-1,20,new Set([high,other,next])).notes,[next,other]);
});
test('Numbered voices share bar bounds, mobile section follows jumps, rests stay within the bar',async t=>{
  const server=await createServer({server:{host:'127.0.0.1',port:5312,open:false},logLevel:'error'});
  await server.listen(); t.after(()=>server.close());
  const browser=await chromium.launch({channel:process.env.LIVEGP_BROWSER||'msedge'});
  t.after(()=>browser.close());
  const page=await browser.newPage({ locale: 'zh-CN',viewport:{width:1280,height:880}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/main.ts*',async r=>{
    const response=await r.fetch();
    await r.fulfill({response,body:await response.text()+
      '\nwindow.inspectScore=()=>({tr,api,stage,timeline,jump,refresh,melodyNotes});'});
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('#play:enabled');
  await page.selectOption('#view','5');
  await page.waitForFunction(()=>inspectScore().tr.t.liveGPNumberedStaves?.length===3);
  await page.waitForTimeout(450);
  const count=await page.evaluate(()=>{
    const {tr,timeline,jump,stage,refresh}=inspectScore();
    const draw=stage.draw;
    let seen=[];
    try{
      stage.draw=(_,notes)=>seen=notes;
      jump(timeline[5].start+1000);
      refresh(true);
      return seen.map(n=>n.beat.voice.index).sort();
    }finally{stage.draw=draw}
  });
  assert.deepEqual(count,[0,1]);
  const rows=await page.locator('#score text').filter({hasText:/^1\s*=/}).count();
  assert.equal(rows,3);
  await page.selectOption('#voice','1');
  await page.waitForFunction(()=>inspectScore().tr.t.liveGPNumberedStaves.length===1);
  await page.selectOption('#voice','-1');
  await page.selectOption('#view','2');
  await page.setViewportSize({width:900,height:410});
  await page.waitForTimeout(700);
  const activeSection=page.locator('#segments button.active');
  const initial=await activeSection.getAttribute('data-tick');
  assert.deepEqual(await activeSection.evaluate(el=>{
    const css=getComputedStyle(el);
    return [el.offsetHeight,css.borderBottomWidth,css.boxShadow];
  }),[12,'5px','none']);
  // The vocal track ends in nine silent measures, 152–160. Verify both
  // their slices of the shared rest and the uncompressed single-bar case.
  for (const condensed of [true,false]) {
    if (!condensed) {
      await page.click('[data-page="settings"]');
      await page.uncheck('[data-field="g.multiBarRest"]');
      await page.click('#panelClose');
      await page.waitForFunction(()=>inspectScore().api.boundsLookup.findMasterBarByIndex(159));
    }
    for (const index of [151,153,154,155,159]) {
      for (const fraction of [.1,.55,.94]) {
        const ratio=await page.evaluate(([index,fraction])=>{
          const {timeline,jump}=inspectScore();
          const m=timeline.find(v=>v.masterBar.index===index);
          jump(m.start+(m.end-m.start)*fraction);
          const line=document.querySelector('.at-cursor-beat').getBoundingClientRect();
          const box=document.querySelector('.at-cursor-bar').getBoundingClientRect();
          return (line.left+line.width/2-box.left)/box.width;
        },[index,fraction]);
        const expected=condensed ? (index-151+fraction)/9 : fraction;
        assert.ok(Math.abs(ratio-expected)<.025,JSON.stringify({index,fraction,ratio,expected}));
      }
    }
  }
  assert.notEqual(await activeSection.getAttribute('data-tick'),initial);
  assert.deepEqual(errors,[]);
});
test('Numbered staff, paused/playing score clicks, keyboard loops, hiding and audible click',async t=>{
  const server=await createServer({server:{host:'127.0.0.1',port:5299,open:false},logLevel:'error'});
  await server.listen();t.after(()=>server.close());
  const browser=await chromium.launch({channel:process.env.LIVEGP_BROWSER||'msedge'});
  t.after(()=>browser.close());
  const page=await browser.newPage({ locale: 'zh-CN',viewport:{width:1366,height:850}});
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const connect=AudioNode.prototype.connect;
    window.peak=0;
    window.clickPeaks=[];
    AudioNode.prototype.connect=function(...args){
      if(args[0]===this.context.destination){
        const analyser=this.context.createAnalyser();
        connect.call(this,analyser);
        const samples=new Float32Array(analyser.fftSize);
        setInterval(()=>{
          analyser.getFloatTimeDomainData(samples);
          const amplitude=Math.max(...samples);
          window.peak=Math.max(window.peak,amplitude);
          if(amplitude<0.001)return;
          const now=performance.now(), last=window.clickPeaks.at(-1);
          if(!last || now-last.start>210)window.clickPeaks.push({start:now,amplitude});
          else last.amplitude=Math.max(last.amplitude,amplitude);
        },10);
      }
      return connect.apply(this,args);
    };
  });
  await page.route("**/src/main.ts*",async r=>{
    const response=await r.fetch();
    await r.fulfill({response,body:await response.text()+
      "\nwindow.state=()=>({playing,tick,p,g,api,tr,model,jump,mixAudio,mix,timeline,stage,refresh});"});
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('#play:enabled');
  await page.selectOption('#track','1');
  await page.selectOption('#view','5');
  await page.evaluate(()=>{
    const {tr,stage,jump,refresh}=state();
    const row=tr.notes.find(r=>r.voice===0 && r.note.beat.notes.length>1 &&
      !r.note.isDead && r.note.realValue===Math.max(...r.note.beat.notes.map(n=>n.realValue)));
    if(!tr.strings || !row)throw Error('Missing guitar chord fixture');
    const draw=stage.draw;
    try {
      let shown;
      stage.draw=(_,notes)=>shown=notes;
      jump(row.at);
      refresh(true);
      if(shown.length!==1 || shown[0]!==row.note)throw Error('Incorrect guitar melody');
    } finally { stage.draw=draw; jump(0); }
  });
  await page.waitForSelector('#score text[style*="16px"]');
  const digits=page.locator('#score text').filter({hasText:/^[0-7]$/});
  await page.waitForTimeout(350);
  const targets=page.locator('#score text[style*="16px"]').filter({hasText:/^[1-7]$/});
  await targets.first().click({force:true});
  await page.waitForTimeout(250);
  const at=await page.evaluate(()=>state().tick);
  assert.ok(at>0);
  assert.equal(await page.evaluate(()=>state().playing),false);
  await page.keyboard.press('a');
  await page.keyboard.press('b');
  assert.ok(await page.evaluate(()=>state().p.loop));
  await page.keyboard.press('l');
  await page.keyboard.press('i');
  assert.equal(await page.locator('footer').isVisible(),false);
  await page.keyboard.press('i');
  await page.keyboard.press('Home');
  await page.evaluate(()=>{const s=state();s.model.tracks.forEach((_,i)=>s.mix(i).mute=true);s.mixAudio()});
  await page.keyboard.press('m');
  assert.equal(await page.evaluate(()=>state().p.metro),65);
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>state().playing);
  await page.waitForFunction(()=>window.clickPeaks.length>=5);
  const peaks=await page.evaluate(()=>window.clickPeaks.map(h=>h.amplitude));
  assert.ok(Math.max(...peaks)>1.25*Math.min(...peaks),'Strong and weak clicks should differ');
  assert.ok(await page.evaluate(()=>window.peak>.00001),'Muted tracks should still have metronome output');
  await targets.first().click({force:true});
  await page.waitForTimeout(250);
  assert.ok(await page.evaluate(at=>state().playing&&state().tick>=at,at));
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>!state().playing);
  await page.keyboard.press('m');
  await page.click('#practice');
  await page.locator('[data-field=metroOn]').check();
  assert.equal(await page.evaluate(()=>state().p.metro),65);
  await page.locator('[data-field=metro]').press('End');
  assert.deepEqual(await page.evaluate(()=>[state().p.metro,state().api.metronomeVolume]),[200,2.5]);
  await page.locator('[data-field=metroOn]').uncheck();
  await page.locator('[data-field=metroOn]').check();
  assert.equal(await page.evaluate(()=>state().p.metro),200);
  await page.keyboard.press('Escape');
  assert.ok(await digits.count());
  await page.keyboard.press('s');
  const viewKeys=page.getByRole('button',{name:'查看键位'});
  await viewKeys.click();
  await page.click('#backToSettings');
  await viewKeys.click();
  await page.keyboard.press('Escape');
  await viewKeys.waitFor();
  const size=page.locator('[data-field="g.numberedSize"]');
  assert.equal(await size.inputValue(),'0');
  await size.selectOption('22');
  await page.waitForSelector('#score text[style*="22px"][style*="LiveGP DIN"]');
  await size.selectOption('0');
  await page.selectOption('[data-field="g.tabFont"]','mono');
  await page.waitForSelector('#score text[style*="16px"][style*="LiveGP Mono"]');
  await page.keyboard.press('Escape');
  await page.keyboard.press('/');
  await page.waitForSelector('.shortcut');
  assert.equal(await page.locator('.shortcut').filter({hasText:'进入 / 退出演奏模式'}).locator('kbd').textContent(),'F');
  assert.equal(await page.locator('.shortcut').filter({hasText:'键盘快捷键'}).locator('kbd').textContent(),'/');
  assert.equal(await page.locator('#backToSettings').isVisible(),false);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#panel').isVisible(),false);
  await page.keyboard.press('o');
  const searchInput=page.locator('#panel article input:not([type=file])').first();
  await searchInput.click();
  await page.keyboard.press('/');
  assert.equal(await searchInput.inputValue(),'/');
  assert.equal(await page.locator('.shortcut').count(),0);
  await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
});


import test from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {createServer} from "vite";

test("Concert controls, mobile favorites, lyrics and storage",async t=>{
  const server=await createServer({server:{host:"127.0.0.1",port:5307},logLevel:"error"});
  await server.listen();
  t.after(()=>server.close());
  const browser=await chromium.launch({channel:process.env.LIVEGP_BROWSER||"msedge"});
  t.after(()=>browser.close());
  const p=await browser.newPage({ locale: 'zh-CN',viewport:{width:390,height:844}});
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.addInitScript(()=>{
    localStorage.setItem("livegp",JSON.stringify({keepAwake:true}));
    window.wakeRequests=0;
    Object.defineProperty(navigator,"wakeLock",{value:{async request(){
      window.wakeRequests++;
      throw new DOMException("Denied","NotAllowedError");
    }}});
  });
  await p.goto(server.resolvedUrls.local[0]);
  await p.waitForSelector("#play:enabled");
  const checks=await p.evaluate(async()=>{
    const {bindLyricPhrases}=await import("/src/music.ts");
    const {numberedStaves}=await import("/src/melody.ts");
    const events=Array.from("abcdefghijklmnop",x=>({lines:[x]}));
    bindLyricPhrases(events,["abcdefghijklm\r\nn\r\n\r\nop"]);
    const fallback=bindLyricPhrases([{lines:["a"]}],["a"]);
    const group={beats:[]};
    group.beats=[0,1,2].map(()=>({tupletGroup:group, notes:[]}));
    const staff={bars:[{index:0,voices:[{beats:group.beats}]}]};
    const [line]=numberedStaves({staff,t:{staves:[staff]}},[0],null);
    const voice=line.bars[0].voices[0], copy=voice.beats[0].tupletGroup;
    return [
      events[0].phrases[0]===events[12].phrases[0],
      events[12].phrases[0]!==events[13].phrases[0],
      events[14].phrases[0].paragraph===1,
      !fallback[0].phrases,
      copy!==group && copy.voice===voice && copy.beats.length===3 &&
        copy.beats.every((beat,i)=>beat===voice.beats[i] && beat.tupletGroup===copy),
    ];
  });
  assert.deepEqual(checks,[true,true,true,true,true]);
  await p.click("[data-page=library]");
  const stars=await p.locator('#list [data-action^="star:"]').evaluateAll(stars=>stars.map(el=>el.getBoundingClientRect().right));
  assert.ok(stars.length>1 && new Set(stars).size===1);
  assert.equal(await p.locator("#panel .hostMode").count(),0);
  await p.keyboard.press("Escape");
  await p.click("[data-page=settings]");
  assert.equal(await p.locator('[data-field="g.keepAwake"]').count(),0);
  await p.click("[data-page=usage]");
  await p.getByText(/个人数据约/).waitFor();
  await p.click("#backToSettings");
  await p.check('[data-field="g.lyrics"]');
  await p.selectOption('[data-field="g.lyricSize"]',"24");
  await p.selectOption('[data-field="lyricTrack"]',{index:1});
  await p.setInputFiles("[data-slot=day] input", "src/author.png");
  await p.click("#applyCrop");
  await p.waitForSelector("#cropEditor", {state:"hidden"});
  await p.keyboard.press("Escape");
  await p.setViewportSize({width:844,height:390});
  await p.click("#liveEnter");
  await p.waitForSelector("#liveBar");
  const initialHeight=(await p.locator("#viewport").boundingBox()).height;
  const lyricTop=await p.locator("#lyric").evaluate(el=>el.getBoundingClientRect().top);
  assert.ok(initialHeight>250 && lyricTop>300);
  assert.ok(await p.locator("#lyric.lyricPause").count());
  const controls=p.locator("#liveControls");
  const initial=await controls.boundingBox();
  assert.ok(Math.abs(initial.y+initial.height-lyricTop+8)<1);
  assert.equal(await p.locator("#viewport").evaluate(el=>getComputedStyle(el).isolation),"isolate");
  await p.click("#liveLock");
  await p.keyboard.press("ArrowRight");
  assert.match(await p.innerText("#liveBeat"),/1\/160/);
  await p.click("#liveMore");
  await p.click("#liveExit");
  await p.waitForSelector("#transport");
  await p.keyboard.press("f");
  await p.waitForSelector("#liveBar");
  // Bar 13 begins with a rest. Bar 14 has an active syllable on the downbeat.
  for(let i=0;i<13;i++)await p.keyboard.press("ArrowRight");
  await p.waitForTimeout(350);
  assert.match(await p.innerText("#liveBeat"),/14\/160/);
  await p.waitForSelector("#lyric b");
  assert.equal((await p.locator("#viewport").boundingBox()).height,initialHeight);
  assert.equal(await p.locator("#lyric").evaluate(el=>getComputedStyle(el).opacity),"1");
  assert.equal(await p.locator("#lyric").evaluate(el=>getComputedStyle(el).fontSize),"24px");
  assert.equal(await p.locator("#lyric .verse").count(),2);
  for(const rows of [2,1]){
    if(rows===1){
      await p.click("#liveExit");
      await p.click("[data-page=settings]");
      await p.selectOption('[data-field="g.lyricRows"]',"1");
      await p.keyboard.press("Escape");
      await p.click("#liveEnter");
    }
    await p.click("#liveMore");
    assert.equal(await p.locator("#lyric .verse").count(),rows);
    const bar=await controls.boundingBox(), lyrics=await p.locator("#lyric").boundingBox();
    assert.ok(Math.abs(lyrics.y-bar.y-bar.height-8)<1);
    const image=await p.locator("#paperImage").boundingBox();
    assert.ok(Math.abs(image.y+image.height-lyrics.y-lyrics.height)<1);
    assert.equal(await p.locator("#lyric").evaluate(e=>getComputedStyle(e).backgroundColor),"rgba(0, 0, 0, 0)");
    assert.equal(await p.locator("#paperImage").evaluate(c=>c.getContext("2d").getImageData(5,c.height-5,1,1).data[3]),255);
  }
  await p.click("#livePlay");
  await p.waitForFunction(()=>document.querySelector("#livePlay").textContent==="暂停");
  await p.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  await p.click("#liveExit");
  await p.click("#play");
  assert.equal(await p.evaluate(()=>window.wakeRequests),0);
  assert.deepEqual(errors,[]);
});

test("Slash and simile expansion preserve source beats and repeat chains",async t=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},logLevel:"error"});
  t.after(()=>server.close());
  const {setNotation}=await server.ssrLoadModule("/src/notation.ts");
  const {model}=await import("@coderline/alphatab");
  const track={bars:[]};
  for(const mark of [0,0,2,3,2,3,1]){
    const bar=new model.Bar(), voice=new model.Voice(), beat=new model.Beat();
    bar.previousBar=track.bars.at(-1)?.bar;
    bar.simileMark=mark;
    bar.addVoice(voice);
    voice.addBeat(beat);
    if(!mark){
      const note=new model.Note();
      note.fret=track.bars.length+3;
      beat.addNote(note);
      beat.slashed=true;
    }
    track.bars.push({bar,voices:bar.voices});
  }
  const options={expandSimiles:true,expandSlashes:true};
  setNotation(track,options,false,model);
  const beats=track.bars.map(r=>r.bar.voices[0].beats[0]);
  assert.deepEqual(beats.map(b=>b.notes[0].fret),[3,4,3,4,3,4,4]);
  assert.equal(new Set(beats.map(b=>b.id)).size,7);
  assert.ok(beats.every((b,i)=>!b.slashed && b.voice.bar===track.bars[i].bar));
  setNotation(track,options,true,model);
  assert.deepEqual(track.bars.map(r=>r.bar.simileMark),[0,0,2,3,2,3,1]);
  assert.equal(track.bars[2].bar.liveGPRepeatVoices[0].beats[0],beats[2]);
  setNotation(track,{},false,model);
  assert.ok(beats[0].slashed && !track.bars[2].bar.liveGPRepeatVoices);
});


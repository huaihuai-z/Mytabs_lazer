import test from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {createServer} from "vite";

test("Library, storage and practice transitions", async t => {
  const server = await createServer({server:{host:"127.0.0.1",port:5396}, logLevel:"error"});
  await server.listen();
  t.after(()=>server.close());
  const browser = await chromium.launch({channel:process.env.LIVEGP_BROWSER || "msedge"});
  t.after(()=>browser.close());
  const p = await browser.newPage({ locale: 'zh-CN' });
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/src/main.ts*",async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:await response.text()+`
      window.review=()=>({capture, pending:!!pending, ready, name:item?.name,
        recent:library.find(x=>x.id===item?.id)?.recent, loop:p.loop,
        range:!!api.playbackRange});
      window.pickBeat=()=>api.beatMouseUp.trigger(tr.staff.bars[1].voices[0].beats[0]);
      window.bendWidths=()=>[8,15,163].map(i=>api.boundsLookup?.findMasterBarByIndex(i-1)?.realBounds.w);
      window.cursorState=()=>({tick, playing, cursorTick:api._previousTick,
        cursorBar:api._currentBeatBounds?.barBounds.masterBarBounds.index,bar});
    `});
  });
  await p.goto(server.resolvedUrls.local[0]);
  await p.waitForSelector("#play:enabled");
  await t.test("Removed metadata can be saved again without a reload",async()=>{
    const value=await p.evaluate(async()=>{
      const {settings}=await import("/src/storage.ts");
      settings.setItem("review","first");
      settings.removeItem("review");
      settings.setItem("review","second");
      return settings.getItem("review");
    });
    assert.equal(value,"second");
  });
  await t.test("No unrelated pinned result for an empty search",async()=>{
    await p.click("[data-page=library]");
    await p.fill("#query","no-match-000000");
    const count=await p.locator("#list .line").count();
    await p.fill("#query","");
    await p.keyboard.press("Escape");
    assert.equal(count,0);
  });
  await p.click("#practice");
  await p.click('[data-action="pickA"]');
  const name="LiveGP-DS-Coda.gp";
  await p.setInputFiles("#import","用户资料/TestGP/"+name);
  await p.waitForFunction(n=>review().name===n && review().ready && document.querySelector("#bar").textContent.includes("/ 12"),name);
  const state=await p.evaluate(()=>review());
  await t.test("Changing songs cancels the pending beat picker",()=>assert.equal(state.capture,""));
  await t.test("An imported score immediately has a recent timestamp",()=>assert.ok(state.recent>0));
  await p.keyboard.press("l");
  await p.click("#practice");
  await p.click('[data-action="pickA"]');
  await p.evaluate(()=>pickBeat());
  await t.test("Picking a new A releases the old playback range",async()=>{
    const after=await p.evaluate(()=>review());
    assert.equal(after.loop,false);
    assert.equal(after.range,false);
  });
  await p.keyboard.press("Escape");
  await p.setInputFiles("#import",{name,mimeType:"application/octet-stream",
    buffer:(await import("node:fs")).readFileSync("用户资料/TestGP/LiveGP-DC-Fine.gp")});
  await p.waitForSelector("#inherit");
  await p.keyboard.press("Escape");
  await p.waitForTimeout(120);
  await t.test("Cancelling replacement releases parsed score",async()=>{
    assert.equal(await p.evaluate(()=>review().pending),false);
  });
  await t.test("Bend clusters avoid excessive horizontal stretch",async()=>{
    await p.click("[data-page=library]");
    await p.click('[data-action="song:song:忘れてやらない.gp"]');
    await p.waitForFunction(()=>review().ready && document.querySelector("#bar").textContent.includes("/ 167"));
    await p.selectOption("#track",{label:"Lead Guitar"});
    await p.waitForFunction(()=>document.querySelector("#view").value==="1" && bendWidths().every(Number.isFinite));
    await p.waitForTimeout(400);
    const widths=await p.evaluate(()=>bendWidths());
    assert.ok(widths.every(w=>w>160 && w<440),JSON.stringify(widths));
  });
  await t.test("Returning from a suspended frame queue skips stale beats",async()=>{
    await p.click("#play");
    await p.waitForFunction(()=>cursorState().playing && cursorState().tick>100);
    const result=await p.evaluate(async()=>{
      const raf=window.requestAnimationFrame, queue=[], before=cursorState();
      window.requestAnimationFrame=fn=>queue.push(fn);
      Object.defineProperty(document,"hidden",{value:true,configurable:true});
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise(resolve=>setTimeout(resolve,3600));
      const hidden=cursorState();
      delete document.hidden;
      window.requestAnimationFrame=raf;
      queue.forEach(fn=>requestAnimationFrame(fn));
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise(requestAnimationFrame);
      return {before,hidden,after:cursorState(),queued:queue.length};
    });
    await p.click("#play");
    const {before,hidden,after,queued}=result;
    assert.ok(hidden.bar>before.bar, JSON.stringify(result));
    assert.ok(queued<30, JSON.stringify(result));
    assert.ok(after.playing && after.cursorTick>=hidden.tick);
    assert.equal(after.cursorBar,hidden.bar);
  });
  assert.deepEqual(errors,[]);
});


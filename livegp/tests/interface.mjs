import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { createServer } from "vite";
import { languages } from "../src/locale.ts";

async function preview(t, options) {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 5395, open: false },
    logLevel: "error",
  });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.env.LIVEGP_BROWSER || "msedge",
  });
  t.after(() => browser.close());
  const page = await browser.newPage(options);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  return { page, url: server.resolvedUrls.local[0] };
}

test("SoundFont changes reuse MIDI, restore the mix and keep AB playback in place", async t => {
  const {page,url} = await preview(t,{locale:"zh-CN",viewport:{width:1366,height:768}});
  page.setDefaultTimeout(15000);
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,"deviceMemory",{value:8, configurable:true});
    window.midiPosts = 0;
    window.fontPosts = [];
    window.levels = {};
    window.audible = false;
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(destination,...args) {
      if (destination === this.context.destination) {
        const analyser = this.context.createAnalyser();
        connect.call(this,analyser);
        const data = new Float32Array(analyser.fftSize);
        setInterval(() => {
          analyser.getFloatTimeDomainData(data);
          if (data.some(x=>Math.abs(x)>.001)) window.audible = true;
        }, 25);
      }
      return connect.call(this,destination,...args);
    };
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(message,...args) {
      if (message.cmd === "alphaSynth.loadMidi") window.midiPosts++;
      if (message.cmd === "alphaSynth.setChannelVolume") levels[message.channel]=message.volume;
      if (message.cmd === "alphaSynth.loadSoundFontBytes")
        fontPosts.push({bytes:message.data.length,transfer:args[0]?.[0]===message.data.buffer});
      return post.call(this,message,...args);
    };
  });
  await page.route("**/src/main.ts*",async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:await response.text()+`
      window.sfState=()=>({ready,playing,tick,seekAfter,waiting,range:api.playbackRange?.startTick,
        channel:model.tracks[0].t.playbackInfo.primaryChannel, font:g.font,
        cached:api.player.instance.liveGPPrevious});
      window.sfLoop=()=>{
        p.loop=true;
        p.a=timeline[12].start;
        p.b=timeline[30].end;
        setRange();
        seek(timeline[15].start);
        return {start:p.a, tick};
      };
      window.startFont=id=>loadFont(allFonts().find(x=>x.id===id));
    `});
  });
  await page.goto(url);
  await page.waitForSelector("#play:enabled");
  assert.equal(await page.evaluate(()=>midiPosts),1);
  await page.click("[data-page=mixer]");
  await page.locator('[data-field="m.0.volume"]').evaluate(el=>{
    el.value="43";
    el.dispatchEvent(new Event("change",{bubbles:true}));
  });
  await page.keyboard.press("Escape");
  const old=await page.evaluate(()=>sfLoop());
  await page.waitForFunction(({tick})=>sfState().seekAfter==null && Math.abs(sfState().tick-tick)<3,old);
  await page.click("[data-page=settings]");
  const sel='[data-field="g.font"]';
  const first=await page.inputValue(sel);
  const second=await page.locator(sel+" option").evaluateAll(o=>o.find(i=>i.value.endsWith(".sf3"))?.value ?? o[1]?.value);
  assert.ok(second);
  await page.evaluate(()=>window.originalSvg=document.querySelector("#score svg text"));
  const change=async id=>{
    await page.selectOption(sel,id);
    await page.waitForFunction(id=>sfState().font===id && sfState().ready &&
      !sfState().waiting && sfState().seekAfter==null,id);
    assert.equal(await page.evaluate(()=>levels[sfState().channel]),.43);
    assert.equal(await page.evaluate(()=>sfState().range),old.start);
    assert.equal(await page.evaluate(()=>originalSvg.isConnected),true);
  };
  await change(second);
  assert.ok(Math.abs((await page.evaluate(()=>sfState().tick))-old.tick)<3);
  await change(first);
  assert.equal(await page.evaluate(()=>fontPosts.at(-1).bytes),0);
  assert.ok(await page.evaluate(()=>fontPosts.every(x=>x.transfer)));
  assert.equal(await page.evaluate(()=>midiPosts),1);
  await page.keyboard.press("Escape");
  await page.click("#play");
  await page.waitForFunction(tick=>sfState().playing && sfState().tick>tick+120,old.tick);
  await page.waitForFunction(()=>audible);
  await page.click("[data-page=settings]");
  const before=await page.evaluate(()=>sfState().tick);
  await change(second);
  await page.waitForFunction(tick=>sfState().playing && sfState().tick>tick+120,before);
  await page.evaluate(()=>window.audible = false);
  await page.waitForFunction(()=>audible);
  await page.keyboard.press("Escape");
  await page.click("#play");
  await page.waitForFunction(()=>!sfState().playing);
  await page.evaluate(async ([first,second])=>{
    await Promise.all([startFont(first),startFont(second),startFont(first)]);
  },[first,second]);
  await page.waitForFunction(()=>sfState().ready&&!sfState().waiting);
  assert.equal(await page.evaluate(()=>sfState().font),first);
  await page.evaluate(()=>Object.defineProperty(navigator,"deviceMemory",{value:2}));
  await page.evaluate(id=>startFont(id), second);
  assert.equal(await page.evaluate(()=>sfState().cached),undefined);
  await page.evaluate(id=>startFont(id),first);
  assert.ok(await page.evaluate(()=>fontPosts.at(-1).bytes)>0);
  assert.equal(await page.evaluate(()=>sfState().cached),undefined);
});

test("Tablet immersion keeps rotation automatic, uses the live viewport and retries once", async (t) => {
  const { page, url } = await preview(t, {
    locale: "zh-CN", viewport: { width: 1280, height: 889 }, hasTouch: true,
  });
  await page.addInitScript(() => {
    let notify;
    let state = {
      deviceType: "tablet", orientation: "landscape", immersive: false,
      safeArea: { top: 68, left: 25, right: 20, bottom: 27 },
      viewport: { width: 1210, height: 840 },
    };
    window.modes = [];
    window.signal = patch => notify(state = { ...state, ...patch });
    window.toy = {
      isSupport: async () => true,
      onContainerChange(fn) { notify = fn; return () => { notify = null; }; },
      getContainerState() {
        if (window.delayRead) {
          window.delayRead = false;
          return new Promise(resolve => {
            const snapshot = state;
            window.finishOldRead = () => resolve(snapshot);
          });
        }
        return Promise.resolve(state);
      },
      async setContainerMode(mode) {
        if (!notify) throw Error("missing subscription");
        window.modes.push(mode);
        window.signal({}); // A notification alone does not confirm a mode change.
      },
      onPageClose(fn) { window.closeToy = fn; return () => {}; },
    };
  });
  await page.goto(url);
  await page.waitForSelector("#play:enabled");
  await page.waitForFunction(() => window.modes.length >= 2);
  await page.waitForSelector("#instrument canvas");
  const bounds = selector => page.locator(selector).boundingBox();
  const canvas = await bounds("#instrument canvas");
  assert.ok(Math.abs(canvas.y + canvas.height - 889) < 1);
  assert.equal(canvas.width, 1280);
  await page.click("#stageToggle");
  await page.waitForFunction(() => document.querySelector("footer").hidden);
  assert.equal(await page.locator("main").evaluate(el => el.getBoundingClientRect().bottom), 889);
  assert.equal(await page.locator("#viewport").evaluate(el => el.getBoundingClientRect().bottom), 862);
  await page.click("#stageToggle");
  const header = await bounds("header");
  assert.equal(header.y, 68);
  const settings = await bounds('[data-page="settings"]');
  assert.ok(settings.x + settings.width <= 1260);
  await page.click('[data-page="settings"]');
  const panel = await bounds("#panel");
  assert.ok(panel.y >= 68 && panel.y + panel.height <= 889 - 27);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
  assert.deepEqual(await page.evaluate(() => window.modes), [{ immersive: true }, { immersive: true }]);
  await page.evaluate(() => {
    window.signal({ immersive: true });
    window.delayRead = true;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.waitForFunction(() => !!window.finishOldRead);
  await page.evaluate(() => {
    window.signal({ safeArea: { top: 77, left: 0, right: 0, bottom: 27 } });
    window.finishOldRead();
  });
  assert.equal((await bounds("header")).y, 77);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.evaluate(() => window.signal({ orientation: "portrait" }));
  const transport = await bounds("#transport");
  assert.ok(Math.abs(transport.y + transport.height - (1180 - 27)) < 1);
  await page.evaluate(() => {
    const visible = hidden => {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    visible(true);
    window.signal({ immersive: false });
    visible(false);
  });
  await page.waitForFunction(() => window.modes.length === 3);
  await page.evaluate(() => window.signal({ immersive: true }));
  assert.deepEqual(await page.evaluate(() => window.modes.at(-1)), { immersive: true });
  await page.click('[data-page="settings"]');
  await page.click("#panel .hostMode");
  assert.deepEqual(await page.evaluate(() => window.modes.at(-1)), { orientation: "landscape", immersive: true });
  await page.evaluate(() => window.signal({ orientation: "landscape" }));
  await page.click('[data-page="settings"]');
  await page.click("#panel .hostMode");
  assert.deepEqual(await page.evaluate(() => window.modes.at(-1)), { orientation: "auto", immersive: true });
  await page.evaluate(() => window.closeToy());
});

test("Lead Guitar draws half-note ovals through X and keeps the GP single-slash stem", async (t) => {
  const { page, url } = await preview(t, { locale: "zh-CN", viewport: { width: 1500, height: 950 } });
  await page.route("**/src/main.ts*", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) +
      `
        window.seekBar = i => jump(measure(i-1).start);
        window.setSlashDirection = direction => {
          const slash = tr.staff.bars[112].voices[0].beats.at(-1);
          if (!slash.slashed) throw Error("Expected a single slash at the end of bar 113");
          slash.preferredBeamDirection = direction;
          render();
        };
      ` });
  });
  await page.goto(url);
  async function show(name, bar) {
    await page.waitForSelector("#play:enabled");
    await page.click('[data-page="library"]');
    await page.locator('[data-action*="' + name + '"]').first().click();
    await page.waitForFunction(name => document.querySelector("#song").textContent.includes(name), name);
    await page.waitForSelector("#play:enabled");
    await page.selectOption("#track", { label: "Lead Guitar" });
    await page.waitForSelector("#play:enabled");
    await page.evaluate(i => window.seekBar(i - 1), bar);
    await page.waitForFunction(i => [...document.querySelectorAll("#score svg text")].some(el => {
      const x = el.getBoundingClientRect().x;
      return el.textContent === String(i) && x > 0 && x < innerWidth;
    }), bar);
  }
  await show("忘れて", 34);
  const chords = await page.evaluate(() => {
    const texts = [...document.querySelectorAll("#score svg text")];
    const rect = el => el.getBoundingClientRect();
    const x = n => rect(texts.find(el => el.textContent === String(n) && rect(el).x > 0)).x;
    const left = x(34), right = x(40);
    return [...document.querySelectorAll("#score svg path")].filter(el => {
      const r = rect(el);
      return r.x > left && r.right < right && r.height > 24 && r.height > r.width &&
        (el.getAttribute("d").match(/C/g) || []).length === 4;
    }).sort((a,b) => rect(a).x - rect(b).x).map(el => {
      const r = rect(el);
      return texts.filter(text => {
        const b = rect(text), cx = b.x + b.width/2, cy = b.y + b.height/2;
        return cx > r.x && cx < r.right && cy > r.y && cy < r.bottom;
      }).sort((a,b) => rect(a).y - rect(b).y).map(text => text.textContent);
    });
  });
  assert.deepEqual(chords, [["18","X","16"], ["16","X","14"], ["9","X","7"], ["2","0"]]);

  // All four half-note ovals here enclose the bottom string. Check the
  // actual SVG gap, including the six-string chord and the two-digit fret.
  await page.evaluate(() => window.seekBar(126));
  await page.waitForFunction(() => {
    const texts = [...document.querySelectorAll("#score svg text")];
    const x = n => texts.find(el => el.textContent === n)?.getBoundingClientRect().x;
    return x("127") > 0 && x("131") < innerWidth;
  });
  const detached = await page.evaluate(() => {
    const texts = [...document.querySelectorAll("#score svg text")];
    const x = n => texts.find(el => el.textContent === n).getBoundingClientRect().x;
    const left = x("127"), right = x("131");
    const stems = [...document.querySelectorAll("#score svg rect")].map(el => el.getBoundingClientRect())
      .filter(r => r.x > left && r.right < right && r.width < 3 && r.height > 2);
    return [...document.querySelectorAll("#score svg path")]
      .filter(el => (el.getAttribute("d").match(/C/g) || []).length === 4)
      .map(el => el.getBoundingClientRect())
      .filter(r => r.x > left && r.right < right && r.height > 24 && r.height > r.width)
      .map(oval => {
        const stem = stems.find(r => r.top > oval.y + oval.height/2 &&
          Math.abs(r.x + r.width/2 - oval.x - oval.width/2) < 1.5);
        return stem && { gap: stem.top - oval.bottom, length: stem.height, end: stem.bottom };
      });
  });
  assert.equal(detached.length, 4);
  for (const stem of detached) {
    assert.ok(stem && stem.gap >= 2.5 && stem.length > 5);
    assert.ok(Math.abs(stem.end - detached[0].end) < .25);
  }

  // Bar 78 has three separate sixteenth-note groups on both staves.
  await page.evaluate(() => window.seekBar(77));
  await page.waitForFunction(() => {
    const texts = [...document.querySelectorAll("#score svg text")];
    const x = n => texts.find(el => el.textContent === n)?.getBoundingClientRect().x;
    const left = x("78"), right = x("79");
    if (!(left > 0 && right < innerWidth)) return false;
    const beams = [...document.querySelectorAll("#score svg path")]
      .map(el => el.getBoundingClientRect())
      .filter(r => r.x > left && r.right < right && r.width > (right - left) * .1 && r.height > 15);
    return beams.length === 6 && beams.every(r => r.width < (right - left) * .25);
  }, null, { timeout: 4000 });

  await show("クリスマス", 113);
  const direction = expected => {
    const labels = [...document.querySelectorAll("#score svg text")];
    const pos = n => labels.find(el => el.textContent === String(n) && el.getBoundingClientRect().x > 0)
      ?.getBoundingClientRect().x;
    const left = pos(113), right = pos(114);
    if (!left || !right) return;
    const lines = [...document.querySelectorAll("#score svg rect")].map(el => el.getBoundingClientRect())
      .filter(r => r.x > left && r.x < right && r.width < 3 && r.height > 15);
    const barline = lines.sort((a,b) => a.x - b.x || a.y - b.y)[0];
    if (!barline) return;
    const stem = lines.filter(r => r.top < barline.bottom && r.bottom > barline.top)
      .sort((a,b) => b.x - a.x)[0];
    const value = stem.top > barline.top && stem.bottom > barline.bottom ? "down" : "up";
    return expected ? value === expected : value;
  };
  assert.equal(await page.evaluate(direction), "down");
  // Use the in-memory score only. Both explicit GP directions must win.
  for (const [preference, expected] of [[0, "up"], [1, "down"]]) {
    await page.evaluate(value => window.setSlashDirection(value), preference);
    await page.waitForFunction(direction, expected, { timeout: 5000 });
  }
});

test("GP8 stem directions follow notes after rests and reflow when a voice is isolated", async (t) => {
  const { page, url } = await preview(t, {locale:"zh-CN"});
  await page.route("**/engine/alphaTab.js*", async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      "helper.beamDirection = this._calculateBeamDirection(helper);",
      `$&
       const first = helper.beats[0];
       if (first && !first.isRest) {
         const bar = first.voice.bar;
         const key = [bar.staff.track.index, bar.index, first.voice.index, first.index].join("/");
         (globalThis.stems ??= {})[key] = helper.beamDirection;
       }`);
    await route.fulfill({response,body});
  });
  await page.goto(url);
  await page.waitForSelector("#play:enabled");
  await page.selectOption("#track", "0");
  const check = (key, expected) => page.waitForFunction(
    ([k, d]) => window.stems?.[k] === d, [key,expected], {timeout:5000});
  // The first note in this group is below the middle line. Its leading
  // rest carries the opposite direction in the file.
  await check("0/12/0/1", 0);
  await check("0/5/1/1", 1);
  await page.evaluate(() => window.stems = {});
  await page.selectOption("#voice", "1");
  await check("0/5/0/1", 0);
  await page.selectOption("#voice", "-1");
  await check("0/5/1/1", 1);
  await page.click('[data-page="library"]');
  await page.locator('[data-action*="忘れて"]').first().click();
  await page.waitForFunction(() => document.querySelector("#song").textContent.includes("忘れて"));
  await page.waitForSelector("#play:enabled");
  await page.evaluate(() => window.stems = {});
  await page.selectOption("#track", "0");
  // Both voices start with a rest, even the rest in voice 2 has a user
  // override. The notes in that voice explicitly request downward stems.
  await check("0/74/0/1", 0);
  await check("0/74/1/1", 1);
});

test("Restore a changed score without keeping a missing voice or invalid loop", async (t) => {
  const {page:p, url} = await preview(t, {locale:"zh-CN"});
  await p.addInitScript(() => {
    localStorage.setItem("sessionsong:迷星叫.gp", JSON.stringify({
      track:1, trackChosen:true, voice:3, tick:67890, loop:true,
      a:1234567890, b:1234567899,
    }));
  });
  await p.goto(url);
  await p.waitForSelector("#play:enabled");
  await p.waitForFunction(() => +document.querySelector("#seek").value > 0);
  assert.equal(await p.inputValue("#track"), "1");
  assert.equal(await p.inputValue("#voice"), "-1");
  assert.equal(await p.getAttribute("#practice","data-round"), "");
  await p.click("#practice");
  assert.equal(await p.inputValue('[data-field="start"]'), "1");
  assert.equal(await p.inputValue('[data-field="end"]'), "160");
  assert.equal(await p.isVisible("#exitLoop"), false);
  const speed = p.locator('[data-field="speed"]');
  for (const [value, expected] of [["83",[]],["90",["90%"]]]) {
    await speed.fill(value);
    await speed.press("Tab");
    assert.deepEqual(await p.locator(".speedPresets .selected").allTextContents(),expected);
  }
  await p.click('[data-action="speed:75"]');
  assert.equal(await speed.inputValue(),"75");
  assert.deepEqual(await p.locator(".speedPresets .selected").allTextContents(),["75%"]);
  await p.keyboard.press("Escape");
  const before = +(await p.inputValue("#seek"));
  await p.click("#play");
  await p.waitForFunction(n=>+document.querySelector("#seek").value>n,before);
  await p.click("#play");
  assert.ok(+(await p.inputValue("#seek")) < before+120);
});

test("A pending song cannot play the previous MIDI or overwrite a more recent choice", async (t) => {
  const {page:p, url}=await preview(t,{locale:"zh-CN"});
  await p.goto(url);
  await p.waitForSelector("#play:enabled");
  const select=async title=>{
    await p.click("[data-page=library]");
    await p.click('[data-action^="song:"][data-action*="'+title+'"]');
  };
  let release, held = false;
  const pending = new Promise(resolve => { release = resolve; });
  await p.route("**/songs/*.gp",async route=>{
    if (!held) {
      held = true;
      await pending;
    }
    await route.continue();
  });
  const slowRequest = p.waitForRequest("**/songs/*.gp");
  await select("忘れて");
  const req = await slowRequest;
  try {
    assert.equal(await p.isDisabled("#play"), true);
    assert.match(await p.getAttribute("#play","title"),/正在读取/);
    // Closing the dialog restores focus to the library button, where Space reopens it.
    await p.evaluate(() => document.activeElement.blur());
    await p.keyboard.press("Space");
    assert.equal(await p.inputValue("#seek"),"0");
    await select("アンノウン");
    await p.waitForFunction(()=>document.querySelector("#song").textContent.includes("アンノウン"));
  } finally {
    release();
  }
  await (await req.response()).finished();
  await p.waitForSelector("#play:enabled");
  await p.click("#play");
  await p.waitForFunction(()=>+document.querySelector("#seek").value>0);
  assert.match(await p.textContent("#song"),/アンノウン/);
  await p.click("#play");
});

test("Score navigation remains available in an embedded browser without Web Audio", async (t) => {
  const {page:p,url} = await preview(t,{locale:"zh-CN"});
  await p.addInitScript(()=>{
    delete window.AudioContext;
    delete window.webkitAudioContext;
  });
  await p.goto(url);
  await p.waitForSelector("#score svg");
  await p.waitForFunction(()=>document.querySelector("#time").textContent.includes("03:21"));
  for (const id of ["play","practice","audioBtn","liveEnter"]) {
    assert.ok(await p.isDisabled("#"+id));
    assert.match(await p.getAttribute("#"+id,"title"),/仍可读谱/);
  }
  await p.click("#next");
  assert.match(await p.innerText("#bar"), /^2\s*\//);
  assert.ok(+(await p.inputValue("#seek")) > 0);
  await p.click("#bar");
  assert.ok(await p.isDisabled('[data-action^="repeat:"] >> nth=0'));
  await p.locator('[data-action^="section:"]').nth(1).click();
  assert.doesNotMatch(await p.innerText("#bar"), /^2\s*\//);
  await p.selectOption("#track","1");
  await p.waitForSelector("#score svg");
  await p.click("#prev");
  assert.equal(await p.inputValue("#track"),"1");
});

test("Keep the cursor update local, fit short landscape and keep long unlock labels visible",async(t)=>{
  const {page:p,url}=await preview(t,{
    locale:"de-DE", viewport:{width:360,height:740},isMobile:true,hasTouch:true,
  });
  await p.goto(url);
  await p.waitForSelector("#play:enabled");
  await p.evaluate(()=>document.querySelector("#dismissRotate").click());
  await p.waitForFunction(()=>document.querySelector("#viewport.in-rest .at-cursor-beat")?.style.getPropertyValue("--rest-line"));
  assert.equal(await p.locator("#viewport").evaluate(e=>e.style.getPropertyValue("--rest-line")), "");
  await p.click("#liveEnter");
  await p.click("#liveLock");
  const unlock=p.locator("#liveMore");
  await unlock.waitFor();
  assert.ok(await unlock.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await unlock.click();
  await p.click("#liveExit");
  await p.selectOption("#track","1");
  await p.setViewportSize({width:568,height:320});
  await p.waitForFunction(()=>{
    const vp=document.querySelector("#viewport"), score=document.querySelector("#score");
    return vp.clientHeight>=64 && score.offsetHeight>50 &&
      score.offsetHeight<=vp.clientHeight+4 && !!score.querySelector("svg");
  });
  assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
});

test("A wide measure follows the moving cursor between attacks with instruments hidden", async (t) => {
  const {page:p,url}=await preview(t,{
    locale:"zh-CN",viewport:{width:320,height:568},isMobile:true,hasTouch:true,
  });
  await p.route("**/src/main.ts*",async route=>{
    const response=await route.fetch();
    await route.fulfill({ response,body:await response.text()+
      "\nwindow.qaWide=(index)=>jump(timeline[index].start);"});
  });
  await p.goto(url);
  await p.waitForSelector("#play:enabled");
  await p.click("#dismissRotate");
  await p.click("[data-page=library]");
  await p.click('[data-action^="song:"][data-action*="忘れて"]');
  await p.waitForFunction(()=>document.querySelector("#song").textContent.includes("忘れて"));
  await p.waitForSelector("#play:enabled");
  await p.selectOption("#track",{label:"Lead Guitar"});
  await p.click("#stageToggle");
  await p.selectOption("#quickZoom","1.5");
  await p.waitForFunction(()=>document.querySelector(".at-cursor-bar")?.getBoundingClientRect().width>320);
  await p.evaluate(()=>window.qaWide(162));
  await p.waitForFunction(()=>document.querySelector("#bar").textContent.startsWith("163 ")&&
    document.querySelector(".at-cursor-bar").getBoundingClientRect().width>480);
  await p.click("#play");
  await p.waitForFunction(()=>!document.querySelector("#bar").textContent.startsWith("163 ")||
    document.querySelector(".at-cursor-beat").getBoundingClientRect().left>60);
  const result = await p.evaluate(async()=>{
    const vp=document.querySelector("#viewport"),initial=vp.scrollLeft;
    let lostAt=0, longest=0, moved=false;
    for(let i=0;i<260 && document.querySelector("#bar").textContent.startsWith("163 ");i++) {
      const x=document.querySelector(".at-cursor-beat").getBoundingClientRect().left;
      if (x>innerWidth) {
        lostAt ||= performance.now();
        longest=Math.max(longest,performance.now()-lostAt);
      } else lostAt=0;
      moved ||= vp.scrollLeft>initial+100;
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
    return {moved,longest};
  });
  await p.click("#play");
  assert.ok(result.moved);
  assert.ok(result.longest < 180, "cursor lost for "+result.longest+" ms");
});

test("Switch languages in place, mirror the mixer, keep score clicks and prevent native selection", async (t) => {
  const { page: p, url } = await preview(t, {
    locale: "zh-CN",
    viewport: { width: 1280, height: 820 },
  });
  await p.goto(url);
  await p.waitForSelector("#play:enabled");
  const dialog = (name) => p.click('[data-page="' + name + '"]');
  const close = () => p.click("#panelClose");
  const name = await p.textContent("#song");
  await dialog("settings");
  const picker = p.locator("#language");
  assert.equal(await picker.inputValue(), "auto");
  assert.equal(
    await picker.locator("option:first-child").textContent(),
    "跟随浏览器",
  );
  assert.equal(await picker.locator("option").count(), 15);
  for (const code of Object.keys(languages)) {
    await picker.selectOption(code);
    await p.waitForFunction(code=>document.documentElement.lang===code,code);
    const rtl = ["ar", "ur"].includes(code);
    assert.equal(await p.getAttribute("html", "lang"), code);
    assert.equal(await p.getAttribute("html", "dir"), rtl ? "rtl" : "ltr");
    assert.equal(await picker.inputValue(), code);
    assert.equal(await p.inputValue("#mode"), "全曲");
    assert.equal(await p.textContent("#song"), name);
    assert.doesNotMatch(
      await picker.locator("option:first-child").textContent(),
      /·/,
    );
    assert.equal(
      await p
        .locator("#viewport")
        .evaluate((e) => getComputedStyle(e).direction),
      "ltr",
    );
    assert.equal(
      await p
        .locator("#panel article")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      true,
      code,
    );
    if (["en", "ar", "ur"].includes(code)) {
      await close();
      await dialog("mixer");
      const side = await p.locator(".mixerActions button").evaluate((el) => {
        const a = el.getBoundingClientRect(),
          b = el.parentElement.getBoundingClientRect();
        return Math.abs(b.right - a.right) < 1
          ? "right"
          : Math.abs(a.left - b.left) < 1
            ? "left"
            : "";
      });
      assert.equal(side, rtl ? "left" : "right");
      await close();
      await dialog("settings");
    }
  }
  await p.reload();
  await p.waitForSelector("#play:enabled");
  assert.equal(await p.getAttribute("html", "lang"), "ur");
  const browserLanguage = (code) =>
    p.evaluate((lang) => {
      Object.defineProperty(navigator, "languages", {
        value: [lang],
        configurable: true,
      });
      window.dispatchEvent(new Event("languagechange"));
    }, code);
  await browserLanguage("de-DE");
  assert.equal(await p.getAttribute("html", "lang"), "ur");
  await dialog("settings");
  await picker.selectOption("auto");
  await p.waitForFunction(()=>document.documentElement.lang==="de");
  assert.equal(await p.getAttribute("html", "lang"), "de");
  await browserLanguage("ar-SA");
  await p.waitForFunction(()=>document.documentElement.lang==="ar");
  assert.equal(await p.getAttribute("html", "dir"), "rtl");
  await close();
  await dialog("mixer");
  await browserLanguage("zh-CN");
  assert.equal(await p.getAttribute("html", "lang"), "ar");
  await close();
  await p.waitForFunction(() => document.documentElement.lang === "zh-CN");
  const text = p.locator("#score svg text").first();
  const rect = await text.boundingBox();
  await p.mouse.move(rect.x + 2, rect.y + rect.height / 2);
  await p.mouse.down();
  await p.mouse.move(rect.x + 375, rect.y + 30, { steps: 12 });
  await p.mouse.up();
  assert.equal(await p.evaluate(() => getSelection().toString()), "");
  const copy = (el) =>
    el.dispatchEvent(new Event("copy", { bubbles: true, cancelable: true }));
  assert.equal(await text.evaluate(copy), false);
  assert.equal(await p.locator("#song").evaluate(copy), true);
  await p.click("#play");
  await p.waitForFunction(() => +document.querySelector("#seek").value > 0);
  await dialog("settings");
  const before = +(await p.inputValue("#seek"));
  await picker.selectOption("ar");
  await p.waitForFunction(
    (n) => +document.querySelector("#seek").value > n,
    before,
  );
  assert.equal(await p.textContent("#song"), name);
});

test("Lyrics over a horizontal SVG boundary are painted once in numbered and standard notation", async t => {
  const { page, url } = await preview(t, {locale:"zh-CN", viewport:{width:1440,height:850}});
  await page.addInitScript(() => {
    const last = "song:忘れてやらない.gp";
    localStorage.setItem("livegp", JSON.stringify({last, rememberTrack:true, view:5, hideStage:true}));
    localStorage.setItem("session"+last, JSON.stringify({track:0, trackChosen:true}));
  });
  await page.route("**/src/main.ts*", async route => {
    const response = await route.fetch();
    await route.fulfill({response, body:await response.text()+`
      window.seekLyric = n => jump(measure(n-1).start);
      window.lyricCounts = n => {
        const box = api.boundsLookup?.findMasterBarByIndex(n-1)?.realBounds;
        if (!box) return null;
        const root = document.getElementById("score");
        const left = root.getBoundingClientRect().left + box.x;
        const expected = tr.staff.bars[n-1].voices[0].beats.flatMap(b => b.lyrics?.filter(Boolean) ?? []);
        const visible = [...root.querySelectorAll("svg text")].filter(el => {
          if (!expected.includes(el.textContent)) return false;
          const r = el.getBoundingClientRect(), center = r.x+r.width/2;
          return r.width && center >= left && center < left+box.w;
        });
        return {expected:expected.length, painted:visible.length,
          tiles:new Set(visible.map(el=>el.ownerSVGElement)).size};
      };
    `});
  });
  await page.goto(url);
  await page.waitForSelector("#play:enabled");
  for (const view of ["5","2"]) {
    await page.selectOption("#view",view);
    for (const [n,count] of [[78,4],[94,2],[98,2]]) {
      await page.evaluate(n=>seekLyric(n),n);
      // Both neighbouring tiles must be loaded, even if the first one already
      // contains a full extra copy of the following measure's lyrics.
      await page.waitForFunction(n=>[n-1,n,n+1].every(i=>lyricCounts(i)?.painted),n);
      assert.deepEqual(await page.evaluate(n=>lyricCounts(n),n),
        {expected:count, painted:count, tiles:1}, "view "+view+", bar "+n);
    }
  }
});

test("Isolated voice uses full rests, skips silent similes and keeps the original playback bars", async t => {
  const { page, url } = await preview(t, {locale:"zh-CN", viewport:{width:1600,height:850}});
  await page.addInitScript(() => {
    const last = "song:忘れてやらない.gp";
    localStorage.setItem("livegp", JSON.stringify({last, rememberTrack:true, view:1, hideStage:true}));
    localStorage.setItem("session"+last, JSON.stringify({track:2, trackChosen:true}));
  });
  await page.route("**/src/main.ts*", async route => {
    const response = await route.fetch();
    await route.fulfill({response, body:await response.text()+`
      window.voiceState = () => {
        const bars = (tr.t.liveGPNumberedStaves ?? tr.t.staves)[0].bars;
        const beat = bars[0].voices[0].beats[0];
        const groups = api.tickCache?.multiBarRestInfo;
        const box = api.boundsLookup?.findMasterBarByIndex(17)?.realBounds;
        const origin = document.getElementById("score").getBoundingClientRect();
        return {
          full:beat.isFullBarRest, duration:beat.playbackDuration, total, bar:bar+1,
          visible:!!api.boundsLookup?.findMasterBarByIndex(24),
          lengths:[1,9,17,57].map(i => groups?.get(i)?.length + 1 || 0),
          marks:bars.slice(57,59).map(b=>b.simileMark),
          sounds:bars.slice(130,133).map(b=>!b.isRestOnly),
          target:box && [origin.x+box.x+box.w/2, origin.y+box.y+box.h/2]
        };
      };
      window.seekSimile = () => jump(measure(57).start + 1920);
      window.repeatInk = () => {
        const root = document.getElementById("score");
        const box = api.boundsLookup?.findMasterBarByIndex(57)?.realBounds;
        if (!box) return;
        const left = root.getBoundingClientRect().x + box.x;
        const right = left + box.w;
        const cursor = document.querySelector(".at-cursor-beat").getBoundingClientRect();
        const glyphs = [...root.querySelectorAll("svg text")].filter(t=>{
          const r = t.getBoundingClientRect(), mid = r.x + r.width/2;
          return mid > left + 5 && mid < right - 5;
        }).map(t=>t.textContent);
        return { glyphs, position:(cursor.x+cursor.width/2-left)/box.w };
      };
    `});
  });
  await page.goto(url);
  await page.waitForSelector("#play:enabled");
  const initial = await page.evaluate(() => voiceState());
  assert.deepEqual(initial.marks, [1,1]);
  await page.selectOption("#voice","1");
  for (const view of ["1","3","2","5"]) {
    await page.selectOption("#view",view);
    await page.waitForFunction(() => !voiceState().visible && voiceState().target);
    const current = await page.evaluate(() => voiceState());
    assert.equal(current.full,true);
    assert.equal(current.duration,3840);
    assert.deepEqual(current.lengths,[7,7,15,9]);
    assert.deepEqual(current.sounds,[true,true,true]);
    assert.deepEqual(current.marks,[0,0]);
    assert.equal(current.total,initial.total);
  }
  await page.mouse.click(...await page.evaluate(() => voiceState().target));
  await page.waitForFunction(() => voiceState().bar === 25);
  await page.selectOption("#view","1");
  await page.click('[data-page="settings"]');
  await page.uncheck('[data-field="g.multiBarRest"]');
  await page.click("#panelClose");
  await page.waitForFunction(() => voiceState().visible && document.querySelector("#score svg") &&
    document.getElementById("score").textContent.includes("\uE4E3"));
  const expanded = await page.evaluate(() => voiceState());
  assert.ok(expanded.full && expanded.bar === 25 && expanded.total === initial.total);
  assert.deepEqual(expanded.marks,[0,0]);
  assert.equal(await page.locator("#score").evaluate(el => el.textContent.includes("\uE4E5")),false);
  for (const voice of ["0","-1"]) {
    await page.selectOption("#voice",voice);
    const restored = await page.evaluate(() => voiceState());
    assert.deepEqual(restored.marks,[1,1]);
    assert.equal(restored.full,false);
    assert.equal(restored.duration,initial.duration);
    assert.equal(restored.total,initial.total);
    await page.evaluate(() => seekSimile());
    for (const view of ["1","2","3","5"]) {
      await page.selectOption("#view",view);
      const count = view === "1" || (view === "5" && voice === "-1") ? 2 : 1;
      await page.waitForFunction(n => {
        const ink = repeatInk();
        return ink && ink.glyphs.filter(g => g === "\uE500").length === n &&
          Math.abs(ink.position - .5) < .04;
      },count,{timeout:4000});
      const {glyphs} = await page.evaluate(() => repeatInk());
      assert.ok(!glyphs.some(g => g === "0" || g === "\uE4E3" || g === "\uE4E5"));
    }
    await page.selectOption("#view","1");
  }
});

test("Multi-bar rests split around cues, remain seekable and respect the saved toggle", async (t) => {
  const { page: p, url } = await preview(t, {
    locale: "zh-CN",
    viewport: { width: 1220, height: 840 },
  });
  await p.route("**/src/main.ts*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        (await response.text()) +
        `
      window.loadRests = async () => {
        const demo = A.importer.ScoreLoader.loadAlphaTex(Array(25).fill('r.1').join(' | '));
        const staff = demo.tracks[0].staves[0];
        const beat = n => staff.bars[n-1].voices[0].beats[0];
        beat(3).text = 'Cue';
        // A tempo-only change is heard even when the marking is hidden.
        for (const [n,bpm] of [[6,105],[7,120]]) {
          demo.masterBars[n-1].tempoAutomations.push(
            A.model.Automation.buildTempoAutomation(false,0,bpm,2));
        }
        const chord = new A.model.Chord();
        chord.name='Am';
        staff.addChord('chord',chord);
        beat(7).chordId='chord';
        beat(10).automations.push(Object.assign(new A.model.Automation(),{
          type:A.model.AutomationType.Instrument,value:26}));
        metadata.set(demo,[{sounds:[{bar:12,pos:1.5,visible:false,program:26,name:'Guitar'}]}]);
        demo.masterBars[15].section=Object.assign(new A.model.Section(),{marker:'B',text:'Bridge'});
        beat(19).lyrics=['cue'];
        staff.bars[21].simileMark=1;
        demo.stylesheet.perTrackMultiBarRest = null;
        await openSong({id:'song:rests.gp',name:'rests.gp'},demo);
      };
      window.restState = () => ({
        groups:Array.from(api.tickCache?.multiBarRestInfo??[],([i,row])=>[i+1,row.at(-1)+1]),
        visible:score.masterBars.filter(b=>api.boundsLookup?.findMasterBarByIndex(b.index)).map(b=>b.index+1),
        bars:timeline.length,total,bar:bar+1,playing
      });
      window.restTarget = (i,f) => {
        const r=api.boundsLookup.findMasterBarByIndex(i-1).realBounds;
        const rect=document.getElementById('score').getBoundingClientRect();
        return [rect.left+r.x+r.w*f,rect.top+r.y+r.h/2];
      };
    `,
    });
  });
  await p.goto(url);
  await p.waitForSelector("#play:enabled");
  await p.evaluate(() => loadRests());
  await p.waitForFunction(
    () => restState().bars === 25 && restState().visible.includes(23),
  );
  await p.waitForSelector("#play:enabled");
  const state = await p.evaluate(() => restState());
  assert.deepEqual(state.groups, [
    [1, 2],
    [4, 6],
    [8, 9],
    [11, 12],
    [14, 15],
    [17, 18],
    [20, 21],
    [23, 25],
  ]);
  assert.deepEqual(
    state.visible,
    [1, 3, 4, 7, 8, 10, 11, 13, 14, 16, 17, 19, 20, 22, 23],
  );
  await p.mouse.click(...(await p.evaluate(() => restTarget(4, 0.83))));
  await p.waitForFunction(() => restState().bar === 6);
  assert.equal(await p.textContent("#bpm"), "105 BPM");
  assert.equal((await p.evaluate(() => restState())).playing, false);
  const check = p.locator('[data-field="g.multiBarRest"]');
  await p.click('[data-page="settings"]');
  assert.equal(await check.isChecked(), true);
  await check.uncheck();
  await p.click("#panelClose");
  await p.waitForFunction(() => restState().visible.length === 25);
  const expanded = await p.evaluate(() => restState());
  assert.equal(expanded.bar, 6);
  assert.equal(await p.textContent("#bpm"), "105 BPM");
  assert.equal(expanded.total, state.total);
  assert.deepEqual(expanded.groups, []);
  await p.reload();
  await p.waitForSelector("#play:enabled");
  await p.click('[data-page="settings"]');
  assert.equal(await check.isChecked(), false);
  await check.check();
  await p.click("#panelClose");
  await p.evaluate(() => loadRests());
  await p.waitForFunction(() => restState().bars === 25);
  for (const view of ["2", "3", "5", "1"]) {
    await p.selectOption("#view", view);
    await p.waitForFunction(() => restState().visible.includes(23));
    assert.deepEqual(
      (await p.evaluate(() => restState())).groups,
      state.groups,
    );
  }
  await p.click("#layout");
  await p.waitForFunction(
    () =>
      document.querySelector("#viewport.page-layout") &&
      restState().visible.includes(23),
  );
  assert.deepEqual(
    (await p.evaluate(() => restState())).visible,
    state.visible,
  );
});

test("Mixed-width TAB digits share the same center at different zoom levels", async (t) => {
  const { page: p, url } = await preview(t, { locale: "zh-CN" });
  await p.route("**/src/main.ts*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()) + `
        window.tabProbe = () => openSong({id:'song:tab.gp',name:'Tab.gp'},
          A.importer.ScoreLoader.loadAlphaTex("(0.1 0.2 2.3 2.4 0.5).4 r.4 r.2"));
      `,
    });
  });
  await p.goto(url);
  await p.waitForSelector("#play:enabled");
  await p.evaluate(() => window.tabProbe());
  await p.waitForSelector("#play:enabled");
  for (const zoom of ["1.5", "1", "0.8"]) {
    await p.selectOption("#quickZoom", zoom);
    const digits = p.locator('#score svg text[style*="LiveGP DIN"]').filter({hasText: /^[02]$/});
    await digits.first().waitFor();
    await p.waitForFunction((size) => Array.from(document.querySelectorAll("#score svg text"))
      .some(el => el.textContent === "2" && parseFloat(getComputedStyle(el).fontSize) === size), 15 * Number(zoom));
    const centers = await digits.evaluateAll(els => els.map(el =>
      el.getStartPositionOfChar(0).x + el.getComputedTextLength() / 2));
    assert.equal(centers.length, 5);
    assert.ok(Math.max(...centers) - Math.min(...centers) < 0.05);
  }
});

test("Render isolated 8va above and 8vb below the staff, including authored low marks", async (t) => {
  const { page: p, url } = await preview(t, { locale: "zh-CN" });
  await p.route("**/src/main.ts*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        (await response.text()) +
        `
      window.octaveProbe = async (authored) => {
        const example = A.importer.ScoreLoader.loadAlphaTex("22.1.4 r.4 0.6.4 r.4");
        if (authored) example.tracks[0].staves[0].bars[0].voices[0].beats[2].ottava = 3;
        await openSong({id:'song:octaves.gp',name:'Octaves.gp'},example);
      };
      window.octaveRestProbe = async () => {
        const blocks = ["22.1","0.6"].map(n =>
          n + ".4 r.2 r.4 | r.2 r.4 " + n + ".4 | r.1 | " + n + ".4 r.4 " + n + ".4 r.4"
        );
        const example = A.importer.ScoreLoader.loadAlphaTex(blocks.join(" | "));
        await openSong({id:'song:octave-rests.gp',name:'Octave rests.gp'},example);
      };
    `,
    });
  });
  await p.goto(url);
  await p.waitForSelector("#play:enabled");
  await p.evaluate(() => window.octaveProbe(false));
  await p.waitForSelector("#play:enabled");
  // Check the actual SMuFL marks, not just the pitch calculation.
  const symbol = (code) =>
    p
      .locator("#score svg text")
      .filter({ hasText: String.fromCodePoint(code) });
  const high = symbol(0xe511),
    low = symbol(0xe51c),
    heads = symbol(0xe0a4);
  await heads.first().waitFor();
  assert.equal(await high.count(), 0);
  assert.equal(await low.count(), 0);
  await p.click('[data-page="settings"]');
  assert.equal(await p.inputValue('[data-field="g.octaveCount"]'), "2");
  assert.equal(await p.inputValue('[data-field="g.octaveLines"]'), "3");
  await p.selectOption('[data-field="g.octaveCount"]', "1");
  await p.click("#panelClose");
  await high.waitFor();
  await low.waitFor();
  assert.equal(await heads.count(), 2);
  assert.ok(
    (await high.boundingBox()).y < (await heads.first().boundingBox()).y,
  );
  assert.ok((await low.boundingBox()).y > (await heads.last().boundingBox()).y);
  await p.selectOption("#view", "2");
  await low.waitFor();
  await p.click('[data-page="settings"]');
  await p.selectOption('[data-field="g.octaveCount"]', "2");
  await p.click("#panelClose");
  await high.waitFor({ state: "detached" });
  await low.waitFor({ state: "detached" });
  await p.evaluate(() => window.octaveProbe(true));
  await low.waitFor();
  assert.equal(await high.count(), 0);
  await p.selectOption("#view", "3");
  await low.waitFor({ state: "detached" });

  await p.selectOption("#view", "2");
  await p.click('[data-page="settings"]');
  await p.selectOption('[data-field="g.octaveCount"]', "1");
  await p.click("#panelClose");
  await p.evaluate(() => window.octaveRestProbe());
  await p.waitForSelector("#play:enabled");
  await heads.nth(7).waitFor();
  // Six quarter rests over a barline join the first pair. A complete
  // silent measure starts a separate mark above / below the second pair.
  assert.equal(await high.count(), 2);
  assert.equal(await low.count(), 2);
});

test("Lead Guitar ends 8va before open-string pull-offs and covers the repeated chord slashes", async (t) => {
  const { page: p, url } = await preview(t, {
    locale: "zh-CN",
    viewport: { width: 1550, height: 900 },
  });
  await p.route("**/src/main.ts*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        (await response.text()) +
        `
      window.octaveSample = () => {
        const bars = tr.staff.bars.filter(b=>b.masterBar.barNumber>=61 && b.masterBar.barNumber<=64);
        const beats = bars.flatMap(b=>b.voices[0].beats);
        return {
          marks: bars.map(b=>b.voices[0].beats.map(bt=>bt.liveGPOttava ?? 0).join("")),
          pullOffs: beats.flatMap(b=>b.notes.filter(n=>n.hammerPullOrigin && n.fret===0).map(n=>n.liveGPSteps)),
          slashes: beats.filter(b=>b.slashed).length,
          original: beats.map(b=>[b.ottava, b.notes.map(n=>[n.realValue,n.string,n.fret])]),
        };
      };
    `,
    });
  });
  await p.goto(url);
  await p.waitForSelector("#play:enabled");
  await p.click('[data-page="library"]');
  await p.locator('[data-action*="アンノウン"]').first().click();
  await p.waitForFunction(() =>
    document.querySelector("#song").textContent.includes("アンノウン"),
  );
  await p.waitForSelector("#play:enabled");
  await p.selectOption("#track", { label: "Lead Guitar" });
  await p.selectOption("#quickZoom", "1.1");
  await p.waitForSelector("#play:enabled");
  const sample = () => p.evaluate(() => window.octaveSample());
  await p.click('[data-page="settings"]');
  const opt = p.locator('[data-field="g.octaveCount"]');
  await opt.selectOption("1");
  await p.selectOption('[data-field="g.octaveLines"]', "2");
  const current = await sample();
  assert.equal(current.slashes, 3);
  assert.equal(current.pullOffs.length, 9);
  assert.deepEqual(current.marks, [
    "11010110",
    "10110101",
    "10101101",
    "11110",
  ]);
  assert.equal(await opt.locator("option:checked").textContent(), "含单音");
  await opt.selectOption("2");
  assert.deepEqual(await sample(), {
    ...current,
    marks: ["11000110", "00110001", "10001101", "11110"],
  });
  await opt.selectOption("0");
  const unmarked = await sample();
  assert.deepEqual(unmarked.marks, [
    "00000000",
    "00000000",
    "00000000",
    "00000",
  ]);
  assert.deepEqual(unmarked.original, current.original);
  assert.deepEqual(current.pullOffs, unmarked.pullOffs);
  await opt.selectOption("1");
  await p.check('[data-field="g.expandSlashes"]');
  assert.deepEqual(await sample(), { ...current, slashes: 0 });
  await p.uncheck('[data-field="g.expandSlashes"]');
  assert.deepEqual(await sample(), current);
  await p.click("#panelClose");
  await p.selectOption("#view", "3");
  assert.deepEqual((await sample()).marks, unmarked.marks);
  await p.selectOption("#view", "1");
  assert.deepEqual(await sample(), current);
  await p.reload();
  await p.waitForSelector("#play:enabled");
  await p.click('[data-page="settings"]');
  assert.equal(await opt.inputValue(), "1");
  assert.equal(await p.inputValue('[data-field="g.octaveLines"]'), "2");
});

const fixture = "用户资料/TestGP/ぽっぴん’しゃっふる.gp";
test(
  "Short sections keep their GP marker and the last note leads into a rest at the barline",
  { skip: !existsSync(fixture) },
  async (t) => {
    const { page: p, url } = await preview(t, {
      locale: "zh-CN",
      viewport: { width: 1740, height: 840 },
    });
    await p.route("**/src/main.ts*", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body:
          (await response.text()) +
          `
      window.go152 = () => jump(timeline.find(t=>t.masterBar.index===151).start);
      window.cursorSample = () => {
        const el = document.querySelector('.at-cursor-beat').getBoundingClientRect();
        const boundary = api.boundsLookup.findMasterBarByIndex(152).realBounds.x;
        const x = el.left + el.width/2 - document.querySelector('#score').getBoundingClientRect().left;
        return [bar+1,x-boundary,el.height];
      };`,
      });
    });
    await p.goto(url);
    await p.waitForSelector("#play:enabled");
    await p.setInputFiles("#import", fixture);
    await p.waitForFunction(() =>
      document.querySelector("#song").textContent.includes("ぽっぴん"),
    );
    await p.waitForSelector("#play:enabled");
    const leadIn = p.locator("#segments button:first-child");
    const drum = p.locator('#segments button[title="L Drum&Bass"]');
    await drum.click();
    await p.waitForSelector('#segments .active[title="L Drum&Bass"]');
    assert.equal(await drum.innerText(), "L");
    assert.equal(await leadIn.innerText(), "");
    assert.equal(await leadIn.getAttribute("title"), "第 1 小节");
    await leadIn.click();
    await p.waitForSelector("#segments button:first-child.active");
    await p.selectOption("#track", { label: "Lead Guitar" });
    await p.waitForSelector("#play:enabled");
    await p.evaluate(() => go152());
    await p.waitForFunction(() => cursorSample()[0] === 152);
    await p.click("#play");
    const frames = await p.evaluate(async () => {
      const rows = [],
        start = performance.now();
      while (performance.now() - start < 5000) {
        await new Promise(requestAnimationFrame);
        const frame = cursorSample();
        rows.push(frame);
        if (frame[0] === 153 && frame[1] > 8) break;
      }
      return rows;
    });
    const cut = frames.findIndex(([bar]) => bar === 153);
    assert.ok(cut > 0);
    const before = frames.slice(0, cut).filter(([bar]) => bar === 152);
    assert.ok(
      before.length > 1 && Math.max(...before.map((row) => row[1])) <= 3,
    );
    assert.ok(frames[cut][1] >= frames[cut - 1][1] - 2);
    assert.equal(frames[cut][2], frames[cut - 1][2]);
  },
);


import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import { technique, bendAt } from "../src/techniques.ts";
import { autoOttava } from "../src/ottava.ts";
import { indexNotes, noteFrame } from "../src/performance.ts";

test("Automatic octaves respect authored ranges, rests, ties and thresholds", () => {
  const beat = (steps, ottava = 2) => ({
    ottava,
    notes: steps.map((liveGPSteps) => ({ liveGPSteps, isVisible: true })),
  });
  const beats = [
    beat([-4]),
    beat([-5]),
    beat([-4], 1),
    beat([]),
    beat([12]),
    beat([13]),
    beat([2, -5]),
    beat([-4]),
    beat([-5]),
  ];
  beats[8].notes[0].isTieDestination = true;
  const staff = { bars: [{ masterBar: {}, voices: [{ beats }] }] };
  autoOttava(staff, 2, 2);
  assert.deepEqual(
    beats.map((b) => b.liveGPOttava ?? b.ottava),
    [1, 1, 1, 2, 3, 3, 2, 2, 2],
  );
  for (const [count, lines] of [
    [3, 2],
    [2, 3],
    [0, 2],
  ]) {
    autoOttava(staff, count, lines);
    assert.ok(beats.every((b) => b.liveGPOttava === undefined));
    assert.equal(beats[2].ottava, 1);
  }
});

test("Two consecutive notes on the third ledger line qualify in either direction", () => {
  const beats = [-5, -5, -6, -7, 4, 13, 13, 14, 15, 4, -6, 4, 14].map(
    (liveGPSteps) => ({ ottava: 2, notes: [{ liveGPSteps, isVisible: true }] }),
  );
  autoOttava({ bars: [{ masterBar: {}, voices: [{ beats }] }] }, 2, 3);
  assert.deepEqual(
    beats.map((b) => b.liveGPOttava ?? b.ottava),
    [2, 2, 1, 1, 2, 2, 2, 3, 3, 2, 2, 2, 2],
  );
});

test("Single-note 8va/8vb use the ledger threshold and follow pitched repeat slashes only", () => {
  const beat = (step, props = {}) => ({
    ottava: 2, notes: [{ liveGPSteps: step, isVisible: true }], ...props,
  });
  const voices = [[-4, 1], [12, 3]].map(([step, direction]) => {
    const slash = () => beat(step, { slashed: true });
    const beats = [
      slash(), beat(step), beat(4), beat(step), slash(), slash(), slash(),
      beat(step, { isRest: true }), slash(), beat(step, { ottava: direction }),
      beat(step), beat(step, { slashed: true }), beat(4, { slashed: true }),
    ];
    beats[11].notes[0].isDead = true;
    return { beats, direction };
  });
  const staff = { bars: [{ masterBar: {}, voices }] };
  for (const [count, lines, expected] of [
    [1, 2, [1, 3, 4, 5, 6, 10]], [2, 2, [3, 4, 5, 6]],
    [1, 3, []], [0, 2, []],
  ]) {
    autoOttava(staff, count, lines);
    for (const {beats, direction} of voices) {
      assert.deepEqual(beats.map(b => b.liveGPOttava),
        beats.map((_,i) => expected.includes(i) ? direction : undefined));
      assert.equal(beats[9].ottava, direction);
    }
  }
});

test("Automatic 8va and 8vb bridge rests until a complete silent measure in that voice", () => {
  const note = (step, ottava = 2) => ({
    ottava, notes: [{liveGPSteps:step,isVisible:true}], duration:4,
  });
  const rest = (duration = 4) => ({ottava:2, notes:[], isRest:true, duration, isFullBarRest:duration===1});
  for (const [step,mark] of [[-6,1],[14,3]]) {
    const hit = () => note(step);
    const bars = [
      [hit(),rest(),hit(),rest()],
      [rest(),rest(),hit(),rest()],
      [hit(),rest(),rest(),rest()],
      [rest(),rest(),rest(),hit()], // 6 quarter rests across a barline
      [rest(1)],
      [rest(),hit(),rest(),rest()],
      [rest(),rest(),rest(),rest()],
      [rest(),hit(),rest(),rest()],
    ].map(beats => ({masterBar:{}, voices:[{beats},{beats:[note(4)]}]}));
    const staff = {bars};
    const read = () => bars.map(b=>b.voices[0].beats.map(bt=>bt.liveGPOttava ?? 0));
    autoOttava(staff,1,3);
    assert.deepEqual(read(),[
      [mark,mark,mark,mark], [mark,mark,mark,mark], [mark,mark,mark,mark], [mark,mark,mark,mark],
      [0], [0,mark,0,0], [0,0,0,0], [0,mark,0,0],
    ]);
    autoOttava(staff,2,3);
    assert.ok(read().flat().every(x=>x===0), "rests cannot turn isolated notes into a consecutive run");
    autoOttava(staff,1,3);
    autoOttava(staff,0,3);
    assert.ok(read().flat().every(x=>x===0));
  }
});

test("Written 8va and 8vb join over unmarked rests in their own voice, even without TAB", () => {
  const hit = (ottava=2) => ({ottava, notes:[{liveGPSteps:-9, isVisible:true}]});
  const rest = (ottava=2) => ({ottava, notes:[], isRest:true});
  const bar = (...beats) => ({masterBar:{},voices:[{beats:[hit(),hit()]},{beats}]});
  for (const side of [1,3]) {
    const bars = [
      bar(rest(),hit(side),rest()),
      bar(rest(),hit(side),rest(),hit(side),rest()),
      bar(rest(),rest()),
      bar(rest(),hit(side),rest(),hit(),rest(),hit(side)),
      bar(rest(),hit(4-side),rest(),hit(0),rest(),hit(0),rest(),hit(4),rest(),hit(4)),
    ];
    const beats = bars.flatMap(b=>b.voices[1].beats);
    const written = beats.map(b=>b.ottava);
    autoOttava({bars},4,3,false);
    assert.deepEqual(bars.map(b=>b.voices[1].beats.map(bt=>bt.liveGPOttava ?? 0)),
      [[0,0,side],[side,0,side,0,0],[0,0],[0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0]]);
    assert.deepEqual(beats.map(b=>b.ottava), written);
    autoOttava({bars},1,3,false);
    assert.ok(bars.every(b=>b.voices[0].beats.every(bt=>bt.liveGPOttava===undefined)));
    autoOttava({bars},0,3,false);
    assert.ok(beats.every(bt=>bt.liveGPOttava===undefined));
    assert.deepEqual(beats.map(b=>b.ottava), written);
  }
});

test("Octave bridges stop at ordinary notes, direction changes, written marks and repeats", () => {
  const note = (liveGPSteps = -6) => ({ottava:2, notes:[{liveGPSteps,isVisible:true}]});
  const rest = () => ({ottava:2, notes:[], isRest:true});
  const bar = (...beats) => ({masterBar:{},voices:[{beats}]});
  const authored = {...rest(),ottava:1};
  const bars = [bar(note(),rest(),note(3),rest(),note()),bar(note(),rest(),note(14)),
    bar(note(),rest(),authored,rest(),note(),rest()),bar(rest(),note())];
  bars[3].masterBar.isRepeatStart = true;
  autoOttava({bars},1,3);
  assert.deepEqual(bars.map(b=>b.voices[0].beats.map(bt=>bt.liveGPOttava ?? 0)),
    [[1,0,0,0,1],[1,0,3],[1,0,0,0,1,0],[0,1]]);
  assert.equal(authored.ottava,1);
});

test("A hammer-on or pull-off must qualify for the octave line at its own pitch", () => {
  function range(start, middle, end, repeat = false, duration = 8) {
    const [a, b, c] = [start, middle, end].map(liveGPSteps => ({
      ottava: 2, duration, notes: [{isVisible: true, liveGPSteps}],
    }));
    b.notes[0].hammerPullOrigin = { beat: a };
    const staff = {bars: [
      {masterBar: {}, voices: [{beats: [a, b]}]},
      {masterBar: {isRepeatStart: repeat}, voices: [{beats: [c]}]},
    ]};
    autoOttava(staff, 1, 2);
    return [a,b,c].map(bt=>bt.liveGPOttava ?? 2);
  }
  assert.deepEqual(range(-7,3,-11), [1,2,1]);
  assert.deepEqual(range(13,5,14), [3,2,3]);
  assert.deepEqual(range(-7,-4,-11), [1,1,1]);
  assert.deepEqual(range(13,12,14), [3,3,3]);
  assert.deepEqual(range(-7,3,13), [1,2,3]);
  assert.deepEqual(range(-7,4,-7), [1,2,1]);
  assert.deepEqual(range(-7,3,-7,true), [1,2,1]);
  assert.deepEqual(range(-7,3,-7,false,4), [1,2,1]);
});

test("Display linger never carries across same-string attacks, jumps, PM or staccato", () => {
  const rows = [
    { string: 1 },
    { string: 2, isPalmMute: true },
    { string: 3, isStaccato: true },
  ].map((note) => ({ at: 0, end: 60, note }));
  rows.push({ at: 90, end: 100, note: { string: 1 } });
  indexNotes(rows, [{ start: 0, boundary: 110 }], true);
  assert.deepEqual(noteFrame(rows, 80, -1, 50).notes, [rows[0].note]);
  assert.deepEqual(noteFrame(rows, 90, -1, 50).notes, [rows[3].note]);
  assert.equal(noteFrame(rows, 110, -1, 50).notes.length, 0);
  assert.equal(
    technique({ at: 0, end: 100, note: { fret: 4, slideOutType: 4 } }, 10).tag,
    "←",
  );
  assert.equal(
    technique({ at: 0, end: 100, note: { fret: 4, slideOutType: 3 } }, 10).tag,
    "→",
  );
});

test("Fretboard gestures follow performed ticks, bends and attack direction", () => {
  const sample = (n, t = 0.3) =>
    technique(
      { at: 900, end: 1900, note: { fret: 5, beat: {}, ...n } },
      900 + 1000 * t,
    );
  assert.equal(sample({}), null);
  for (const [fret, tag] of [
    [3, "H"],
    [8, "P"],
  ]) {
    const motion = sample({ hammerPullOrigin: { fret } }, 0);
    assert.equal(motion.tag, tag);
    assert.equal(Math.sign(motion.offset), tag === "H" ? 1 : -1);
  }
  const slide = { slideTarget: { fret: 12 }, slideOutType: 2 };
  assert.equal(sample(slide, 0.1).fret, 5);
  assert.equal(sample(slide, 1).fret, 12);
  assert.ok(sample(slide, 0.8).fret > sample(slide, 0.6).fret);
  const points = [
    { offset: 0, value: 0 },
    { offset: 30, value: 4 },
    { offset: 60, value: 0 },
  ];
  assert.equal(bendAt(points, 0.25), 1);
  assert.equal(bendAt(points, 0.5), 2);
  assert.equal(bendAt(points, 1), 0);
  assert.notEqual(
    sample({ vibrato: 1 }, 0.06).offset,
    sample({ vibrato: 1 }, 0.18).offset,
  );
  for (const tag of ["Slap", "Pop", "Tap"]) {
    const n = { beat: { [tag.toLowerCase()]: true } };
    assert.equal(sample(n, 0).tag, tag);
    assert.ok(sample(n, 0.01).impact > sample(n, 0.3).impact);
  }
});

test("Photo crop, night fallback, persistent controls and real GP gestures", async (t) => {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 5298, open: false },
    logLevel: "error",
  });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.env.LIVEGP_BROWSER || "msedge",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'zh-CN', colorScheme: "light" });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/src/main.ts*", async (r) => {
    const response = await r.fetch();
    await r.fulfill({
      response,
      body:
        (await response.text()) +
        "\nwindow.gesture=(kind)=>{const row=tr.notes.find(r=>kind==='slide'?r.note.slideTarget:kind==='bend'?r.note.bendPoints?.length:r.note.beat[kind]);if(!row)return false;jump(row.at+(row.end-row.at)*.68);return true};window.motion=()=>!!stage.animate;",
    });
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#play:enabled");
  await page.selectOption("#track", "1");
  for (const kind of ["slide", "bend"]) {
    await page.waitForFunction((k) => window.gesture(k), kind);
    await page.waitForFunction(() => window.motion());
  }
  const settings = async () => {
    await page.click("[data-page=settings]");
    assert.equal(await page.innerText(".personal h3"), "图片背景与谱面个性化");
    assert.ok(await page.isVisible(".personal .papers + #paperSettings"));
    assert.ok(await page.isVisible(".personal .papers legend"));
  };
  const applyCrop = async () => {
    await page.click("#applyCrop");
    await page.waitForFunction(() => {
      const editor = document.querySelector("#cropEditor");
      return !editor.open || editor.querySelector("[role=alert]").textContent;
    });
    assert.equal(await page.textContent("#cropEditor [role=alert]"), "");
  };
  await settings();
  await page.uncheck('[data-field="g.techniques"]');
  await page.waitForFunction(() => !window.motion());
  await page.check('[data-field="g.techniques"]');
  await page.selectOption('[data-field="g.lineWidth"]', "5");
  await page.selectOption('[data-field="g.lineColor"]', "海蓝");
  await page.setInputFiles("[data-slot=day] input", "src/author.png");
  await page.waitForSelector("#cropEditor[open]");
  await page.locator("#cropZoom").press("End");
  await page.locator("#cropX").press("Home");
  await applyCrop();
  await page.keyboard.press("Escape");
  await page.waitForSelector("#paperImage:visible");
  const pixel = () =>
    page
      .locator("#paperImage")
      .evaluate((c) => [...c.getContext("2d").getImageData(3, 3, 1, 1).data]);
  const day = await pixel();
  assert.equal(day[3], 255);
  await page.click("#theme");
  const night = await pixel();
  assert.ok(night[0] < day[0]);
  await page.reload();
  await page.waitForSelector("#play:enabled");
  await page.waitForSelector("#paperImage:visible");
  assert.equal(
    await page
      .locator("main")
      .evaluate((e) => e.style.getPropertyValue("--cursor-width")),
    "5px",
  );
  await settings();
  await page.click("[data-slot=day] button:nth-of-type(2)");
  assert.equal(await page.inputValue("#cropZoom"), "500");
  assert.equal(await page.inputValue("#cropX"), "0");
  await page.keyboard.press("Escape");
  await page.setInputFiles("[data-slot=night] input", "src/author.png");
  await applyCrop();
  // Close one editor and open the other before the queued close event fires.
  await page.click("[data-slot=day] button:nth-of-type(2)");
  await page.evaluate(() => {
    const editor = document.querySelector("#cropEditor");
    const closed = new Promise(resolve => editor.addEventListener("close", () => resolve(), { once: true }));
    editor.querySelector(".title button").click();
    document.querySelector("[data-slot=night] button:nth-of-type(2)").click();
    return closed;
  });
  await page.locator("#cropZoom").press("End");
  await applyCrop();
  await page.click("[data-slot=night] button:nth-of-type(2)");
  assert.equal(await page.inputValue("#cropZoom"), "500");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => {
    const c = document.querySelector("#paperImage");
    return c.width === c.clientWidth && c.height === c.clientHeight;
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  const slap = page.locator('[data-action*="陽だまり"]');
  await page.click("[data-page=library]");
  if (await slap.count()) {
    await slap.first().click();
    await page.waitForFunction(() =>
      document.querySelector("#song").textContent.includes("陽だまり"),
    );
    await page.waitForSelector("#play:enabled");
    await page.selectOption("#track", "5");
    for (const kind of ["slap", "pop"]) {
      await page.waitForFunction((k) => window.gesture(k), kind);
      await page.waitForFunction(() => window.motion());
    }
  }
  assert.deepEqual(errors, []);
});


import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import { readdirSync, readFileSync } from "node:fs";
import * as A from "@coderline/alphatab";
import { tomKeys } from "../src/kit.ts";
test("GP drum positions E D A use distinct toms", () => {
  const s = A.importer.ScoreLoader.loadScoreFromBytes(
    readFileSync("用户资料/TestGP/クリスマスのうた.gp"),
    new A.Settings(),
  );
  const t = s.tracks.find((t) => t.staves[0].isPercussion);
  const ids = t.staves[0].bars[77].voices[0].beats.flatMap((b) =>
    b.notes.map((n) => n.realValue),
  );
  assert.deepEqual(ids.slice(-4), [38, 50, 45, 45]);
  for (const [line, part] of [
    [1, "upperLeft"],
    [2, "upperRight"],
    [5, "floor"],
  ]) {
    const tom = t.percussionArticulations.find(
      (a) => a.elementType.startsWith("Tom ") && a.staffLine === line,
    );
    assert.deepEqual(
      Object.keys(tomKeys).filter((key) =>
        tomKeys[key].includes(tom.outputMidiNumber),
      ),
      [part],
    );
  }
});
test("GP inputs, section boundaries and MIDI timeline", () => {
  for (const name of readdirSync("用户资料/TestGP").filter((n) => n.endsWith(".gp"))) {
    const s = A.importer.ScoreLoader.loadScoreFromBytes(
      readFileSync("用户资料/TestGP/" + name),
      new A.Settings(),
    );
    const gen = new A.midi.MidiFileGenerator(
      s,
      new A.Settings(),
      new A.midi.AlphaSynthMidiFileHandler(new A.midi.MidiFile()),
    );
    gen.generate();
    assert.ok(gen.tickLookup.masterBars.length > 0);
    assert.ok(s.tracks.some((t) => t.staves[0].showTablature));
    if (name === "迷星叫.gp") {
      assert.equal(s.masterBars[110].section.text, "Solo");
      assert.equal(s.masterBars[118].section.marker, "H");
    }
    if (name === "顔.gp") {
      assert.equal(s.masterBars.length, 140);
      for (const [i, tuning] of [
        [1, [64, 59, 55, 50, 45, 40, 35]],
        [2, [64, 59, 55, 50, 45, 40, 35]],
        [4, [43, 38, 33, 28, 23]],
      ]) {
        const st = s.tracks[i].staves[0];
        assert.deepEqual([...st.tuning], tuning);
        assert.ok(st.showTablature);
      }
    }
  }
});
test("Chord previews use the clicked event and leave playback in place", async (t) => {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 5298, open: false },
    logLevel: "error",
  });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({channel: process.env.LIVEGP_BROWSER || "msedge"});
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'zh-CN' });
  page.setDefaultTimeout(10000);
  await page.route("**/src/main.ts*", async (r) => {
    const response = await r.fetch();
    await r.fulfill({response, body: (await response.text()) +
      "\nwindow.previewTest = { jump, chords: () => model.playChords, tick: () => tick };"});
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#play:enabled");
  await page.selectOption("#track", "1");
  await page.waitForSelector("#play:enabled");
  const names = ["Eb5", "F5", "Db7M", "Eb"];
  await page.evaluate((names) => {
    const events = previewTest.chords();
    const first = events.find((_, i) => names.every((name, j) => events[i+j]?.name === name));
    previewTest.jump(first.at);
  }, names);
  const buttons = page.locator("#progression button");
  await buttons.first().filter({hasText:"Eb5"}).waitFor();
  assert.equal(await page.locator("#chord").count(), 0);
  const position = await page.evaluate(() => previewTest.tick());
  const diagrams = new Set();
  for (const [i, name] of names.entries()) {
    await buttons.nth(i).locator("small").click();
    assert.equal(await page.innerText("#panel h2"), name);
    diagrams.add(await page.innerHTML("#panel .diagram"));
    await page.click('#panel [data-action="right"]');
    assert.equal(await page.innerText("#panel h2"), name);
    await page.keyboard.press("Escape");
  }
  assert.equal(diagrams.size, 4);
  assert.equal(await page.evaluate(() => previewTest.tick()), position);
  for (const [width,height] of [[390,844],[844,390]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(300);
    const box = await buttons.nth(1).boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
    await buttons.nth(1).click();
    assert.equal(await page.innerText("#panel h2"), "F5");
    await page.keyboard.press("Escape");
  }
  await t.test("The score stays still when the first chord appears or disappears", async () => {
    await page.click('[data-page="library"]');
    await page.click('[data-action="song:song:忘れてやらない.gp"]');
    await page.waitForSelector("#play:enabled");
    await page.selectOption("#track", {label: "Lead Guitar"});
    await page.waitForSelector("#play:enabled");
    const first = await page.evaluate(() => previewTest.chords().find(c => !c.clear).at);
    assert.ok(first > 0);
    const measure = async tick => {
      await page.evaluate(n => previewTest.jump(n), tick);
      await buttons.first().waitFor({state: tick ? "visible" : "detached"});
      return page.evaluate(() => ["#toolbar", "#view", "#scoreArea"].map(selector => {
        const {top, height} = document.querySelector(selector).getBoundingClientRect();
        return [top, height];
      }));
    };
    for (const [width,height] of [[1920,1080],[1366,768],[844,390],[390,844]]) {
      await page.setViewportSize({width,height});
      const before = await measure(0);
      assert.deepEqual(await measure(first), before, "first chord at " + width);
      assert.deepEqual(await measure(0), before, "rewind at " + width);
    }
  });
});
test("Browser integration", async (t) => {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 5287, open: false },
    logLevel: "error",
  });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.env.LIVEGP_BROWSER || "msedge",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'zh-CN' });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 120));
  });
  // Observe the MIDI sent to the synth without exposing application state in production.
  await page.route("**/src/main.ts*", async (r) => {
    const res = await r.fetch();
    await r.fulfill({
      response: res,
      body:
        (await res.text()) +
        "\nwindow.live=()=>({tr,p,timeline,tick,playing,ready,looping,api,resume,reloading});api.midiLoad.on(file=>window.events=file.tracks.flatMap(t=>t.events));",
    });
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#play:enabled");
  assert.match(await page.title(), /LiveGP/);
  assert.equal(await page.innerText("#song"), "迷星叫");
  assert.equal(await page.inputValue("#track"), "0");
  await page.waitForSelector(".at-surface svg");
  const automation = await page.evaluate(() => {
    const base = live().timeline[19].start;
    return events
      .filter(
        (e) =>
          e.track === 1 &&
          e.type === 192 &&
          e.tick >= base &&
          e.tick < live().timeline[19].end,
      )
      .map((e) => [e.tick - base, e.channel, e.program]);
  });
  assert.deepEqual(automation, [
    [1920, 2, 30],
    [1920, 3, 30],
  ]);
  const notes = await page.evaluate(async () => {
    const { tones, roman, windowStart } = await import("/src/music.ts");
    return [
      tones("Db7M").map((t) => t.note),
      roman("Am7", 0, false),
      windowStart([7, 9, 12], 1, 6, 24),
    ];
  });
  assert.deepEqual(notes, [["Db", "F", "Ab", "C"], "vi7", 7]);
  const ranges = await page.evaluate(async () => {
    const { pianoRange } = await import("/src/instrument.ts");
    const first = pianoRange([60], [65, 68, 71], 390);
    const next = pianoRange([65], [68, 71], 390, first);
    const wide = pianoRange([21, 108], [], 390, next);
    return [first, next, wide, pianoRange([], [], 390, next)];
  });
  assert.deepEqual(ranges[0], ranges[1]);
  assert.deepEqual(ranges[1], ranges[3]);
  assert.deepEqual(ranges[2], [21, 108]);
  const shapes = await page.evaluate(async () => {
    const { fingerings, pc } = await import("/src/music.ts");
    return [
      [64, 59, 55, 50, 45, 38],
      [64, 59, 55, 50, 45, 40, 35],
      [43, 38, 33, 28, 23],
    ].map((tuning) => {
      const results = fingerings({ name: "D/F#" }, { tuning }, 2);
      return (
        results.length > 0 &&
        results.every(({ f }) => {
          const pitches = f.flatMap((x, i) =>
            x < 0 ? [] : [tuning.at(-i - 1) + 2 + x],
          );
          return (
            pc(Math.min(...pitches)) === 6 &&
            [2, 6, 9].every((n) => pitches.map(pc).includes(n)) &&
            Math.max(...f) <= 22
          );
        })
      );
    });
  });
  assert.deepEqual(shapes, [true, true, true]);
  await page.click("[data-page=settings]");
  assert.equal(
    await page.inputValue('[data-field="g.font"]'),
    "sf:GeneralUser-GS.sf2",
  );
  assert.equal(
    await page.locator('[data-field="g.font"] option:checked').textContent(),
    "GeneralUser-GS.sf2",
  );
  await page.keyboard.press("Escape");
  // Validate open-string labels against each supplied tuning, high to low.
  const labels = await page.evaluate(async () => {
    const { Stage } = await import("/src/instrument.ts");
    const stage = new Stage();
    const ctx = stage.canvas.getContext("2d");
    const output = [];
    for (const tuning of [
      [64, 59, 55, 50, 45, 40, 35],
      [43, 38, 33, 28, 23],
      [48, 43, 38, 33, 28, 23],
      [43, 38, 33, 26],
    ]) {
      const names = [];
      ctx.fillText = (text, x) => {
        if (x === 14) names.push(text);
      };
      const t = { strings: true, staff: { tuning }, frets: 24 };
      await stage.setup(t);
      stage.draw(t, [], [], true, 0, "", "", false, 0, false, 0);
      output.push(names.join(" "));
    }
    stage.canvas.remove();
    return output;
  });
  assert.deepEqual(labels, [
    "E B G D A E B",
    "G D A E B",
    "C G D A E B",
    "G D A D",
  ]);
  await page.click("#play");
  await page.click('[data-section="39"]');
  await page.waitForFunction(() =>
    document.querySelector("#bar").textContent.startsWith("40 /"),
  );
  await page.click("#play");
  await page.reload();
  await page.waitForSelector("#play:enabled");
  await page.waitForTimeout(320);
  assert.match(await page.innerText("#bar"), /^40 /);
  await page.click("#play");
  await page.selectOption("#track", "4");
  await page.selectOption("#voice", "1");
  const drumCount = () =>
    page.evaluate(
      () => events.filter((e) => e.track === 4 && e.type === 128).length,
    );
  const allDrums = await drumCount();
  await page.click("[data-page=settings]");
  for (const k of [
    "listen",
    "lyrics",
    "listen",
    "lyrics",
    "hints",
    "follow",
    "follow",
  ]) {
    await page.click(`[data-field="g.${k}"]`);
    await page.waitForTimeout(130);
    if (k === "listen") {
      const count = await drumCount();
      if (await page.isChecked('[data-field="g.listen"]'))
        assert.ok(count > 0 && count < allDrums);
      else assert.equal(count, allDrums);
    }
    assert.ok(
      parseInt(await page.innerText("#bar")) >= 40,
      k + " reset playback",
    );
  }
  const progress = await page.inputValue("#seek");
  await page.click("input[value=浅绿]");
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    (v) => +document.querySelector("#seek").value > v,
    +progress,
  );
  const paper = () =>
    page.locator("main").evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(await paper(), "rgb(228, 242, 230)");
  await page.click("#theme");
  assert.notEqual(await paper(), "rgb(228, 242, 230)");
  await page.click("#theme");
  assert.equal(await paper(), "rgb(228, 242, 230)");
  for (const v of ["1", "0", "-1"]) await page.selectOption("#voice", v);
  await page.waitForSelector("#instrument canvas:not([hidden])");
  // Check real rendered pixels, since a valid score event alone does not
  // guarantee that the WebGL mesh actually lit up.
  let lit = false;
  for (let frame = 0; frame < 4 && !lit; frame++) {
    const png = await page.locator("#instrument").screenshot();
    lit = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (
          pixels[i + 1] > 155 &&
          pixels[i + 1] - pixels[i] > 50 &&
          pixels[i + 2] > 140
        )
          count++;
      return count > 30;
    }, png.toString("base64"));
  }
  assert.ok(lit, "drum kit flashes on a hit");
  await page.click("#bar");
  await page.click('[data-action="repeat:8"]');
  await page.waitForTimeout(550);
  assert.match(await page.innerText("#bar"), /^111 /);
  await page.click("#practice");
  await page.fill("[data-field=start]", "30");
  await page.fill("[data-field=end]", "30");
  await page.click("[data-field=ramp]");
  await page.fill("[data-field=speed]", "80");
  await page.click("[data-action=loop]");
  await page
    .waitForFunction(
      () =>
        live().p.speed > 80 &&
        parseFloat(document.querySelector("#bpm").textContent) > 152.8,
    )
    .catch(async (err) => {
      console.log(
        await page.evaluate(() => {
          let { p, tick, playing, ready, looping, api, resume, reloading } =
            live();
          return [
            p.a,
            p.b,
            p.speed,
            p.ramp,
            p.loop,
            tick,
            playing,
            ready,
            looping,
            api.isLooping,
            resume,
            reloading,
            document.querySelector("#bpm").textContent,
          ];
        }),
        errors,
      );
      throw err;
    });
  assert.match(await page.innerText("#bar"), /^30 /);
  assert.notEqual(await page.innerText("#bpm"), "152.8 BPM");
  await page.click("#play");
  await page.selectOption("#track", "3");
  await page.selectOption("#view", "3");
  await page.click("#theme");
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    assert.ok(
      await page.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          document.querySelector("#instrument").clientHeight > 40,
      ),
    );
  }
  await page.click("[data-page=library]");
  await page.setInputFiles("#import", "用户资料/TestGP/忘れてやらない.gp");
  await page.waitForFunction(
    () => document.querySelector("#song").textContent === "忘れてやらない",
  );
  await page.reload();
  await page.waitForSelector("#play:enabled");
  assert.equal(await page.innerText("#song"), "忘れてやらない");
  const importAs = (name, src) =>
    page.setInputFiles("#import", {
      name,
      mimeType: "application/octet-stream",
      buffer: readFileSync("用户资料/TestGP/" + src),
    });
  await importAs("忘れてやらない.gp", "迷星叫.gp");
  await page.click("[data-action=keep]");
  await page.waitForFunction(
    () => document.querySelector("#song").textContent === "迷星叫",
  );
  await importAs("忘れてやらない.gp", "忘れてやらない.gp");
  await page.waitForFunction(
    () => document.querySelector("#song").textContent === "忘れてやらない",
  );
  assert.equal(await page.locator("#panel[open]").count(), 0);
  if (readdirSync("用户资料/TestGP").includes("顔.gp")) {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.click("[data-page=library]");
    await page.click('[data-action="song:song:顔.gp"]');
    await page.waitForFunction(() =>
      document.querySelector("#bar").textContent.endsWith("/ 140"),
    );
    assert.equal(await page.inputValue("#track"), "0");
    await page.selectOption("#track", "1");
    await page.selectOption("#view", "1");
    await page.click('[data-section="9"]');
    // Bar 10 has 12 all-dead beats and two pitched ones. Bars 11 and 12
    // are similes. Measure actual SVG diagonals before the first simile.
    for (const [view, staves] of [
      ["1", 2],
      ["3", 1],
      ["2", 1],
    ]) {
      await page.selectOption("#view", view);
      await page.waitForFunction((staves) => {
        const x = (el) => el.getBoundingClientRect().x;
        const right = Math.min(
          ...[...document.querySelectorAll("#score svg text")]
            .filter(
              (el) => el.textContent.codePointAt(0) === 0xe500 && x(el) > 0,
            )
            .map(x),
        );
        const crosses = [
          ...document.querySelectorAll("#score svg path"),
        ].filter((el) => {
          if (x(el) < 0 || x(el) >= right) return false;
          const d = el.getAttribute("d") ?? "";
          if (!/^\s*M[^ML]+L[^ML]+M[^ML]+L[^ML]+$/.test(d)) return false;
          const [a, b, c, d1, e, f, g, h] = d
            .slice(d.indexOf("M") + 1)
            .split(/[ML, ]+/)
            .map(Number);
          return a === e && b === h && c === g && d1 === f && a < c && b < d1;
        });
        return isFinite(right) && crosses.length === 12 * staves;
      }, staves);
    }
    // Verify visible fret numbers and active dots against real fifth and seventh strings.
    await page.evaluate(() => {
      const ctx = document.querySelector("#instrument canvas").getContext("2d");
      const fillRect = ctx.fillRect,
        fill = ctx.fill,
        text = ctx.fillText,
        arc = ctx.arc;
      window.dots = [];
      window.frets = {};
      // Numbers live in the cached board. Refresh their coordinates only
      // when the underlying board is actually repainted, not on every seek.
      ctx.fillRect = function (x, y, ...rest) {
        if (x === 0 && y === 0 && ["#ffcf8b","#402016"].includes(this.fillStyle))
          window.frets = {};
        return fillRect.call(this, x, y, ...rest);
      };
      ctx.arc = function (x, y, ...rest) {
        this.last = [x, y];
        return arc.call(this, x, y, ...rest);
      };
      ctx.fillText = function (v, x, ...rest) {
        if (typeof v === "number") window.frets[v] = x;
        return text.call(this, v, x, ...rest);
      };
      ctx.fill = function (...args) {
        if (["#99cec8", "#22262b"].includes(this.fillStyle))
          window.dots.push(this.last);
        return fill.apply(this, args);
      };
    });
    await page.selectOption("#track", "4");
    await page.selectOption("#view", "1");
    if ((await page.innerText("#range")) === "完整指板") await page.click("#range");
    for (const [track, progress, fret, strings, rows] of [
      // The dead notes last only 70 ticks. Check inside their actual envelopes
      // and again after release rather than sampling the entire written beat.
      ["4", 1470 / 535.68, 3, 5, [5]],
      ["4", 1600 / 535.68, 3, 5, []],
      ["4", 1950 / 535.68, 15, 5, [5]],
      ["2", 17790 / 535.68, 7, 7, [6, 7]],
    ]) {
      await page.selectOption("#track", track);
      await page.waitForTimeout(260);
      await page.locator("#seek").evaluate((el, v) => {
        window.dots = [];
        el.value = v;
        el.dispatchEvent(new Event("input"));
      }, progress);
      await page.waitForTimeout(250);
      const active = await page.evaluate(
        ([fret, count]) => {
          const dy =
            (document.querySelector("#instrument canvas").clientHeight - 22) /
            count;
          // After release the viewport may already follow the next position.
          // Check the whole fretboard for stale dots in that case.
          if (!Number.isFinite(window.frets[fret])) {
            if (window.dots.length) throw Error("Unexpected dots outside target window");
            return [];
          }
          return [
            ...new Set(
              window.dots
                .filter((d) => Math.abs(d[0] - window.frets[fret]) < 1)
                .map((d) => Math.round(d[1] / dy + 0.5)),
            ),
          ];
        },
        [fret, strings],
      );
      assert.deepEqual(active, rows);
    }
  }
  await page.click("[data-page=about]");
  await page.click(".licenseLink");
  await page.waitForSelector("#licensePanel[open]");
  const notices = await page.textContent("#licensePanel");
  assert.equal(await page.locator("#licensePanel details").count(), 13);
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#panel[open]").isVisible());
  assert.match(await page.innerText("#panel"), /© 2026 bpbd · 保留所有权利/);
  assert.match(notices, /© 2026 bpbd\. All Rights Reserved/);
  assert.match(notices, /个人学习、乐器练习和其他非商业用途/);
  assert.match(notices, /未经作者事先书面许可/);
  assert.match(notices, /alphaTab.*MPL 2\.0/);
  assert.match(notices, /GeneralUser GS.*License v2\.0/);
  assert.match(notices, /END OF TERMS AND CONDITIONS/);
  const fileText = await page.evaluate(async () => (await fetch("./LICENSE.txt")).text());
  assert.equal(fileText.match(/—— licenses\//g)?.length, 12);
  for (const font of ["barlow-semi-condensed", "inter", "nunito", "roboto-mono"])
    assert.ok(fileText.includes("licenses/@fontsource-" + font + ".txt"));
  assert.equal(
    await page.locator(".author a").getAttribute("href"),
    "https://space.bilibili.com/5928152",
  );
  await page.waitForFunction(
    () => document.querySelector(".author img")?.naturalWidth > 0,
  );
  assert.ok((await page.locator(".release").count()) >= 2);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1300, height: 820 });
  await page.setInputFiles("#import", "用户资料/TestGP/ぽっぴん’しゃっふる.gp");
  await page.waitForFunction(() =>
    document.querySelector("#bar").textContent.endsWith("/ 252"),
  );
  await page.selectOption("#track", "1");
  await page.selectOption("#view", "1");
  for (const [track, progress, code] of [
    ["1", 50, 0xe501],
    ["4", 28, 0xe500],
  ]) {
    await page.selectOption("#track", track);
    await page.waitForTimeout(300);
    await page.locator("#seek").evaluate((x, v) => {
      x.value = v;
      x.dispatchEvent(new Event("input"));
    }, progress);
    await page.waitForTimeout(300);
    const marks = await page.evaluate((code) => {
      const bar = parseInt(document.querySelector("#bar").textContent) - 1;
      const bounds = live().api.boundsLookup.findMasterBarByIndex(bar).realBounds;
      const left = bounds.x + document.querySelector("#score").getBoundingClientRect().left;
      const glyphs = [...document.querySelectorAll("#score svg text")].map(
        (x) => ({
          code: x.textContent.codePointAt(0),
          x: x.getBoundingClientRect().x,
        }),
      );
      const first = glyphs.find(
        (g) => g.x >= left - 1 && g.x < left + 110 && g.code === code,
      );
      if (!first) return [];
      return glyphs
        .filter(
          (g) =>
            Math.abs(g.x - first.x) < (code === 0xe501 ? 48 : 22) &&
            (g.code === code || g.code === 0xe4e5),
        )
        .map((g) => g.code);
    }, code);
    assert.deepEqual(
      marks,
      [code, code],
      "both staves should show only the simile",
    );
  }
  await page.selectOption("#track", "0");
  await page.waitForFunction(() =>
    document.querySelector('#score text[style*="Yu Gothic UI"]'),
  );
  const font = await page
    .locator('#score text[style*="Yu Gothic UI"]')
    .first()
    .evaluate((el) => [el.style.fontStyle, el.style.fontSize]);
  assert.deepEqual(font, ["normal", "17px"]);
  if (readdirSync("用户资料/TestGP").includes("アンノウン・マザーグース.gp")) {
    await page.click("[data-page=library]");
    await page.click('[data-action="song:song:アンノウン・マザーグース.gp"]');
    await page.waitForFunction(
      () =>
        document.querySelector("#track").options.length === 8 &&
        window.live().timeline.length === 252,
    );
    assert.equal(await page.inputValue("#track"), "0");
    assert.deepEqual(
      await page.evaluate(() =>
        Object.values(live().p.mix).map((m) => m.volume),
      ),
      Array(8).fill(100),
    );
    await page.selectOption("#track", "1");
    await page.click("#key");
    await page.selectOption("[data-field=pitchMode]", "变调夹");
    assert.deepEqual(
      await page
        .locator("[data-field=delta] option")
        .evaluateAll((opts) => opts.map((o) => +o.value)),
      [0, 1, 2, 3],
    );
    await page.selectOption("[data-field=delta]", "1");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() =>
      document.querySelector("#score").textContent.includes("Capo. fret 3"),
    );
    assert.deepEqual(
      await page.evaluate(() => {
        const n = live().tr.notes[0].note;
        return [
          n.realValue,
          n.displayValue,
          n.fret,
          events.find((e) => e.track === 1 && e.type === 128).noteKey,
        ];
      }),
      [61, 74, 0, 61],
    );
    await page.click("[data-page=mixer]");
    assert.match(
      await page.innerText(".bank-title"),
      /^GeneralUser-GS\.sf2 · /,
    );
    await page.locator("summary").nth(1).click();
    assert.equal(await page.inputValue('[data-field="m.1.policy"]'), "原谱");
    await page.selectOption('[data-field="m.1.lock"]', "1054");
    assert.equal(
      await page.inputValue('[data-field="m.1.policy"]'),
      "整轨锁定",
    );
    await page.waitForFunction(() =>
      document.querySelector("#sound").textContent.includes("Feedback Guitar"),
    );
    assert.deepEqual(
      await page.evaluate(() =>
        events
          .filter(
            (e) =>
              e.track === 1 &&
              e.tick === 0 &&
              (e.type === 192 ||
                (e.type === 176 && [0, 32].includes(e.controller))),
          )
          .map((e) => [e.channel, e.controller ?? "P", e.program ?? e.value]),
      ),
      [
        [6, 0, 0],
        [6, 32, 8],
        [7, 0, 0],
        [7, 32, 8],
        [6, "P", 30],
        [7, "P", 30],
      ],
    );
    await page.selectOption('[data-field="m.1.lock"]', "");
    assert.equal(await page.inputValue('[data-field="m.1.policy"]'), "原谱");
  }
  if (readdirSync("用户资料/TestGP").includes("忘れてやらない.gp")) {
    await page.keyboard.press("Escape");
    await page.click("[data-page=library]");
    await page.click('[data-action="song:song:忘れてやらない.gp"]');
    await page.waitForFunction(() => document.querySelector("#song").textContent.includes("忘れて"));
    await page.waitForSelector("#play:enabled");
    await page.selectOption("#track", { label: "Rhythm Guitar" });
    const chordDurations = await page.evaluate(() => {
      const {tr,timeline} = live();
      const bar = timeline.find(m => m.masterBar.index === 55);
      return tr.notes.filter(r => r.at >= bar.start && r.at < bar.end && r.note.isDead &&
        r.note.beat.notes.some(n => !n.isDead)).map(r => r.end - r.at);
    });
    assert.deepEqual(chordDurations, [480, 480, 960, 480, 480, 480]);
    await page.selectOption("#track", { label: "Lead Guitar" });
    for (const view of ["1", "3"]) {
      await page.selectOption("#view", view);
      await page.waitForFunction(() => [76,80,134].every(n =>
        live().api.boundsLookup?.findMasterBarByIndex(n-1)?.realBounds.w > 0));
      assert.doesNotMatch(await page.innerText("#notice"), /加载失败/);
    }
  }
  assert.deepEqual(errors, []);
});


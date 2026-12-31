import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { alignment } from "../src/alignment.ts";
import { chromium } from "playwright";
import { createServer } from "vite";

test("Tempo changes, padding and per-visit sync points", () => {
  const bar = {
    syncPoints: [
      {
        ratioPosition: 0,
        syncPointValue: { millisecondOffset: 500, barOccurence: 0 },
      },
      {
        ratioPosition: 0,
        syncPointValue: { millisecondOffset: 2100, barOccurence: 1 },
      },
    ],
  };
  const timeline = [
    {
      start: 0,
      end: 1920,
      tempo: 120,
      tempoChanges: [{ tick: 960, tempo: 60 }],
      masterBar: bar,
      visit: 1,
    },
    {
      start: 1920,
      end: 3840,
      tempo: 120,
      tempoChanges: [],
      masterBar: bar,
      visit: 2,
    },
  ];
  const c = alignment(timeline, -22050);
  assert.equal(c.time(1920), 1.5);
  assert.equal(c.tickAt(1.5), 1920);
  assert.equal(c.audioAt(0), 0.5);
  assert.equal(c.audioAt(1.5), 2.1);
  assert.equal(c.audioAt(0.75), 1.3);
  assert.equal(alignment([], 4410).audioAt(0), -0.1);
});

test("Embedded and externally relinked GP share the same alignment", async (t) => {
  const file = "クリスマスのうた.gp",
    bytes = readFileSync("用户资料/TestGP/" + file),
    files = unzipSync(bytes);
  const source = Object.keys(files).find((k) => k.endsWith(".mp3"));
  if (!source) return t.skip("Requires the embedded local sample");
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
  const page = await browser.newPage({ locale: 'zh-CN',
    viewport: { width: 1230, height: 770 },
  });
  page.setDefaultTimeout(18000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.Audio = class extends Audio {
      constructor() {
        super();
        window.testMedia = this;
      }
    };
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#play:enabled");
  await page.click("[data-page=library]");
  await page.click('[data-action="song:song:' + file + '"]');
  await page.waitForSelector("#audioLane:visible");
  await page.click("[data-page=mixer]");
  const master = page.locator('[data-field="g.volume"]');
  const initial = await master.inputValue();
  await master.press("End");
  assert.equal(await page.innerText("#masterLevel"), "150%");
  assert.ok(Math.abs(await page.evaluate(() => window.testMedia.volume) - 1.5 * 1.2 * .33) < 1e-6);
  await master.fill(initial);
  await page.keyboard.press("Escape");
  await page.selectOption("#track", "1");
  await page.waitForFunction(() =>
    document.querySelector("#score").textContent.includes("Intro-II"),
  );
  const bars = await page.evaluate(() =>
    [...document.querySelectorAll("#score svg text")]
      .filter((x) => x.getAttribute("fill") === "#C80000")
      .map((x) => x.textContent),
  );
  assert.deepEqual([...new Set(bars)].slice(0, 6), [
    "1",
    "2",
    "5",
    "6",
    "7",
    "13",
  ]);
  await page.click("#audioBtn");
  assert.match(await page.innerText("#audioInfo"), /GP 内嵌.*3 个同步点/);
  await page.waitForFunction(() =>
    document.querySelector("#audioClock").textContent.includes("0.81"),
  );
  assert.equal(await page.inputValue("#waveSkin"), "auto");
  await page.selectOption("#waveSkin", "iris");
  await page.waitForFunction(() => ["audioPlot", "audioLane canvas"].every(id => {
    const ctx = document.querySelector("#" + id).getContext("2d");
    const rgb = ctx.getImageData(8, 8, 1, 1).data.slice(0, 3).join();
    return rgb === "244,239,255" || rgb === "35,29,53";
  }));
  await page.click("#audioMute");
  assert.equal(await page.inputValue("#audioGain"), "33");
  assert.equal(await page.innerText("#audioLevel"), "33%");
  await page.click("#audioPlay");
  await page.waitForFunction(
    () => !window.testMedia.paused && window.testMedia.currentTime > 1.2,
  );
  await page.click("#audioPlay");
  await page.click("#audioClose");
  await page.click("#next");
  await page.waitForSelector("#viewport.in-rest");
  const bounds = await page.locator(".at-cursor-bar").first().boundingBox();
  await page.click("#next");
  await page.waitForFunction(() =>
    document.querySelector("#bar").textContent.startsWith("3 /"),
  );
  const line = await page.locator(".at-cursor-beat").first().boundingBox();
  assert.ok(
    line.x > bounds.x + bounds.width * 0.25 &&
      line.x < bounds.x + bounds.width * 0.5,
  );
  const mp3 = files[source];
  delete files[source];
  const key = "Content/score.gpif";
  files[key] = strToU8(
    strFromU8(files[key]).replace(
      /<EmbeddedFilePath>[\s\S]*?<\/EmbeddedFilePath>/,
      "<EmbeddedFilePath/>",
    ),
  );
  await page.setInputFiles("#import", {
    name: "linked-test.gp",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(zipSync(files)),
  });
  await page.waitForFunction(() =>
    document.querySelector("#audioBtn").textContent.includes("关联音频"),
  );
  await page.click("#audioBtn");
  assert.match(await page.innerText("#audioInfo"), /等待关联.*3 个同步点/);
  await page.setInputFiles("#audioInput", {
    name: "local.mp3",
    mimeType: "audio/mpeg",
    buffer: Buffer.from(mp3),
  });
  await page.waitForFunction(() =>
    document.querySelector("#audioInfo").textContent.includes("本地关联"),
  );
  await page.waitForFunction(() =>
    document.querySelector("#audioClock").textContent.includes("0.81"),
  );
  await page.click("#later");
  assert.equal(await page.inputValue("#audioDelay"), "10");
  assert.equal(await page.inputValue("#waveSkin"), "iris");
  await page.selectOption("#audioZoom","2");
  await page.waitForTimeout(100);
  const plot=await page.locator("#audioPlot").boundingBox();
  await page.mouse.click(plot.x+plot.width*.8,plot.y+plot.height*.6);
  await page.click("#addSync");
  assert.equal(await page.locator("#syncList option").count(),4);
  const before=await page.inputValue("#syncTime");
  await page.mouse.move(plot.x+plot.width*.35,plot.y+16);
  await page.mouse.down();
  await page.mouse.move(plot.x+plot.width*.40,plot.y+16,{steps:4});
  await page.mouse.up();
  assert.equal(await page.inputValue("#syncTime"),before);
  const at=await page.locator("#syncList option:checked").innerText();
  assert.match(at,/1\.0\d* s/);
  await page.fill("#syncTime","-10");
  await page.locator("#syncTime").blur();
  assert.equal(await page.inputValue("#syncTime"),before);
  await page.reload();
  await page.waitForSelector("#audioLane:visible");
  await page.click("#audioBtn");
  assert.equal(await page.inputValue("#audioDelay"), "10");
  assert.match(await page.innerText("#audioInfo"), /本地关联.*local.mp3/);
  assert.equal(await page.locator("#syncList option").count(),4);
  await page.click("#deleteSync");
  assert.equal(await page.locator("#syncList option").count(),3);
  await page.click("#resetDelay");
  assert.equal(await page.inputValue("#audioDelay"),"0");
  assert.equal(await page.locator("#syncList option").count(),3);
  await page.click("#disconnectAudio");
  await page.waitForSelector("#audioControls", { state: "hidden" });
  assert.deepEqual(errors, []);
});


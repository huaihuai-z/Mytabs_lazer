import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { target } from "./archive.mjs";
import { testFiles } from "./test-files.mjs";
const files = testFiles();
if (target.hashed) {
  assert.ok(Object.keys(files).some(k => /^engine\/alphaTab-[a-f0-9]{16}\.js$/.test(k)));
  assert.ok(Object.keys(files).some(k => /^LICENSE-[a-f0-9]{16}\.txt$/.test(k)));
} else {
  assert.ok(files["LICENSE.txt"] && files["engine/alphaTab.js"]);
}
if (!target.pwa) {
  assert.deepEqual(Object.keys(files).filter(k => /^(manifest|offline)-/.test(k)), []);
  assert.doesNotMatch(Buffer.from(files["index.html"]).toString(), /livegp-worker|rel="manifest"/);
  for (const [file, data] of Object.entries(files)) {
    if (file.endsWith(".js")) {
      assert.ok(!/beforeinstallprompt|serviceWorker\s*\.\s*register\s*\(/.test(Buffer.from(data).toString()), file);
    }
  }
} else {
  assert.match(Buffer.from(files["index.html"]).toString(), /livegp-worker/);
  assert.ok(Object.keys(files).some(k => /^offline-/.test(k)));
  assert.ok(Object.keys(files).some(k => /^manifest-/.test(k)));
}
const chunks = Object.keys(files)
  .filter((k) => k.startsWith("SoundFonts/"))
  .sort();
assert.deepEqual(
  Buffer.concat(chunks.map((k) => files[k])),
  readFileSync("用户资料/SoundFonts/GeneralUser-GS.sf2"),
);
const sdkUrl = "https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js";
const mock = `
window.calls=[];
window.toy={
  async isSupport(name){calls.push(name);return true},
  onContainerChange(fn){
    window.change=fn;
    window.change = state => { window.currentState = state; fn(state); };
    change({viewport:{width:390,height:844},safeArea:{top:0,right:0,bottom:26,left:0},orientation:'portrait',immersive:false});
    return ()=>{};
  },
  async getContainerState(){return window.currentState},
  onPageClose(fn){window.closing=fn;return ()=>{}},
  async setContainerMode(mode){calls.push(mode)},
  async navigate(dest){calls.push(dest)}
}`;
for (const mode of [
  "Static root",
  "Toy WebView",
  "Toy Web",
  "Toy iframe",
  "Toy SDK unavailable",
])
  test(mode, async (t) => {
    const toy = mode !== "Static root";
    const app = mode === "Toy WebView";
    const browser = await chromium.launch({
      channel: process.env.LIVEGP_BROWSER || "msedge",
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ locale: 'zh-CN',
      viewport: { width: 390, height: 844 },
    });
    page.setDefaultTimeout(12000);
    const base = mode === "Toy iframe"
      ? "https://www.bilibilitoy.com/toy/livegpbeta/"
      : toy
      ? "https://www.bilibili.com/toy/livegp/"
      : "https://livegp.test/";
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.error(m.text().slice(0, 200));
    });
    if (app)
      await page.addInitScript(() => {
        for (const name of ["localStorage", "indexedDB"])
          Object.defineProperty(window, name, {
            get() {
              throw new Error("storage disabled");
            },
          });
      });
    await page.context().route("**/*", (route) => {
      const url = route.request().url();
      if (toy && url === sdkUrl) {
        if (mode === "Toy SDK unavailable")
          return route.fulfill({ status: 503, body: "" });
        return route.fulfill({
          contentType: "application/javascript",
          body: app ? mock : mock.replace("return true", "return false"),
        });
      }
      const key = url.slice(base.length).split("?")[0] || "index.html";
      if (
        !url.startsWith(base) ||
        !files[key] ||
        route.request().method() !== "GET"
      ) {
        errors.push(url);
        return route.abort();
      }
      const mime = {
        html: "text/html; charset=utf-8",
        js: "application/javascript",
        css: "text/css",
        woff2: "font/woff2",
        png: "image/png",
        svg: "image/svg+xml",
      };
      return route.fulfill({
        body: Buffer.from(files[key]),
        contentType: mime[key.split(".").pop()] || "application/octet-stream",
        headers: {
          "Content-Security-Policy":
            "default-src 'self'; script-src 'self' https://s1.hdslb.com; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:",
        },
      });
    });
    await page.goto(mode === "Toy iframe" ? base + "index.html" : toy ? base + "index.html?-Bpt.types=kntr-base-router&channel=xiaomi" : base);
    if (toy && Object.keys(files).some(k => k.startsWith("songs/"))) {
      await page.waitForSelector("#score svg");
      assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);
      await page.reload();
    }
    if (Object.keys(files).some(k=>k.startsWith("songs/"))) {
      await page.waitForSelector("#play:enabled");
      await page.waitForSelector("#score svg");
      await page.click("[data-page=library]");
    }
    await page.waitForSelector("#panel[open]");
    if (Object.keys(files).some(k => k.startsWith("songs/"))) {
      const active = page.locator("#list > .currentScore:first-child .file");
      const name = await page.textContent("#song");
      assert.equal(await page.innerText("#mobileSong"), name);
      assert.equal(await active.innerText(), name);
      await page.fill("#query", "no-match-123456");
      assert.equal(await page.locator("#list .file").count(), 0);
      const category = label => page.getByRole("button", { name: label, exact: true }).click();
      await category("最近");
      assert.equal(await page.locator("#list .file").count(), 0);
      await page.fill("#query", "");
      assert.equal(await page.locator("#list > .pinned:first-child .file").innerText(), name);
      for (const label of ["收藏", "导入", "内置"]) {
        await category(label);
        assert.equal(await page.locator("#list .pinned").count(), 0);
        assert.equal(await page.locator("#list .currentScore").count(), label === "内置" ? 1 : 0);
      }
      await page.fill("#query", "no-match-123456");
      assert.equal(await page.locator("#list .file").count(), 0);
      await page.fill("#query", "");
      await category("全部");
      if (toy) {
        const title = await page.locator("#mobileSong").boundingBox();
        assert.ok(title && title.x >= 98 && title.x + title.width <= 390 - 152);
        assert.ok(title.y >= 48 && title.y + title.height <= 94);
        assert.equal(await page.locator("#mobileSong").evaluate(el => getComputedStyle(el).position), "absolute");
      }
    }
    assert.equal(await page.locator("#panel .hostMode").count(), 0);
    if (app) {
      assert.match(await page.innerText("#panel"), /存储受限/);
      await page.keyboard.press("Escape");
      await page.click("[data-page=settings]");
      await page.waitForSelector("#panel .hostMode:visible");
      assert.match(await page.innerText("#panel"), /存储受限/);
      assert.equal(
        await page.evaluate(() => getComputedStyle(document.body).paddingTop),
        "94px",
      );
      await page.click("#panel .hostMode");
      await page.setViewportSize({ width: 844, height: 390 });
      await page.evaluate(() =>
        change({
          viewport: { width: 844, height: 390 },
          safeArea: { top: 20, left: 34, right: 12, bottom: 12 },
          orientation: "landscape",
          immersive: true,
        }),
      );
      for (const [left, right] of [[34, 12], [12, 34]]) {
        await page.evaluate(([left, right]) => change({
          ...window.currentState,
          safeArea: { top: 20, left, right, bottom: 12 },
        }), [left, right]);
        for (const selector of ["#viewport", "#instrument", "header", "#transport"]) {
          const box = await page.locator(selector).boundingBox();
          assert.ok(box && box.x === 0 && box.width === 844, selector);
        }
        for (const selector of ["header", "#toolbar", "#transport"]) {
          const inset = await page.locator(selector).evaluate(el => {
            const css = getComputedStyle(el);
            return [parseFloat(css.paddingLeft), parseFloat(css.paddingRight)];
          });
          assert.ok(inset[0] >= left && inset[1] >= right, selector);
        }
      }
      const title = await page.locator("#mobileSong").boundingBox();
      assert.ok(title && Math.abs(title.x + title.width / 2 - 422) < 1 && title.y + title.height <= 48);
      await page.click("[data-page=library]");
    }
    if (!app)
      assert.equal(await page.locator("#panel .hostMode").isVisible(), false);
    await page.setInputFiles("#import", "用户资料/TestGP/忘れてやらない.gp");
    await page.waitForFunction(() =>
      document.querySelector("#song").textContent.includes("忘れて"),
    );
    await page.waitForSelector("#play:enabled");
    await page.waitForSelector("#score svg");
    assert.match(await page.innerText("#mobileSong"), /忘れて/);
    if (app) {
      await page.click("[data-page=about]");
      await page.click(".visitAuthor");
      assert.deepEqual(await page.evaluate(() => calls), [
        "onPageClose",
        "onContainerChange",
        "setContainerMode",
        "getContainerState",
        { orientation: "landscape", immersive: true },
        { type: "space", id: "5928152" },
      ]);
      await page.keyboard.press("Escape");
      await page.click("[data-page=library]");
      assert.match(await page.innerText("#panel"), /忘れてやらない/);
      await page.keyboard.press("Escape");
      for (const [width, height, top, bottom] of [
        [384, 800, 0, 0],
        [390, 844, 108, 55],
        [320, 680, 0, 28],
        [853, 384, 0, 0],
        [667, 375, 60, 12],
        [844, 390, 0, 10],
      ]) {
        await page.setViewportSize({ width, height });
        const portrait = width < height;
        await page.evaluate(
          ({ width, height, top, bottom, portrait }) =>
            change({
              viewport: { width, height },
              safeArea: { top, bottom, left: 0, right: 0 },
              orientation: portrait ? "portrait" : "landscape",
              immersive: !portrait,
            }),
          { width, height, top, bottom, portrait },
        );
        const minY = Math.max(top, portrait ? 94 : 48);
        for (const selector of [
          "#segments",
          "#track",
          "#mode",
          "header [data-page=library]",
          "nav [data-page=settings]",
          "nav [data-page=about]",
          "#play",
          "#transport [data-page=sections]",
          "#viewport",
        ]) {
          const box = await page.locator(selector).boundingBox();
          assert.ok(
            box &&
              box.y >= minY &&
              box.x >= 0 &&
              box.x + box.width <= width + 1 &&
              box.y + box.height <= height - bottom + 1 &&
              box.height > 0,
            JSON.stringify({ width, selector, box }),
          );
        }
        await page.click("nav [data-page=settings]");
        assert.ok((await page.locator("#panel").boundingBox()).y >= minY);
        await page.keyboard.press("Escape");
      }
      await page.evaluate(() => closing());
    } else if (toy) {
      await page.click("[data-page=about]");
      assert.equal(await page.locator(".author a").count(), 0);
      await page.click(".visitAuthor");
      if (mode === "Toy Web" || mode === "Toy iframe")
        assert.deepEqual(await page.evaluate(() => calls.at(-1)), {
          type: "space",
          id: "5928152",
        });
      else assert.match(await page.innerText(".visitAuthor"), /5928152/);
    } else {
      await page.reload();
      await page.waitForSelector("#play:enabled");
      assert.match(await page.innerText("#song"), /忘れて/);
    }
    assert.deepEqual(errors, []);
  });


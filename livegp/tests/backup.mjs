import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

test("Local backup excludes examples and restores imported GP in a clean browser", async (t) => {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 5294, open: false },
    logLevel: "error",
  });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.env.LIVEGP_BROWSER || "msedge",
  });
  t.after(() => browser.close());
  async function open(width, height, slowLibrary = false) {
    const page = await browser.newPage({ locale: 'zh-CN', viewport: { width, height } });
    page.setDefaultTimeout(15000);
    if (slowLibrary) {
      // Hold the initial export scan until after a file has been selected.
      await page.route("**/src/storage.ts*", async route => {
        const response = await route.fetch();
        const body = (await response.text()).replace("async function keys() {", `async function keys() {
          if (document.querySelector("#backupDialog")) {
            await new Promise(resolve => window.finishScan = resolve);
            window.scanDone = true;
          }`);
        await route.fulfill({response, body});
      });
    }
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForSelector("#play:enabled");
    const line = page.locator(".at-cursor-beat").first();
    await page.waitForFunction(
      () =>
        document.querySelector(".at-cursor-beat")?.getBoundingClientRect()
          .height > 5,
    );
    assert.equal((await line.boundingBox()).width, 3);
    return page;
  }
  async function show(page) {
    await page.click("[data-page=settings]");
    await page.click("#backup");
    return page.locator("#backupDialog");
  }
  const source = await open(1180, 820);
  const file = "用户资料/TestGP/アンノウン・マザーグース.gp";
  await source.setInputFiles("#import", file);
  await source.waitForFunction(() =>
    JSON.parse(localStorage.livegp).last.startsWith("gp:"),
  );
  await source.waitForSelector("#play:enabled");
  await source.selectOption("#quickZoom", "1.25");
  await source.click("[data-page=settings]");
  await source.uncheck('[data-field="g.multiBarRest"]');
  await source.click("#panelClose");
  await source.waitForSelector("#audioLane:visible");
  await source.click("#audioBtn");
  await source.click("#audioPlot",{position:{x:470,y:60}});
  await source.click("#addSync");
  await source.click("#audioClose");
  const points=await source.evaluate(()=>JSON.parse(localStorage["session"+JSON.parse(localStorage.livegp).last]).audio.points);
  assert.ok(points.length);
  // Keep the OS share sheet out of this test, and check the generated file.
  await source.evaluate(() => {
    navigator.canShare = ({files}) => files.length === 1;
    navigator.share = async ({files}) => { window.sharedFile = files[0]; };
  });
  const dlg = await show(source);
  async function download() {
    const wait = source.waitForEvent("download");
    await dlg.locator(".primary").click();
    const result = await wait;
    assert.equal(await dlg.locator("a").isVisible(), false);
    return readFile(await result.path());
  }
  const json = await download();
  await dlg.locator("summary").click();
  const share = dlg.getByRole("button", {name:"把文件分享到"});
  await share.click();
  assert.equal(await source.evaluate(()=>window.sharedFile.name), await dlg.locator("a").getAttribute("download"));
  assert.equal(await source.evaluate(()=>window.sharedFile.text()),json.toString());
  assert.ok(await share.evaluate(el=>Math.abs(el.getBoundingClientRect().right -
    el.parentElement.getBoundingClientRect().right) < 1));
  assert.doesNotMatch(json.toString(), /song:|迷星叫|sf:/);
  assert.deepEqual(
    JSON.parse(json).parts.map((x) => x.group),
    ["prefs", "history"],
  );
  await dlg.locator("input[value=scores]").check();
  const raw = await download();
  const offset = 16 + Number(raw.subarray(8, 16).toString());
  assert.doesNotMatch(raw.subarray(0, offset).toString(), /song:|迷星叫|sf:/);
  assert.ok(raw.subarray(offset).equals(await readFile(file)));
  const desktop = await open(1440, 900, true);
  const light = await show(desktop);
  await desktop.waitForFunction(()=>!!window.finishScan);
  assert.ok(await light.locator("#in").isEnabled());
  await light.locator("input[type=file]").setInputFiles({
    name: "settings.json",
    mimeType: "application/json",
    buffer: json,
  });
  await desktop.evaluate(()=>window.finishScan());
  await light.locator("input[value=history]").uncheck();
  assert.ok(await desktop.evaluate(()=>window.scanDone));
  await Promise.all([
    desktop.waitForEvent("load"),
    light.getByText(/确认恢复并刷新/).click(),
  ]);
  await desktop.waitForSelector("#play:enabled");
  assert.equal(
    await desktop.evaluate(() => JSON.parse(localStorage.livegp).zoom),
    1.25,
  );
  assert.equal(await desktop.evaluate(() => JSON.parse(localStorage.livegp).multiBarRest), false);
  assert.equal(
    await desktop.evaluate(() =>
      Object.keys(localStorage).some((k) => k.startsWith("sessiongp:")),
    ),
    false,
  );
  await desktop.close();
  const destination = await open(390, 844);
  const panel = await show(destination);
  const input = panel.locator("input[type=file]");
  const upload = (buffer) =>
    input.setInputFiles({
      name: "test.livegp",
      mimeType: "application/octet-stream",
      buffer,
    });
  await upload(raw.subarray(0, offset + 30));
  await panel.getByText(/无法读取/).waitFor();
  assert.equal(
    await destination.evaluate(() =>
      Object.keys(localStorage).some((x) => x.startsWith("infogp:")),
    ),
    false,
  );
  await upload(raw);
  await panel.getByText(/确认恢复并刷新/).click();
  await destination.waitForFunction(() =>
    document.querySelector("#song")?.textContent.includes("アンノウン"),
  );
  await destination.waitForSelector("#play:enabled");
  assert.deepEqual(await destination.evaluate(()=>JSON.parse(localStorage["session"+JSON.parse(localStorage.livegp).last]).audio.points),points);
  assert.ok(
    await destination.evaluate(() =>
      JSON.parse(localStorage.livegp).last.startsWith("gp:"),
    ),
  );
});


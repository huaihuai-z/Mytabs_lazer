import { createServer } from "vite";
import { chromium } from "playwright";
import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
const server = await createServer({
  server: { host: "127.0.0.1", port: Number(process.env.LIVEGP_BENCH_PORT) || 5389, open: false },
  logLevel: "error",
});
await server.listen();
const browser = await chromium.launch({
  channel: process.env.LIVEGP_BROWSER || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.on("pageerror", (e) => console.error(e.message));
  await page.addInitScript(() => {
    window.stalls = [];
    new PerformanceObserver((list) =>
      window.stalls.push(...list.getEntries().map((e) => e.duration)),
    ).observe({ type: "longtask" });
  });
  await page.route("**/src/main.ts*", async (r) => {
    const res = await r.fetch();
    await r.fulfill({
      response: res,
      body:
        (await res.text()) +
        `
window.bench={
  info:()=>({name:item?.name,ready,strings:tr?.strings,idx:model?.tracks.findIndex(x=>x.strings),loaded:tr?.notes?.length}),
  run:()=>{
    const el=document.querySelector("#instrumentTools");
    const original=el.querySelector("#range");
    const obs=new MutationObserver(()=>{});
    obs.observe(el,{childList:true});
    const ctx=CanvasRenderingContext2D.prototype, curve=ctx.bezierCurveTo;
    let curves=0;
    ctx.bezierCurveTo=function(...args){curves++;return curve.apply(this,args)};
    const ticks=[...new Set(tr.notes.map(x=>x.at))].slice(0,100);
    const start=performance.now();
    for(const t of ticks){tick=t; refresh();}
    const ms=performance.now()-start;
    ctx.bezierCurveTo=curve;
    const writes=obs.takeRecords().length;
    obs.disconnect();
    return {ms:Math.round(ms),frames:ticks.length,curves,writes,stable:!!original&&original===el.querySelector("#range")};
  }
};`,
    });
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#play:enabled");
  const songs = readdirSync("用户资料/TestGP").filter((n) => /\.gp[345x]?$/i.test(n));
  const large = songs.filter((name) => /クリスマス|アンノウン/.test(name));
  let analyses = 0;
  page.on("worker", (worker) => {
    if (worker.url().includes("spectrum.worker")) analyses++;
  });
  for (const [i, name] of [...songs, ...large].entries()) {
    if (!(await page.isVisible("#panel[open]")))
      await page.click("[data-page=library]");
    await page.evaluate(() => (window.stalls = []));
    const start = Date.now();
    await page.click('[data-action="song:song:' + name + '"]');
    await page.waitForFunction(
      (name) => bench.info().name === name && bench.info().ready,
      name,
    );
    const load = Date.now() - start;
    const embedded = /クリスマス|アンノウン/.test(name);
    if (embedded) await page.waitForSelector("#audioLane:visible");
    const audio = embedded ? Date.now() - start : 0;
    const stalls = await page.evaluate(() => window.stalls);
    const beforeSelect = Date.now();
    const idx = await page.evaluate(() => bench.info().idx);
    if (idx < 0) continue;
    await page.selectOption("#track", String(idx));
    await page.waitForFunction(
      () => bench.info().strings && bench.info().loaded,
    );
    const select = Date.now() - beforeSelect;
    await page.waitForTimeout(300);
    const result = await page.evaluate(() => bench.run());
    console.log(
      i >= songs.length ? "reopen" : "first",
      name,
      JSON.stringify({ load, audio, stalls, select, ...result }),
    );
    if (!process.argv.includes("--baseline")) {
      assert.ok(result.curves < 10000);
      assert.equal(result.writes, 0);
      assert.ok(result.stable);
    }
  }
  if (!process.argv.includes("--baseline"))
    assert.equal(analyses, large.length);
} finally {
  await browser.close();
  await server.close();
}


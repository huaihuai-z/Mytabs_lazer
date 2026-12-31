import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { mode } from "./archive.mjs";
import { testFiles } from "./test-files.mjs";

test("Toy cleans up only its own legacy workers after a versioned page loads", async t => {
  assert.equal(mode, "toy");
  const files = testFiles();
  const roots = ["/toy/livegp/", "/toy/livegpbeta/"];
  const legacy = ["offline-e2c0cd356485bdae.js", "offline-c6a1e12a07e12913.js"];
  for (const name of legacy) assert.ok(!files[name]);
  const server = createServer((req, res) => {
    const path = req.url.split("?")[0];
    const name = path.split("/").pop();
    if (legacy.includes(name) || name === "sw.js") {
      // Simulate stale CDN files. No worker unregisters itself.
      res.setHeader("Content-Type","application/javascript");
      return res.end("self.addEventListener('install', () => self.skipWaiting());");
    }
    if (path === "/observer") return res.end("<title>observer</title>");
    const key = path.split("/version/")[1];
    if (!files[key]) return res.writeHead(404).end();
    const types = {js:"application/javascript",html:"text/html",css:"text/css"};
    res.setHeader("Content-Type",types[key.split(".").pop()] || "application/octet-stream");
    res.end(files[key]);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(()=>server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({channel: process.env.LIVEGP_BROWSER || "msedge"});
  t.after(()=>browser.close());
  for (const [i,root] of roots.entries()) {
    const page = await browser.newPage();
    await page.goto(origin + "/observer");
    await page.evaluate(async paths => {
      localStorage.keep="yes";
      for (const path of paths) {
        const reg = await navigator.serviceWorker.register(path);
        const worker = reg.installing || reg.waiting || reg.active;
        if (worker.state !== "activated") await new Promise(resolve =>
          worker.addEventListener("statechange",()=>worker.state==="activated" && resolve()));
      }
    }, ["/sw.js", ...roots.map((s,j)=>s+legacy[j]), root+"version/"+legacy[i]]);
    await page.addInitScript(()=>{window.toy={};});
    await page.route("https://**/*",r=>r.abort());
    for (let visit=0;visit<2;visit++) {
      await page.goto(origin+root+"version/index.html");
      await page.waitForSelector("#play:enabled",{timeout:12000});
      const scopes = await page.evaluate(async ()=>
        (await navigator.serviceWorker.getRegistrations()).map(r=>new URL(r.scope).pathname).sort());
      assert.deepEqual(scopes,["/",roots[1-i]]);
      assert.equal(await page.evaluate(()=>localStorage.keep),"yes");
    }
    await page.close();
  }
});


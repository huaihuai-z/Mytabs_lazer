import {test} from "node:test";
import assert from "node:assert/strict";
import {preview} from "vite";
import {chromium} from "playwright";
import fs from "node:fs";
import {hash} from "./pwa.mjs";
test("production PWA caches only release resources and opens offline",async t=>{
  let redirected=false;
  const requests = [];
  const server=await preview({mode:"online",preview:{host:"127.0.0.1",port:5318,open:false},
    plugins:[{name:"sites-canonical-home",configurePreviewServer(server){
      server.middlewares.use((req,res,next)=>{
        if(req.url.startsWith("/SoundFonts/")) requests.push(req.url);
        if(req.url!=="/index.html")return next();
        redirected=true;
        res.writeHead(302,{Location:"/"});
        res.end();
      });
    }}]});
  t.after(()=>server.httpServer.close());
  const browser=await chromium.launch({channel:process.env.LIVEGP_BROWSER||"msedge"});
  t.after(()=>browser.close());
  const context=await browser.newContext({ locale: 'zh-CN' });
  let p=await context.newPage();
  p.setDefaultTimeout(14000);
  const failed=[];
  p.on("requestfailed",req=>failed.push(req.url()));
  const root=server.resolvedUrls.local[0];
  await p.goto(root);
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await p.waitForSelector("#play:enabled");
  const assets=await p.evaluate(async()=> {
    const cache=await caches.open((await caches.keys()).find(k=>k.startsWith("livegp:")));
    return (await cache.keys()).map(req=>req.url);
  });
  for(const f of ["engine/alphaTab-","LICENSE-","manifest-"]){
    const relative=assets.find(x=>x.startsWith(root+f)).slice(root.length);
    assert.ok(relative.includes(hash(fs.readFileSync("dist-online/"+relative))));
  }
  assert.ok(assets.every(url=>url.startsWith(root)&&!url.includes("TestGP")));
  const banks = fs.readdirSync("dist-online/SoundFonts").map(f=>"/SoundFonts/"+f);
  assert.deepEqual(requests.sort(),banks.sort(), "no concurrent page and worker downloads");
  assert.ok(assets.every(url=>!url.includes("/SoundFonts/")));
  assert.equal(await p.evaluate(async()=> (await (await caches.open("livegp-banks:"+location.href)).keys()).length),banks.length);
  const manifest=await p.evaluate(async()=>(await fetch(document.querySelector("link[rel=manifest]").href)).json());
  assert.deepEqual(manifest.icons.map(i=>i.sizes),["192x192","512x512"]);
  assert.equal(manifest.display,"fullscreen");
  assert.ok(redirected);
  await p.close();
  await context.setOffline(true);
  p=await context.newPage();
  p.setDefaultTimeout(14000);
  p.on("requestfailed",req=>failed.push(req.url()));
  const response=await p.goto(new URL(manifest.start_url,root).href);
  assert.ok(response.fromServiceWorker());
  await p.waitForSelector("#play:enabled");
  // Switching and restoring languages must not depend on a network request.
  await p.click('[data-page="settings"]');
  await p.selectOption("#language", "ur");
  await p.waitForFunction(()=>document.documentElement.lang==="ur");
  assert.equal(await p.getAttribute("html", "dir"), "rtl");
  await p.click("#panelClose");
  await p.goto(root+"index.html?cold=1");
  await p.waitForSelector("#play:enabled");
  await p.reload();
  await p.waitForTimeout(1200);
  assert.deepEqual(failed,[]);
  await p.waitForSelector("#play:enabled");
  assert.equal(await p.getAttribute("html", "lang"), "ur");
  await p.click('[data-page="settings"]');
  await p.selectOption("#language", "auto");
  await p.waitForFunction(()=>document.documentElement.lang==="zh-CN");
  assert.equal(await p.getAttribute("html", "lang"), "zh-CN");
  assert.equal(await p.getAttribute("html", "dir"), "ltr");
  await p.click("#panelClose");
  assert.equal(await p.innerText("#song"),"迷星叫");
  await p.selectOption("#track","1");
  await p.selectOption("#view","5");
  await p.waitForSelector('#score text[style*="16px"]');
  await p.selectOption("#track",{label:"Drumkit"});
  await p.waitForSelector("#instrument canvas:not([hidden])");
  assert.deepEqual(failed,[]);
});

test("A previous release's SF2 migrates without downloading, and only a lost piece is repaired",async t=>{
  const requests=[];
  const server=await preview({mode:"online",preview:{host:"127.0.0.1",port:5319,open:false},
    plugins:[{name:"old-cache",configurePreviewServer(server){
      server.middlewares.use((req,res,next)=>{
        if(req.url==="/prepare") return res.writeHead(200,{"Content-Type":"text/html"}).end("<title>Seed cache</title>");
        if(req.url.startsWith("/SoundFonts/")){
          requests.push(req.url);
          res.setHeader("Cache-Control","no-store");
        }
        next();
      });
    }}]});
  t.after(()=>server.httpServer.close());
  const browser=await chromium.launch({channel:process.env.LIVEGP_BROWSER||"msedge"});
  t.after(()=>browser.close());
  const p=await browser.newPage({locale:"zh-CN"});
  p.setDefaultTimeout(15000);
  const root=server.resolvedUrls.local[0];
  const parts=fs.readdirSync("dist-online/SoundFonts").map(f=>"/SoundFonts/"+f);
  await p.goto(root+"prepare");
  await p.evaluate(async parts=>{
    const scope=new URL("/",location.href).href;
    const cache=await caches.open("livegp:"+scope+":prior");
    await cache.addAll(parts);
    const other=await caches.open("livegp:"+scope+"other/:prior");
    await other.put("/other/keep",new Response("keep"));
  },parts);
  requests.length=0;
  await p.goto(root);
  await p.waitForSelector("#play:enabled");
  await p.waitForFunction(()=>navigator.serviceWorker.controller?.state==="activated");
  assert.deepEqual(requests,[]);
  assert.equal(await p.evaluate(async()=> (await caches.match("/other/keep"))?.text()),"keep");
  assert.equal(await p.evaluate(async url=>{
    const bank=await caches.open("livegp-banks:"+location.href);
    return bank.delete(url);
  },parts[0]),true);
  await p.reload();
  await p.waitForSelector("#play:enabled");
  assert.deepEqual(requests,[parts[0]]);
  await p.context().setOffline(true);
  await p.reload();
  await p.waitForSelector("#play:enabled");
  assert.equal(requests.length,1);
});


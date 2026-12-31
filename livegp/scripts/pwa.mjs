import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {bankCache} from "./bank-cache.mjs";
export const hash = data => createHash("sha256").update(data).digest("hex").slice(0,16);

function worker(files, revision, bankSizes, createBankCache) {
  const prefix = "livegp:" + self.registration.scope + ":";
  const name = prefix + revision;
  const scope = self.registration.scope;
  const urls = new Set(files.map(file => new URL(file, scope).href));
  const banks = new Map(Object.entries(bankSizes).map(([file,size]) => [new URL(file,scope).href,size]));
  const shared = createBankCache(scope);
  const index = new URL("index.html",scope).href;
  self.addEventListener("install", event => event.waitUntil((async()=>{
    const cache = await caches.open(name);
    try {
      // Sites redirects index.html to the directory. A redirected Response
      // cannot satisfy a navigation with redirect mode "manual".
      const entry = await fetch(index,{cache:"reload"});
      if (!entry.ok || ![scope,index].includes(entry.url) ||
          !(await entry.clone().text()).includes("livegp-worker")) throw Error("Invalid offline entry");
      await cache.put(index,new Response(entry.body,{headers:entry.headers}));
      const present = new Set((await cache.keys()).map(r=>r.url));
      for (const [url,size] of banks) {
        const response = await shared.part(url,size,true);
        if (!response.ok) throw Error("SoundFont download failed");
      }
      const missing = [...urls].filter(url=>url!==index && !banks.has(url) && !present.has(url));
      await cache.addAll(missing.map(url=>new Request(url,{
        // Reuse only names with a content hash. Stable paths such as the
        // music fonts still need revalidation when the build changes.
        cache:/-[a-f0-9]{16}(-\d+)?\./.test(url) ? "force-cache" : "reload"
      })));
      await self.skipWaiting();
    } catch(error) {
      await caches.delete(name);
      throw error;
    }
  })()));
  self.addEventListener("activate", event => event.waitUntil((async()=>{
    const names = await caches.keys();
    await Promise.all(names.filter(k=>k.startsWith(prefix)&&k!==name).map(k=>caches.delete(k)));
    await shared.prune(banks);
    await self.clients.claim();
  })()));
  self.addEventListener("fetch", event => {
    const req = event.request;
    if(req.method!=="GET"||req.headers.has("Range"))return;
    const url = new URL(req.url);
    if(req.mode==="navigate" && [scope,index].includes(url.origin+url.pathname)){
      event.respondWith((async()=>{
        const online=fetch(req,{cache:"no-cache"}).catch(()=>null);
        const cached=await (await caches.open(name)).match(index,{ignoreVary:true});
        const res=cached ? await Promise.race([online,new Promise(resolve=>setTimeout(()=>resolve(null),1200))]) : await online;
        if(res && (res.status<500 || !cached))return res;
        return cached || Response.error();
      })());
    }else if(banks.has(url.href)){
      event.respondWith(shared.part(url.href,banks.get(url.href)));
    }else if(urls.has(url.href)){
      // The precache and module requests can differ in Origin / fetch mode.
      // Match only URLs from this build's static allowlist.
      event.respondWith((async()=> (await (await caches.open(name)).match(req,{ignoreVary:true})) || fetch(req))());
    }
  });
}
export function writePwa(out) {
  const emit = (base,ext,data)=>{
    const file=base+"-"+hash(data)+"."+ext;
    fs.writeFileSync(path.join(out,file),data);
    return file;
  };
  const icons=[192,512].map(size=>({
    src:"./"+emit("assets/icon"+size,"png",fs.readFileSync("src/icon-"+size+".png")),
    type:"image/png",sizes:size+"x"+size
  }));
  const manifest=emit("manifest","json",JSON.stringify({
    name:"LiveGP · 乐谱同步演奏",short_name:"LiveGP",id:"./",scope:"./",start_url:"./",
    display:"fullscreen",background_color:"#faf9f6",theme_color:"#008475",icons
  }));
  const files=fs.readdirSync(out,{recursive:true}).filter(f=>fs.statSync(path.join(out,f)).isFile()).map(f=>f.split(path.sep).join("/")).sort();
  const bankSizes=Object.fromEntries(files.filter(f=>f.startsWith("SoundFonts/"))
    .map(f=>[f,fs.statSync(path.join(out,f)).size]));
  const revision=hash(worker.toString()+bankCache.toString()+files.map(f=>f+hash(fs.readFileSync(path.join(out,f)))).join("|"));
  const sw=emit("offline","js",`(${worker})(${JSON.stringify(files)},"${revision}",${JSON.stringify(bankSizes)},${bankCache});`);
  const html=path.join(out,"index.html");
  fs.writeFileSync(html,fs.readFileSync(html,"utf8").replace("</head>",
    `<link rel="manifest" href="./${manifest}"><link rel="apple-touch-icon" href="${icons[0].src}">
    <meta name="theme-color" content="#008475"><meta name="livegp-worker" content="./${sw}" data-revision="${revision}"></head>`));
}


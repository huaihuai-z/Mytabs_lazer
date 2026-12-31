import { msg } from "./i18n";
import {inToy} from "./host";
import {bankCache} from "../scripts/bank-cache.mjs";

// Compile the install and registration paths out of non-PWA releases, even on
// a preview origin where the host has not injected the Toy SDK.
declare const __pwaEnabled__: boolean;

// Only retire our two known 0.10.0 workers. The Toy shell has its own sw.js.
async function retireToyWorker(scope: string) {
  const registration = await navigator.serviceWorker.getRegistration(scope);
  if (!registration || registration.scope !== scope) return;
  const legacy = new Set(["offline-e2c0cd356485bdae.js", "offline-c6a1e12a07e12913.js"]
    .map(file => new URL(file, scope).href));
  const workers = [registration.active, registration.waiting, registration.installing];
  if (workers.some(sw => sw && legacy.has(sw.scriptURL)) &&
      workers.every(sw => !sw || legacy.has(sw.scriptURL))) {
    await registration.unregister();
  }
}
if (inToy && "serviceWorker" in navigator) {
  const scopes = new Set([new URL("./", location.href).href]);
  const root = location.pathname.match(/^\/toy\/(?:livegp|livegpbeta)\//)?.[0];
  if (root) scopes.add(new URL(root, location.origin).href);
  for (const scope of scopes) {
    void retireToyWorker(scope).catch(() => { /* Storage may be restricted in a WebView. */ });
  }
}

const manifest = __pwaEnabled__ && !inToy && document.querySelector<HTMLMetaElement>('meta[name="livegp-worker"]');
const worker = manifest && manifest.content;
function offlineSupport() {
  try {
    return __pwaEnabled__ && worker && isSecureContext && window.caches && navigator.serviceWorker;
  } catch {
    return undefined;
  }
}
const service = offlineSupport();
// On first visit, the page needs the same large, content-addressed media
// as the offline worker. Pass it to this build's cache before installation
// instead of racing a second download on the same connection.
let completeInitialLoad = () => {};
const startup = new Promise<void>(resolve => { completeInitialLoad = resolve; });
const writes = new Set<Promise<void>>();
let warming = !!(worker && service && service.controller?.scriptURL !== new URL(worker,location.href).href);
let banks: ReturnType<typeof bankCache> | undefined;
export async function fetchMedia(url: string, size?: number) {
  if (!__pwaEnabled__ || !warming || !manifest || !manifest.dataset.revision || !size) return fetch(url);
  const scope = new URL("./",location.href).href;
  if (/^\.\/SoundFonts\/[\w-]+-[a-f0-9]{16}-\d+\.bin$/.test(url)) {
    banks ??= bankCache(scope);
    return banks.part(new URL(url,scope).href,size);
  }
  const response = await fetch(url);
  if (!url.startsWith("./songs/") || !response.ok || response.redirected) return response;
  const name = "livegp:" + scope + ":" + manifest.dataset.revision;
  const task = (async () => {
    const copy = await response.clone().blob();
    if (copy.size !== size) return;
    const cache = await caches.open(name);
    await cache.put(new URL(url,scope).href, new Response(copy));
  })().catch(() => { /* The worker retries missing resources. */ });
  writes.add(task);
  task.then(() => writes.delete(task));
  return response;
}
export function initialMediaReady() {
  warming = false;
  completeInitialLoad();
}
let prompt: any;
let status = "请使用 HTTPS 或 localhost 打开发布版。";
function show(text:string) {
  status=text;
  const el=document.getElementById("offlineStatus");
  if(el) el.textContent=msg(text);
  const install=document.getElementById("installApp");
  if(install) install.hidden=!prompt;
}
export function installPanel(){
  return !__pwaEnabled__ || inToy ? "" : '<h3>'+msg("安装与离线使用")+'</h3><p id="offlineStatus">'+msg(status)+'</p>'+
    '<button id="installApp" '+(prompt?"":"hidden")+'>'+msg("安装 LiveGP")+'</button>'+
    '<small>'+msg("首次使用请联网，等到提示离线就绪后再断网。安装后若使用独立存储，请在应用内联网打开一次。清除网站数据后需重新缓存。")+'</small>';
}
export async function installApp(){
  if(!__pwaEnabled__ || !prompt)return;
  const request=prompt;
  prompt=null;
  show(status);
  try{await request.prompt()}catch{show("请通过浏览器菜单安装。")}
}
if (__pwaEnabled__ && worker && isSecureContext && !service)
  show("当前环境无法启用离线缓存，仍可在线使用。");
if(__pwaEnabled__ && worker && service){
  window.addEventListener("beforeinstallprompt",e=>{
    e.preventDefault();prompt=e;show(status);
  });
  window.addEventListener("appinstalled",()=>{prompt=null;show(status)});
  show("正在缓存乐谱、字体与音色库…");
  window.addEventListener("load",async()=>{
    try{
      await startup;
      await Promise.all(writes);
      const reg=await service.register(worker,{scope:"./"});
      const sw=reg.installing||reg.waiting||reg.active;
      if(!sw)throw Error();
      const check=()=>{
        if(sw.state==="activated")show("离线就绪，可断网重新打开 LiveGP。");
        if(sw.state==="redundant")show("离线缓存未完成，请联网后刷新重试。");
      };
      sw.addEventListener("statechange",check);
      check();
    }catch{show("当前环境无法启用离线缓存，仍可在线使用。")}
  });
}


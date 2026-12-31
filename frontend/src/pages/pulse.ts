import {reactive,watch} from "vue";
import {baseURL} from "../app.ts";
export const defaults = {zoom:1, showFps:false, orbitLimit:60, typeSearch:true, previewVolume:100, effectVolume:100};
export const prefs=reactive({...defaults});
export const status=reactive({focusTab:"",saveFailed:false, refresh:0, user:"", userKey:"", authError:false});
const key="mytabs_pulse_display";
try{
    const p=JSON.parse(localStorage.getItem(key)||"{}");
    for(const k of ["showFps","typeSearch"] as const) if(typeof p[k]==="boolean") prefs[k]=p[k];
    for(const k of ["previewVolume","effectVolume"] as const) if(Number.isFinite(p[k])&&p[k]>=0&&p[k]<=100) prefs[k]=p[k];
    if([0,30,60,120].includes(p.orbitLimit))prefs.orbitLimit=p.orbitLimit;
    if(Number.isFinite(p.zoom)&&p.zoom>=.8&&p.zoom<=1.25)prefs.zoom=p.zoom;
}catch{status.saveFailed=true}
function applyZoom(){
    const fit=Math.min(window.innerHeight/768,Math.max(.67,window.innerWidth/900));
    document.documentElement.style.setProperty("--pulse-zoom",(Math.max(.58,fit)*prefs.zoom).toFixed(5));
}
applyZoom();
window.addEventListener("resize",applyZoom);
watch(prefs,()=>{
    applyZoom();
    try{localStorage.setItem(key,JSON.stringify(prefs));status.saveFailed=false}
    catch{status.saveFailed=true}
});
export async function session(){
    const res=await fetch(baseURL+"/api/auth/get-session",{credentials:"include",cache:"no-store",signal:AbortSignal.timeout(9000)});
    if(res.status===401||res.status===403)return null;
    if(!res.ok)throw Error("无法检查登录状态");
    const data=await res.json();
    return data?.user && data?.session ? data.user:null;
}
export const playerModule=()=>import("./Tab.vue");

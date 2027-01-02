// Mytabs desktop bridge. LiveGP's player and imported score remain unchanged.
const query = new URLSearchParams(location.search);
const id=query.get("mytabs");
function number(name:string){const raw=query.get(name);const n=raw===null?NaN:Number(raw);return Number.isFinite(n)&&n>=0?n:undefined}
export const mytabs=id&&/^[A-Za-z0-9_-]{1,128}$/.test(id)?{
  id,
  track:number("track"),
  modelURL:"/api/tab/"+encodeURIComponent(id)+"/playback-model",
  tick:number("tick"),
  entry:{id:"mytabs:"+id,name:query.get("name")?.slice(0,180)||"Guitar Pro",url:"/api/tab/"+encodeURIComponent(id)+"/file?playback=1"},
  returnLibrary(track?:number){
    try{localStorage.setItem("mytabs_ss_last",id);if(Number.isInteger(track)&&track>=0)localStorage.setItem("tab-"+id+"-trackID",JSON.stringify(track));}catch{}
    location.assign("/");
  },
  returnTo(track?:number,tick?:number){
    const p=new URLSearchParams({view:"overview"});
    if(Number.isInteger(track)&&track>=0)p.set("track",String(track));
    if(Number.isFinite(tick)&&tick>=0)p.set("tick",String(Math.round(tick)));
    location.assign("/tab/"+encodeURIComponent(id)+(p.size?"?"+p:""));
  }
}:null;

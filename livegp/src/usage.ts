import { msg } from "./i18n";
import { settings,keys,get,del,temporary } from "./storage";
import { songs,getState } from "./library";

const size=(n:number)=>n>=1048576?(n/1048576).toFixed(1)+" MB":Math.ceil(n/1024)+" KB";
export async function capacity(){
  try {
    const estimate=await navigator.storage?.estimate?.();
    if(estimate?.quota && estimate.usage!=null)
      return {free:Math.max(0,estimate.quota-estimate.usage),quota:estimate.quota};
  } catch { /* Quota estimates are optional in WebViews. */ }
}
export async function storageView(root:HTMLElement,font:string,removeFont,refresh){
  root.textContent=msg("正在统计本地数据…");
  const all=new Set(await keys());
  const items=[];
  const builtIn=new Set(songs.map(x=>x.id));
  for(const k of all){
    if(typeof k!=="string") continue;
    const meta=getState("info"+k,{});
    if(k.startsWith("gp:")||k.startsWith("font:")){
      const isFont=k.startsWith("font:");
      items.push({group:isFont?"音色库":"乐谱",name:meta.name||msg("缺少索引的文件"),
        bytes:meta.size || (await get(k))?.byteLength || 0,
        remove:isFont&&font!==k?()=>removeFont(k):null, active:k===font});
    } else if(k.startsWith("backing:")){
      const id=k.slice(8),file=await get<File>(k);
      const orphan=!temporary && id.startsWith("gp:") && !all.has(id);
      items.push({group:orphan?"未关联音频":"已关联音频",name:file?.name||getState("info"+id,{}).name||msg("录音"),
        bytes:file?.size||0,remove:orphan?async()=>{
          if(temporary||(await keys()).includes(id)||builtIn.has(id))throw Error(msg("关联状态已改变，请刷新列表"));
          await del(k);
        }:null});
    } else if(k==="paper:day"||k==="paper:night"){
      items.push({group:"背景图片",name:msg(k==="paper:day"?"白天":"夜间"),bytes:(await get(k))?.file?.size||0});
    }
  }
  const records=settings.keys().filter(k=>/^(livegp$|(?:session|info)(?:gp|song|sf|font):)/.test(k));
  items.push({group:"设置与记录",name:msg("当前浏览器"),bytes:records.reduce((sum,k)=>sum+2*(k.length+(settings.getItem(k)?.length||0)),0)});
  const cap=await capacity();
  root.replaceChildren();
  function add(tag,text,parent=root){
    const node=document.createElement(tag);
    node.textContent=text;
    parent.append(node);
    return node;
  }
  add("h3",msg("个人数据约 {0}",size(items.reduce((n,v)=>n+v.bytes,0))));
  add("p",msg("内嵌音频计入乐谱。统计不含内置资源与浏览器缓存。"));
  if(temporary)add("p",msg("当前存储受限，已停用清理。请及时备份。"));
  if(cap)add("p",(cap.free<cap.quota*.1||cap.free<52428800?msg("空间较少，请先备份。")+" ":"")+msg("站点预计可用 {0} / {1}",size(cap.free),size(cap.quota)));
  for(const group of new Set(items.map(x=>x.group))){
    const rows=items.filter(x=>x.group===group);
    add("h3",msg(group)+" · "+size(rows.reduce((n,v)=>n+v.bytes,0)));
    for(const item of rows.sort((a,b)=>b.bytes-a.bytes)){
      const row=add("div","");row.className="line";
      add("b",item.name+(item.active?msg("（使用中）"):""),row).style.overflowWrap="anywhere";
      add("span",size(item.bytes),row);
      if(item.remove&&!temporary){
        const button=add("button",msg("删除"),row);
        button.onclick=async()=>{
          if(!confirm(msg("确定删除{0}「{1}」的本地副本？",msg(group),item.name)))return;
          button.disabled=true;
          try{await item.remove();if(root.isConnected)refresh();}
          catch{button.disabled=false;add("p",msg("删除未完成，请刷新后重试。"));}
        };
      }
    }
  }
}


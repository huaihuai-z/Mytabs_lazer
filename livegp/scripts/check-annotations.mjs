import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
mkdirSync('previews',{recursive:true});
const b=await chromium.launch({channel:process.env.LIVEGP_BROWSER||'msedge'});
try{
 const p=await b.newPage({viewport:{width:1800,height:1050},deviceScaleFactor:1.5});
 p.on('pageerror',e=>console.error(e.message));
 p.setDefaultTimeout(6500);
 await p.route('**/src/main.ts*',async r=>{
   const res=await r.fetch();
   await r.fulfill({response:res,body:await res.text()+`
     let annotation;
     window.pick=()=>openSong(library.find(x=>x.name.includes('忘れてやらない')));
     window.go=()=>{jump(timeline.find(t=>t.masterBar.index===31).start);vp.scrollLeft=api.boundsLookup.findMasterBarByIndex(31).realBounds.x-200};
     window.label=txt=>{annotation??=tr.staff.bars[31].voices[0].beats.find(b=>b.text?.includes('Delay off'));annotation.text=txt;render()}`});
 });
 await p.goto('http://127.0.0.1:4192');
 await p.waitForSelector('#play:enabled');
 await p.evaluate(()=>pick());
 await p.waitForSelector('#play:enabled');
 await p.selectOption('#track','2');
 await p.addStyleTag({content:'.at-cursor-beat,.at-cursor-bar{visibility:hidden}'});
 await p.waitForTimeout(650);
 for(const [id,txt] of [['en','Delay off · Overdrive'],['zh','关闭延迟 · 过载'],['ja','ディレイオフ・オーバードライブ'],['mixed','关闭延迟 · Overdrive · ソロ']]){
   if(id!=='en')await p.evaluate(t=>label(t),txt);
   await p.waitForTimeout(450);
   await p.evaluate(()=>go());
   await p.waitForTimeout(450);
   const loc=p.locator('#score text').filter({hasText:txt.split(' · ')[0]}).first();
   const box=await loc.boundingBox();
   const runs=await loc.evaluate(el=>{
     const rows=[];
     while(el?.tagName==='text' && el.style.font.includes('Georgia')){
       const {left,right}=el.getBoundingClientRect();
       rows.push({left,right,font:el.style.font,text:el.textContent});
       el=el.nextElementSibling;
     }
     return rows;
   });
   console.log(id,runs);
   await p.screenshot({path:'previews/annotation-new-'+id+'.png',clip:{x:Math.round(box.x)-70,y:Math.round(box.y)-83,width:450,height:195}});
   assert.equal(runs[0].font,id==='en'?'italic 12px Georgia, serif':'13px Georgia, serif');
   if(id==='mixed') assert.equal(runs[1].font,'italic 12px Georgia, serif');
   for(let i=1;i<runs.length;i++)assert.ok(runs[i].left>=runs[i-1].right-2);
 }
}finally{await b.close()}


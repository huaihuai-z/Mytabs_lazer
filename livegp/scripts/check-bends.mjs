import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
mkdirSync('previews',{recursive:true});
const browser=await chromium.launch({channel:process.env.LIVEGP_BROWSER||'msedge'});
try{
 const page=await browser.newPage({viewport:{width:1280,height:920}});
 page.setDefaultTimeout(6500);
 page.on('pageerror',e=>console.log(e.message));
 await page.route('**/src/main.ts*',async r=>{
   const res=await r.fetch();
   await r.fulfill({response:res,body:await res.text()+`
    window.pick=()=>openSong(library.find(x=>x.name.includes('忘れてやらない')));
    window.go=n=>{
      jump(timeline.find(t=>t.masterBar.index===n-1).start);
      const a=api.boundsLookup.findMasterBarByIndex(n-1).realBounds;
      vp.scrollLeft=a.x-22;
      return a.w;
    };`});
 });
 await page.goto('http://127.0.0.1:4192');
 await page.waitForSelector('#play:enabled');
 await page.evaluate(()=>pick());
 await page.waitForSelector('#play:enabled');
 await page.selectOption('#track','2');
 await page.selectOption('#view','1');
 await page.addStyleTag({content:'.at-cursor-beat,.at-cursor-bar{visibility:hidden}'});
 await page.waitForTimeout(650);
 for(const n of [44,47,57,115,137,143,147,8]){
   if(n===137){
     await page.selectOption('#view','3');
     await page.waitForTimeout(450);
   }
   const width=await page.evaluate(n=>go(n),n);
   await page.waitForTimeout(350);
   const box=await page.locator('#viewport').boundingBox();
   console.log(n,width);
   if(n===8){
     const x=await page.evaluate(()=>['full','(11)','1½'].map(label=>
       [...document.querySelectorAll('#score text')].filter(el=>el.textContent===label)
         .map(el=>el.getBoundingClientRect()).map(r=>r.left+r.width/2).find(x=>x>22 && x<390)));
     assert.ok(Math.abs(x[0]-x[1])<3 && x[2]>x[0]+15,JSON.stringify(x));
   }
   if(n===137){
     const gap=await page.evaluate(()=>{
       const labels=[...document.querySelectorAll('#score text')].filter(el=>el.textContent==='12')
         .map(el=>el.getBoundingClientRect()).filter(r=>r.left>22 && r.left<100).sort((a,b)=>a.left-b.left);
       return labels[1].left-labels[0].right;
     });
     assert.ok(gap>=5,'Grace fret clearance: '+gap);
   }
   if(n>=137||n===8){box.y+=box.height/2-115;box.height=230;}
   if (n===47) {
     assert.ok(await page.locator('#score text').filter({hasText:'(19)'}).count());
     const styles=await page.locator('#score text').evaluateAll(nodes=>nodes.filter(n=>n.textContent==='12').map(n=>n.style.font));
     for(const size of [11,15])assert.ok(styles.some(f=>f.includes(size+'px')&&f.includes('LiveGP DIN')),JSON.stringify(styles));
   }
   if(n===147){
     for(let i=147;i<=152;i++){
       const labels=page.locator('#score text').filter({hasText:new RegExp('^'+i+'$')});
       assert.equal(await labels.count(),1,'Bar number '+i);
     }
   }
   await page.screenshot({path:'previews/bend'+n+'.png',clip:{...box,width:n===115||n===147?960:n===47||n===137?720:420}});
   if(n===143)assert.ok(await page.locator('#score text').filter({hasText:/^X$/}).count());
 }
}finally{await browser.close()}


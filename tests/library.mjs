import assert from "node:assert/strict";
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import library from "../desktop/library.js";
const base = mkdtempSync(join(tmpdir(),"lazer-"));
const target = join(base,"Mytabs-lazer","data","tabs");
function add(name,id,content,extra={}) {
    const dir=join(base,name,"data","tabs",id);
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,"config.json"),JSON.stringify({tab:{id,filename:"tab.gp",...extra},audio:[],youtube:[]}));
    writeFileSync(join(dir,"tab.gp"),content);
    return dir;
}
try {
    add("mytabs","1","A");
    add("mytabs","deleted","old");
    const second=add("MyTabs Pulse","1","B");
    add("MyTabs Pulse","3","A");
    add("MyTabs Pulse","4","A",{ratingSource:"manual",difficulty:6});
    const dirs=library.sources(base);
    assert.equal(dirs.length,2);
    await assert.rejects(library.merge(dirs,target,()=>{throw Error("interrupted")}),/interrupted/);
    assert(!existsSync(target));
    assert.deepEqual(await library.merge(dirs,target),{count:3,duplicates:1});
    assert.equal(JSON.parse(readFileSync(join(target,"2","config.json"))).tab.id,"2");
    assert.equal(JSON.parse(readFileSync(join(second,"config.json"))).tab.id,"1");
    assert.equal(readFileSync(join(target,"2","tab.gp"),"utf8"),"B");
    assert(!existsSync(join(target,"deleted")));
    await assert.rejects(library.merge(dirs,target));
    console.log("PASS library migration, deduplication, manual ratings, ID collision, rollback");
} finally {rmSync(base,{recursive:true,force:true})}

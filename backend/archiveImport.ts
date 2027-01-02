import {createHash} from "node:crypto";
import {createTab, readScoreMetadata, getAllTabs, getTabFullFilePath} from "./tab.ts";
import {supportedFormatList} from "./common.ts";
import {archiveLimits, extractScoreEntry, readScoreArchive} from "./scoreArchive.mjs";
import type {TabInfo} from "./zod.ts";

type Candidate={id:string;title:string;artist:string;path?:string;hash?:string};
type Archive=Awaited<ReturnType<typeof readScoreArchive>>;

export async function readArchiveUpload(request:Request){
    const length=request.headers.get("content-length");
    if(length&&Number(length)>archiveLimits.archiveBytes)throw Error("ZIP 超过 500 MB");
    if(!request.body)throw Error("没有收到压缩包");
    const reader=request.body.getReader(),chunks:BlobPart[]=[];
    let size=0;
    try{
        for(;;){
            const {done,value}=await reader.read();
            if(done)break;
            size+=value.byteLength;
            if(size>archiveLimits.archiveBytes)throw Error("ZIP 超过 500 MB");
            chunks.push(value.slice() as Uint8Array<ArrayBuffer>);
        }
    }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
    const blob=new Blob(chunks,{type:"application/zip"});
    return {blob,archive:await readScoreArchive(blob,supportedFormatList)};
}

async function existingFileIndex(){
    const candidates=new Map<number,Candidate[]>(),tabs=await getAllTabs();
    // Index sizes only. Hash a source file only if its size matches a selected
    // score; reuse the resulting hash throughout the archive.
    const visit=async(tab:TabInfo)=>{
        if(!/^[a-z0-9_-]+$/i.test(tab.id)||!/^tab(?:-reimport-[a-f0-9-]+)?\.[a-z0-9]+$/i.test(tab.filename))return;
        const file=getTabFullFilePath(tab);
        try{
            const info=await Deno.lstat(file);
            if(!info.isFile||info.isSymlink||info.size>archiveLimits.scoreBytes)return;
            const list=candidates.get(info.size)||[];
            list.push({id:tab.id,title:tab.title,artist:tab.artist,path:file});
            candidates.set(info.size,list);
        }catch{/* missing file: not a duplicate candidate */}
    };
    for(let i=0;i<tabs.length;i+=64)await Promise.all(tabs.slice(i,i+64).map(visit));
    return candidates;
}
async function hashFile(file:string){
    const hash=createHash("sha256");
    const handle=await Deno.open(file,{read:true});
    for await(const chunk of handle.readable)hash.update(chunk);
    return hash.digest("hex");
}
const digest=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");

export async function* importArchiveScores(blob:Blob,archive:Archive,stop:()=>boolean){
    const total=archive.entries.length, ignored=archive.ignored;
    if(!total)throw Error("ZIP 中未找到支持的谱面文件");
    let added=0,skipped=0,failed=0,done=0;
    yield {type:"start",total,ignored};
    const index=await existingFileIndex();
    for(const entry of archive.entries){
        if(stop())return;
        yield {type:"reading",name:entry.name,done,total};
        let item:Record<string,unknown>={name:entry.name};
        try{
            const bytes=await extractScoreEntry(blob,entry);
            if(stop())return;
            const hash=digest(bytes),list=index.get(bytes.length)||[];
            let duplicate:Candidate|undefined;
            for(const c of list){
                if(!c.hash&&c.path){
                    try{c.hash=await hashFile(c.path)}catch{continue}
                }
                if(c.hash===hash){duplicate=c;break}
            }
            if(duplicate){
                skipped++;
                item={...item,state:"skipped",id:duplicate.id,title:duplicate.title,artist:duplicate.artist};
            }else{
                // Parse before writing; corrupt GP files never become library rows.
                let parsed;
                try{parsed=readScoreMetadata(bytes,entry.base)}catch{throw Error("无法解析谱面，文件可能损坏或不兼容")}
                const {title,artist,decoded}=parsed;
                if(stop())return;
                const id=await createTab(bytes,entry.ext,title,artist,entry.base,decoded);
                list.push({id,title,artist,hash});index.set(bytes.length,list);
                added++;
                item={...item,state:"added",id,title,artist};
            }
        }catch(e){
            failed++;
            item={...item,state:"failed",error:e instanceof Error?e.message:"导入失败"};
        }
        done++;
        yield {type:"item",item,done,total,added,skipped,failed};
    }
    if(!stop())yield {type:"done",total,done,ignored,added,skipped,failed};
}

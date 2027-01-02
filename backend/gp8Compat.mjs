// GP7/8 is a ZIP containing score.gpif. Keep original files on disk;
// repair only the in-memory reader view when a producer uses a nonstandard
// XML encoding, entry name, or ZIP local-header layout.
import {inflateRawSync} from "node:zlib";
import {crc32} from "./scoreArchive.mjs";
const MAX_XML=32*1024*1024, MAX_ARCHIVE=512*1024*1024;
const enc=new TextEncoder(), utf8=new TextDecoder("utf-8",{fatal:true});
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
function readDirectory(bytes){
    if(bytes.length<22||view(bytes).getUint32(0,true)!==0x04034b50)return null;
    const v=view(bytes),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
    let end=-1;
    for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--){
        if(u32(p)===0x06054b50&&p+22+u16(p+20)===bytes.length){end=p;break}
    }
    if(end<0)return null;
    const count=u16(end+10),start=u32(end+16),size=u32(end+12);
    if(u16(end+4)||u16(end+6)||u16(end+8)!==count||count>20000||start+size>end)return null;
    const entries=[];
    let p=start;
    for(let i=0;i<count;i++){
        if(p+46>end||u32(p)!==0x02014b50)return null;
        const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),packed=u32(p+20),length=u32(p+24),nl=u16(p+28),xl=u16(p+30),cl=u16(p+32),local=u32(p+42);
        if(!nl||p+46+nl+xl+cl>start+size||local+30>start||u32(local)!==0x04034b50||u16(p+34)||u16(local+8)!==method||u16(local+6)!==flags)return null;
        const name=bytes.subarray(p+46,p+46+nl),ln=u16(local+26),lx=u16(local+28),dataStart=local+30+ln+lx;
        if(ln!==nl||dataStart+packed>start||!name.every((x,j)=>x===bytes[local+30+j]))return null;
        let decoded;try{decoded=utf8.decode(name)}catch{decoded=new TextDecoder("windows-1252").decode(name)}
        entries.push({name,decoded,flags,method,crc,packed,length,data:bytes.subarray(dataStart,dataStart+packed)});
        p+=46+nl+xl+cl;
    }
    return p===start+size?entries:null;
}
function readXml(entry){
    if(entry.flags&0x41||entry.length>MAX_XML||entry.length<1||entry.packed>MAX_XML)return null;
    let raw;
    if(entry.method===0)raw=entry.data;
    else if(entry.method===8)raw=inflateRawSync(entry.data,{maxOutputLength:MAX_XML});
    else return null;
    if(raw.length!==entry.length||crc32(raw)!==entry.crc)return null;
    let encoding="utf-8";
    if(raw[0]===0xff&&raw[1]===0xfe||raw[0]===60&&raw[1]===0)encoding="utf-16le";
    else if(raw[0]===0xfe&&raw[1]===0xff||raw[0]===0&&raw[1]===60)encoding="utf-16be";
    else {
        const head=new TextDecoder("windows-1252").decode(raw.subarray(0,256));
        const declared=head.match(/^\s*(?:\u00ef\u00bb\u00bf)?<\?xml\b[^>]*\bencoding\s*=\s*["']([^"']+)["']/i)?.[1];
        // A UTF-8 BOM is authoritative. For a legacy declaration use a strict
        // decoder, never guess a local codepage for otherwise valid UTF-8.
        if(declared&&!(raw[0]===0xef&&raw[1]===0xbb&&raw[2]===0xbf))encoding=declared.toLowerCase();
    }
    const xml=new TextDecoder(encoding,{fatal:true}).decode(raw);
    if(!/<GPIF(?:\s|>)/.test(xml.slice(0,2048)))return null;
    return {xml,encoding:new TextDecoder(encoding).encoding};
}
// Rebuild standard local headers from the checked central directory. Copy
// every non-GPIF compressed payload verbatim, including GP8 backing audio.
function rebuild(entries,score,xml){
    const chunks=[],directory=[];let offset=0,total=0;
    for(const e of entries){
        if(e.flags&0x41||![0,8].includes(e.method)||e.length>MAX_ARCHIVE||e.packed>MAX_ARCHIVE)throw Error("Unsupported GP archive entry");
        const isScore=e===score,name=isScore?enc.encode("Content/score.gpif"):e.name;
        const data=isScore?enc.encode(xml.replace(/^(\s*<\?xml\b[^>]*?\bencoding\s*=\s*)["'][^"']+["']/i,'$1"utf-8"')):e.data;
        const method=isScore?0:e.method,crc=isScore?crc32(data):e.crc,length=isScore?data.length:e.length;
        const flags=isScore?0x800:e.flags&~8;
        const h=new Uint8Array(30),v=view(h),c=new Uint8Array(46),cv=view(c);
        v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,flags,true);v.setUint16(8,method,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,length,true);v.setUint16(26,name.length,true);
        cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,flags,true);cv.setUint16(10,method,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
        chunks.push(h,name,data);directory.push(c,name);offset+=h.length+name.length+data.length;total+=length;
        if(offset>MAX_ARCHIVE||total>MAX_ARCHIVE)throw Error("GP archive exceeds compatibility limit");
    }
    const size=directory.reduce((n,b)=>n+b.length,0),end=new Uint8Array(22),ev=view(end);
    ev.setUint32(0,0x06054b50,true);ev.setUint16(8,entries.length,true);ev.setUint16(10,entries.length,true);ev.setUint32(12,size,true);ev.setUint32(16,offset,true);
    const out=new Uint8Array(offset+size+22);let p=0;for(const part of [...chunks,...directory,end]){out.set(part,p);p+=part.length}return out;
}
export function prepareGp8(bytes,force=false){
    const entries=readDirectory(bytes);
    if(!entries)return {bytes};
    const candidates=entries.filter(e=>/(?:^|[\\/])score\.gpif$/i.test(e.decoded));
    if(candidates.length!==1)return {bytes};
    const entry=candidates[0];
    const parsed=readXml(entry);
    if(!parsed)return {bytes};
    const normalize=force||parsed.encoding!=="utf-8"||entry.decoded.split("/").at(-1)!=="score.gpif";
    return {bytes:normalize?rebuild(entries,entry,parsed.xml):bytes,xml:parsed.xml,normalized:normalize};
}
// A score can omit Artist while supplying Music or WordsAndMusic. Never
// confuse the tab transcriber with the performer. Use filename only when the
// convention is clear, and never replace an explicit title by a guess.
function clean(value){return typeof value==="string"?value.replace(/\u0000/g,"").trim().slice(0,512):""}
export function scoreMetadata(score,filename){
    const base=clean(String(filename).split(/[\\/]/).at(-1)?.replace(/\.[^.]+$/,"")||"");
    const split=base.match(/^(.+?)\s+-\s+(.+)$/);
    const title=clean(score.title),artist=clean(score.artist),composer=clean(score.music);
    const filenameArtist=split&&(!title||clean(split[2]).toLowerCase()===title.toLowerCase())?clean(split[1]):"";
    return {title:title||(split?clean(split[2]):base)||"\u672a\u547d\u540d\u8c31\u9762",artist:artist||composer||filenameArtist};
}

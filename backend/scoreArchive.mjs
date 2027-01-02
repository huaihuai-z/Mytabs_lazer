// Ordinary ZIP archives of scores. Read entries in memory without extracting
// archive paths onto disk. The central directory is authoritative for sizes.
export const archiveLimits=Object.freeze({
    archiveBytes:500*1024*1024,
    scoreBytes:128*1024*1024,
    totalBytes:1024*1024*1024,
    entries:20000,
    scores:1000,
    directoryBytes:32*1024*1024
});

const table=new Uint32Array(256);
for(let i=0;i<256;i++){
    let n=i;
    for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0);
    table[i]=n>>>0;
}
function crcUpdate(crc,bytes){
    for(const n of bytes)crc=table[(crc^n)&255]^(crc>>>8);
    return crc>>>0;
}
export function crc32(bytes){return (crcUpdate(0xffffffff,bytes)^0xffffffff)>>>0}
const invalid=()=>Error("ZIP 目录损坏或文件不完整");
const utf8=new TextDecoder("utf-8",{fatal:true});
function decodeName(raw,flags,extra){
    // Info-ZIP Unicode Path extra field (0x7075) is usable only if its CRC
    // verifies the original filename. Otherwise prefer UTF-8 and legacy GBK.
    for(let p=0;p+4<=extra.length;){
        const v=new DataView(extra.buffer,extra.byteOffset+p);
        const tag=v.getUint16(0,true),len=v.getUint16(2,true);
        if(p+4+len>extra.length)break;
        if(tag===0x7075&&len>=5&&v.getUint8(4)===1&&v.getUint32(5,true)===crc32(raw)){
            try{return utf8.decode(extra.subarray(p+9,p+4+len))}catch{}
        }
        p+=4+len;
    }
    try{return utf8.decode(raw)}catch{
        if(flags&0x800)throw Error("ZIP 文件名不是有效 UTF-8");
        try{return new TextDecoder("gb18030",{fatal:true}).decode(raw)}catch{return new TextDecoder("windows-1252").decode(raw)}
    }
}
async function view(blob,start,end){
    if(start<0||end<start||end>blob.size)throw invalid();
    return new DataView(await blob.slice(start,end).arrayBuffer());
}
function safePath(name){
    return name&&!/[\u0000-\u001f\u007f]/.test(name)&&!name.startsWith("/")&&!/^[a-z]:/i.test(name)&&!name.split("/").some(p=>p===".."||p.includes(":"));
}
export async function readScoreArchive(blob,formats,limits=archiveLimits){
    if(blob.size>limits.archiveBytes)throw Error("ZIP 超过 500 MB");
    if(blob.size<22)throw Error("不是有效的 ZIP 文件");
    const tailStart=Math.max(0,blob.size-65557),tail=await view(blob,tailStart,blob.size);
    let eocd=-1;
    for(let p=tail.byteLength-22;p>=0;p--){
        if(tail.getUint32(p,true)===0x06054b50&&p+22+tail.getUint16(p+20,true)===tail.byteLength){eocd=p;break}
    }
    if(eocd<0)throw Error("无法读取 ZIP 目录（压缩包可能损坏）");
    const count=tail.getUint16(eocd+10,true),diskCount=tail.getUint16(eocd+8,true);
    const size=tail.getUint32(eocd+12,true),offset=tail.getUint32(eocd+16,true);
    if(count===0xffff||size===0xffffffff||offset===0xffffffff)throw Error("暂不支持 ZIP64 压缩包");
    if(tail.getUint16(eocd+4,true)||tail.getUint16(eocd+6,true)||diskCount!==count)throw Error("暂不支持分卷 ZIP");
    if(count>limits.entries||size>limits.directoryBytes)throw Error("ZIP 目录条目过多或过大");
    if(offset+size>tailStart+eocd)throw invalid();
    const cd=await view(blob,offset,offset+size),exts=new Set(formats);
    let p=0,ignored=0,total=0;const entries=[];
    for(let k=0;k<count;k++){
        if(p+46>cd.byteLength||cd.getUint32(p,true)!==0x02014b50)throw invalid();
        const flags=cd.getUint16(p+8,true),method=cd.getUint16(p+10,true),crc=cd.getUint32(p+16,true),
            compressed=cd.getUint32(p+20,true),uncompressed=cd.getUint32(p+24,true),
            nameLength=cd.getUint16(p+28,true),extraLength=cd.getUint16(p+30,true),commentLength=cd.getUint16(p+32,true),
            localOffset=cd.getUint32(p+42,true),disk=cd.getUint16(p+34,true),madeBy=cd.getUint16(p+4,true),
            attrs=cd.getUint32(p+38,true);
        const end=p+46+nameLength+extraLength+commentLength;
        if(!nameLength||end>cd.byteLength)throw invalid();
        const raw=new Uint8Array(cd.buffer,cd.byteOffset+p+46,nameLength);
        const extra=new Uint8Array(cd.buffer,cd.byteOffset+p+46+nameLength,extraLength);
        let name,decodeError="";
        try{name=decodeName(raw,flags,extra).replaceAll("\\","/")}catch(e){name=new TextDecoder().decode(raw).replaceAll("\\","/");decodeError=e.message}
        p=end;
        if(name.endsWith("/")||(attrs&16)||name.split("/").includes("__MACOSX")||name.split("/").at(-1).startsWith("._"))continue;
        const base=name.split("/").at(-1),ext=base.includes(".")?base.split(".").at(-1).toLowerCase():"";
        if(!exts.has(ext)){ignored++;continue}
        if(entries.length>=limits.scores)throw Error("一次 ZIP 最多包含 1000 份谱面，请分包导入");
        let error=decodeError;
        if(!safePath(name))error="不安全的 ZIP 路径";
        else if((madeBy>>>8)===3&&((attrs>>>16)&0xf000)===0xa000)error="不支持符号链接";
        else if(flags&0x41)error="谱面已加密，需先解密压缩包";
        else if(disk||[compressed,uncompressed,localOffset].includes(0xffffffff))error="不支持分卷或 ZIP64 条目";
        else if(method!==0&&method!==8)error="不支持此 ZIP 压缩方式";
        else if(!uncompressed)error="谱面文件为空";
        else if(uncompressed>limits.scoreBytes)error="单份压缩谱面超过 128 MB";
        else if(localOffset+30>offset||compressed>offset-localOffset-30)error="ZIP 条目位置越界";
        else if(method===0&&compressed!==uncompressed)error="ZIP 存储长度不一致";
        if(!error){
            total+=uncompressed;
            if(total>limits.totalBytes)throw Error("ZIP 内谱面展开后超过 1 GB，请分包导入");
        }
        entries.push({name:name.slice(0,500),base:base.replace(/[\u0000-\u001f\u007f]/g,"_").slice(-255),ext,flags,method,crc,compressed,uncompressed,offset:localOffset,dirOffset:offset,rawName:raw,error});
    }
    if(p!==cd.byteLength)throw invalid();
    return {entries,ignored};
}
export async function extractScoreEntry(blob,e,limits=archiveLimits){
    if(e.error)throw Error(e.error);
    if(e.uncompressed>limits.scoreBytes||e.uncompressed<=0)throw Error("ZIP 谱面大小无效");
    const header=await view(blob,e.offset,e.offset+30);
    if(header.getUint32(0,true)!==0x04034b50||header.getUint16(6,true)!==e.flags||header.getUint16(8,true)!==e.method)throw Error("ZIP 本地条目头损坏");
    const nameLength=header.getUint16(26,true),extraLength=header.getUint16(28,true);
    const start=e.offset+30+nameLength+extraLength,end=start+e.compressed;
    if(end>e.dirOffset||end>blob.size)throw Error("ZIP 条目数据越界");
    const localName=new Uint8Array(await blob.slice(e.offset+30,e.offset+30+nameLength).arrayBuffer());
    if(localName.length!==e.rawName.length||localName.some((n,i)=>n!==e.rawName[i]))throw Error("ZIP 条目文件名不一致");
    // Size bound applies to decompressed output, not only to the directory.
    const bytes=new Uint8Array(e.uncompressed);let used=0,crc=0xffffffff;
    let stream=blob.slice(start,end).stream();
    if(e.method===8)stream=stream.pipeThrough(new DecompressionStream("deflate-raw"));
    const reader=stream.getReader();
    try{
        for(;;){
            const {done,value}=await reader.read();
            if(done)break;
            if(used+value.length>bytes.length)throw Error("ZIP 展开长度超过声明值");
            bytes.set(value,used);used+=value.length;crc=crcUpdate(crc,value);
        }
    }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
    if(used!==bytes.length||((crc^0xffffffff)>>>0)!==e.crc)throw Error("ZIP 谱面长度或 CRC 校验失败");
    return bytes;
}

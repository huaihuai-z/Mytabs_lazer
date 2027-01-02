"use strict";
const fs=require("node:fs");
const fsp=require("node:fs/promises");
const path=require("node:path");
const os=require("node:os");
const crypto=require("node:crypto");
const {pipeline}=require("node:stream/promises");
const REPO="huaihuai-z/Mytabs_lazer";
const API="https://api.github.com/repos/"+REPO+"/releases/latest";
const HOSTS=new Set(["api.github.com","github.com","release-assets.githubusercontent.com","objects.githubusercontent.com"]);
const MAX_SETUP=1024*1024*1024;
function versionParts(value){
    if(typeof value!=="string"||!/^v?\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value))throw Error("Invalid release version");
    return value.replace(/^v/,"").split(".").map(Number);
}
function isNewer(candidate,current){
    const a=versionParts(candidate),b=versionParts(current);
    for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];
    return false;
}
function officialAsset(asset,tag){
    const url=new URL(asset.browser_download_url);
    if(url.protocol!=="https:"||url.hostname!=="github.com"||url.username||url.password||url.port||
        url.pathname!=="/"+REPO+"/releases/download/"+tag+"/"+encodeURIComponent(asset.name).replace(/%2E/g,"."))
        throw Error("Unexpected release asset URL");
    return url.toString();
}
function selectRelease(release,current){
    if(release.draft||release.prerelease)throw Error("Not a stable release");
    const version=versionParts(release.tag_name).join(".");
    if(!isNewer(version,current))return {available:false,version};
    const assets=Array.isArray(release.assets)?release.assets:[];
    const setup=assets.find(a=>/^Mytabs[ ._-]Lazer\.exe$/i.test(a.name));
    const checksum=setup&&assets.find(a=>a.name===setup.name+".sha256"||/^Mytabs[ ._-]Lazer\.exe\.sha256$/i.test(a.name));
    if(!setup||!checksum||!Number.isSafeInteger(setup.size)||setup.size<1||setup.size>MAX_SETUP)throw Error("Verified installer assets missing");
    const tag=release.tag_name;
    return {available:true,version,setupUrl:officialAsset(setup,tag),checksumUrl:officialAsset(checksum,tag),size:setup.size,
        digest:typeof setup.digest==="string"&&/^sha256:[a-f0-9]{64}$/i.test(setup.digest)?setup.digest.slice(7).toLowerCase():null};
}
async function getResponse(url,signal){
    for(let i=0;i<8;i++){
        const u=new URL(url);
        if(u.protocol!=="https:"||!HOSTS.has(u.hostname)||u.username||u.password||u.port)throw Error("Untrusted update host");
        const response=await fetch(u,{redirect:"manual",headers:{"User-Agent":"Mytabs-Lazer-Updater","Accept":u.hostname==="api.github.com"?"application/vnd.github+json":"application/octet-stream"},signal});
        if([301,302,303,307,308].includes(response.status)){
            const location=response.headers.get("location");await response.body?.cancel();
            if(!location)throw Error("Missing redirect");
            url=new URL(location,u).toString();continue;
        }
        if(!response.ok||!response.body)throw Error("Update HTTP "+response.status);
        return response;
    }
    throw Error("Too many update redirects");
}
async function readLimited(response,limit){
    const chunks=[];let total=0;
    for await(const chunk of response.body){
        total+=chunk.length;if(total>limit)throw Error("Update response too large");
        chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString("utf8");
}
async function check(current){
    const response=await getResponse(API,AbortSignal.timeout(30000));
    return selectRelease(JSON.parse(await readLimited(response,1024*1024)),current);
}
function expectedChecksum(text,digest){
    const match=/^([a-f0-9]{64})(?:\s+[^\r\n]*)?\s*$/i.exec(text.trim());
    if(!match||digest&&digest!==match[1].toLowerCase())throw Error("Invalid release checksum");
    return match[1].toLowerCase();
}
async function download(release,onProgress=()=>{}){
    if(!release.available)throw Error("No update available");
    const expected=expectedChecksum(await readLimited(await getResponse(release.checksumUrl,AbortSignal.timeout(30000)),8192),release.digest);
    const folder=await fsp.mkdtemp(path.join(os.tmpdir(),"Mytabs-update-"));
    const setup=path.join(folder,"Mytabs Lazer.exe");
    try{
        const response=await getResponse(release.setupUrl,AbortSignal.timeout(15*60*1000));
        let loaded=0,last=-1;const hash=crypto.createHash("sha256");
        async function* verifiedStream(){
            for await(const chunk of response.body){
                loaded+=chunk.length;
                if(loaded>release.size||loaded>MAX_SETUP)throw Error("Unexpected installer size");
                hash.update(chunk);
                const percent=Math.min(99,Math.floor(loaded/release.size*100));
                if(percent!==last){last=percent;onProgress(percent)}
                yield chunk;
            }
        }
        await pipeline(verifiedStream(),fs.createWriteStream(setup,{flags:"wx"}));
        if(loaded!==release.size||hash.digest("hex")!==expected)throw Error("Installer checksum mismatch");
        onProgress(100);
        return setup;
    }catch(error){
        await fsp.unlink(setup).catch(()=>{});await fsp.rmdir(folder).catch(()=>{});
        throw error;
    }
}
module.exports={check,download,selectRelease,isNewer,expectedChecksum};

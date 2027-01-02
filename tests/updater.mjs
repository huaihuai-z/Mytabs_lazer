import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {readFile,unlink,rmdir} from "node:fs/promises";
import {dirname} from "node:path";
const {selectRelease,isNewer,expectedChecksum,download}=createRequire(import.meta.url)("../desktop/updater.js");
const bytes=Buffer.from("synthetic installer fixture - never executable");
const sha=createHash("sha256").update(bytes).digest("hex");
const root="https://github.com/huaihuai-z/Mytabs_lazer/releases/download/v0.72.0/";
const release={draft:false,prerelease:false,tag_name:"v0.72.0",assets:[
  {name:"Mytabs.Lazer.exe",size:bytes.length,digest:"sha256:"+sha,browser_download_url:root+"Mytabs.Lazer.exe"},
  {name:"Mytabs.Lazer.exe.sha256",size:90,browser_download_url:root+"Mytabs.Lazer.exe.sha256"}
]};
assert(isNewer("0.71.10","0.71.2"));
assert(!isNewer("0.71.0","0.71.2"));
assert(!selectRelease(release,"0.72.0").available);
assert.throws(()=>selectRelease({...release,prerelease:true},"0.71.2"));
assert.throws(()=>selectRelease({...release,assets:[{...release.assets[0],browser_download_url:"https://example.com/x"},release.assets[1]]},"0.71.2"));
assert.throws(()=>expectedChecksum("bad",sha));
assert.throws(()=>expectedChecksum("f".repeat(64),sha));
const candidate=selectRelease(release,"0.71.2");
assert(candidate.available);
const original=globalThis.fetch;
try{
  globalThis.fetch=async url=>new Response(String(url).endsWith(".sha256")?sha+"  Mytabs Lazer.exe\n":bytes);
  const progress=[];
  const file=await download(candidate,value=>progress.push(value));
  assert.deepEqual(await readFile(file),bytes);assert.equal(progress.at(-1),100);
  await unlink(file);await rmdir(dirname(file));
  globalThis.fetch=async url=>new Response(String(url).endsWith(".sha256")?sha:"tampered");
  await assert.rejects(download(candidate),/checksum|size/);
  globalThis.fetch=async()=>new Response(null,{status:302,headers:{location:"https://example.com/setup.exe"}});
  await assert.rejects(download(candidate),/Untrusted/);
}finally{globalThis.fetch=original}
console.log("PASS: stable update, version ordering, official assets, download, checksum, untrusted redirect and tampering");

import assert from "node:assert/strict";
import {archiveLimits,readScoreArchive,extractScoreEntry} from "../backend/scoreArchive.mjs";
import {makeZip} from "./zip-fixture.mjs";
const payload=Buffer.from("original test bytes");
const formats=["gp","gp3","gp4","gp5","gpx","musicxml","capx"];
const zip=makeZip([
 {name:"曲库/乐队/示例.GP5",bytes:payload,method:0},
 {name:"other/nested/song.gpx",bytes:payload,descriptor:true},
 {name:"scores/example.gp",bytes:payload},
 {name:"__MACOSX/._example.gp",bytes:payload},
 {name:"readme.txt",bytes:"ignored"},
 {name:"../escape.gp",bytes:payload},
 {name:"C:/escape.gp",bytes:payload},
 {name:"badcrc.gp",bytes:payload,crc:0},
 {name:"encrypted.gp",bytes:payload,flags:0x801},
 {name:"link.gp",bytes:payload,attrs:0xa0000000},
 {name:"wrong-size.gp",bytes:payload,declared:1},
 {name:"unknown.gp",bytes:payload,method:99}
]);
const blob=new Blob([zip]),parsed=await readScoreArchive(blob,formats);
assert.equal(parsed.entries.length,10);assert.equal(parsed.ignored,1);
assert.equal(parsed.entries[0].base,"示例.GP5");
for(const e of parsed.entries.slice(0,3))assert.deepEqual(Buffer.from(await extractScoreEntry(blob,e)),payload);
for(const e of parsed.entries.slice(3))await assert.rejects(extractScoreEntry(blob,e),Error,e.name);
await assert.rejects(readScoreArchive(new Blob([zip.subarray(0,zip.length-3)]),formats),/ZIP/);
await assert.rejects(readScoreArchive(blob,formats,{...archiveLimits,scores:1}),/1000/);
await assert.rejects(readScoreArchive(blob,formats,{...archiveLimits,totalBytes:1}),/1 GB/);
const oldZip=makeZip([{name:Buffer.from([0xd6,0xd0,0xce,0xc4,0x2e,0x67,0x70]),flags:0,bytes:payload}]);
const old=await readScoreArchive(new Blob([oldZip]),formats);
assert.equal(old.entries[0].base,"中文.gp");
console.log("PASS ordinary ZIP: nested paths, Unicode and legacy names, store/deflate, descriptor, CRC, encrypted, traversal, symlink and expansion limits");

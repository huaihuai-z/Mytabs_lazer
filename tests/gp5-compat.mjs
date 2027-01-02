import assert from 'node:assert/strict';
import {skipGpEmptyVoice} from '../livegp/scripts/gp5-empty-voice.mjs';
import {isUtf8GP,recoverUtf8Mojibake} from '../backend/gpEncoding.mjs';
function reader(bytes){return {position:0,readByte(){return this.position<bytes.length?bytes[this.position++]:-1}}}
// Original synthetic GP5 beat records, not excerpts of a copyrighted score.
// Flag 68 = empty voice with an annotation; the annotation length is variable.
const annotation=Buffer.from('Original exercise');
const text=[annotation.length+1,0,0,0,annotation.length,...annotation];
const plain=[64,0,0,0,0,0];
const annotated=[68,0,0,...text,0,0,0];
const secondary=[68,0,0,...text,0,0,8,1];
for(const bytes of [plain,annotated,secondary]){
    const r=reader([...bytes,42]);assert.equal(skipGpEmptyVoice(r,510),true);assert.equal(r.position,bytes.length);assert.equal(r.readByte(),42);
}
for(const bytes of [[64,2,0,0,0,0],[96,0,0,0,0,0],[64,0,0,1,0,0],[68,0,0,1,0],[68,0,0,...text,0,0,8]]){
    const r=reader(bytes);assert.equal(skipGpEmptyVoice(r,510),false);assert.equal(r.position,0);
}
const gp4=reader([64,0,0,0,99]);assert.equal(skipGpEmptyVoice(gp4,406),true);assert.equal(gp4.readByte(),99);
function metadataHeader(major,fields){
    const header=Buffer.alloc(31);const version=`FICHIER GUITAR PRO v${major}.10`;header[0]=version.length;header.write(version,1,'ascii');
    const n=major===5?9:8;
    return Buffer.concat([header,...Array.from({length:n},(_,i)=>{const bytes=Buffer.from(fields[i]||'');const len=Buffer.alloc(5);len.writeUInt32LE(bytes.length+1);len[4]=bytes.length;return Buffer.concat([len,bytes])})]);
}
const title='\u5409\u4ed6\u30fb\u00c9tude';
assert(isUtf8GP(metadataHeader(5,[title])));
assert(isUtf8GP(metadataHeader(5,['ASCII','','','','','\u4f5c\u66f2\u8005']))); // Music field
assert(!isUtf8GP(metadataHeader(5,[title,'',Buffer.from([0xe9])]))); // mixed codepages, do not guess
assert(!isUtf8GP(metadataHeader(4,['Western',Buffer.from([0xe9])])));
assert(!isUtf8GP(metadataHeader(5,['ASCII']).subarray(0,40)));
const garbled=new TextDecoder('windows-1252').decode(Buffer.from(title));
assert.equal(recoverUtf8Mojibake(garbled),title);
assert.equal(recoverUtf8Mojibake(Buffer.from(title).toString('latin1')),title);
assert.equal(recoverUtf8Mojibake('Beyonc\u00e9'),null);
assert.equal(recoverUtf8Mojibake(title),null);
console.log('PASS GP5: annotated empty voice, optional beam byte, rollback, all metadata fields and reversible mojibake');

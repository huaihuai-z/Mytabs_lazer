import assert from "node:assert/strict";
import {Settings, importer, exporter, model} from "../backend/alphaTab.core.mjs";
import {prepareGp8,scoreMetadata} from "../backend/gp8Compat.mjs";
import {readScoreArchive,extractScoreEntry} from "../backend/scoreArchive.mjs";
import {makeZip} from "./zip-fixture.mjs";
export async function gp8Fixture(){
    const title="\u65c5\u884c\u30fb\u00c9tude",composer="\u4f5c\u66f2\u8005\u30fb\u00c9lodie",track="\u5409\u4ed6";
    const score=importer.ScoreLoader.loadAlphaTex(String.raw`\title "Test" . 0.6.4 2.6.4 3.6.4 5.6.4 | 5.6.4 3.6.4 2.6.4 0.6.4`,new Settings());
    score.title=title;score.artist="";score.music=composer;score.tracks[0].name=track;
    const ordinary=new exporter.Gp7Exporter().export(score);
    const blob=new Blob([ordinary]);
    const {entries}=await readScoreArchive(blob,["gpif",""]);
    const items=[];let xml;
    for(const e of entries){if(e.error)continue;const bytes=await extractScoreEntry(blob,e);if(e.ext==="gpif")xml=new TextDecoder().decode(bytes);else items.push({name:e.name,bytes,descriptor:true})}
    assert(xml.includes("<GPVersion>8."));
    const payload=Buffer.from([0,1,2,0xff,0x80]);
    const nonstandard=makeZip([...items,{name:"Content/SCORE.GPIF",bytes:Buffer.from(xml.replace('encoding="utf-8"','encoding="UTF-16LE"'),"utf16le"),descriptor:true},{name:"Content/Assets/sample.bin",bytes:payload,descriptor:true}]);
    return {ordinary,nonstandard,title,composer,track,payload};
}
const {ordinary,nonstandard,title,composer,track,payload}=await gp8Fixture();
assert.equal(prepareGp8(ordinary).bytes,ordinary);
assert.throws(()=>importer.ScoreLoader.loadScoreFromBytes(nonstandard,new Settings()));
const fixed=prepareGp8(nonstandard);
assert.equal(fixed.normalized,true);
const score=importer.ScoreLoader.loadScoreFromBytes(fixed.bytes,new Settings());
assert.equal(score.title,title);assert.equal(score.music,composer);assert.equal(score.tracks[0].name,track);
assert.deepEqual(scoreMetadata(score,"anything.gp"),{title,artist:composer});
assert.deepEqual(scoreMetadata({title:"",artist:"",music:"",tab:"Transcriber"},"Artist - Track.gp"),{title:"Track",artist:"Artist"});
assert.deepEqual(scoreMetadata({title:"title",artist:"Performer",music:"Composer"},"anything.gp"),{title:"title",artist:"Performer"});
assert.equal(score.masterBars.length,2);
const stored=new Blob([fixed.bytes]),archive=await readScoreArchive(stored,["bin"]);
assert.deepEqual(Buffer.from(await extractScoreEntry(stored,archive.entries[0])),payload);
const json=model.JsonConverter.scoreToJson(score);
const restored=model.JsonConverter.jsonToScore(json,new Settings());
assert.equal(restored.tracks[0].staves[0].bars[0].voices[0].beats[1].notes[0].fret,2);
console.log("PASS GP8: Unicode metadata, Music fallback, UTF-16 without BOM, case-sensitive GPIF name, descriptor, asset preservation and model round-trip");

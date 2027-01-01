import assert from "node:assert/strict";
import * as at from "../backend/alphaTab.core.mjs";
import {parse,transpose,readSong,exportSong,chord} from "../frontend/src/pages/song.mjs";

assert.equal(transpose("[C]词[Am]句[G/B]",2),"[D]词[Bm]句[A/C#]");
assert.deepEqual(chord("G/B").frets,[-1,2,0,0,0,3]);
assert.deepEqual(parse("[unknown]").unknown,["unknown"]);
for(const meter of [3,4])for(const pulse of [true,false]){
    const song={title:"练习",artist:"测试",meter,capo:2,bpm:108,pulse,text:"【主歌】\n[C]歌词[Dm]第二句\n【副歌】\n[G/B]下一句"};
    const gp=exportSong(at,song);
    const score=at.importer.ScoreLoader.loadScoreFromBytes(gp,new at.Settings());
    assert.deepEqual(readSong(score),song);
    assert.equal(score.masterBars.length,3);
    assert.equal(score.masterBars[2].section.text,"副歌");
    const bars=score.tracks[0].staves[0].bars;
    assert.equal(bars[1].voices[0].beats[0].lyrics[0],"第二句");
    assert.equal(bars[2].voices[0].beats[0].chord.name,"G/B");
    for(const bar of bars){
        assert.equal(bar.voices[0].beats.length,pulse?meter:1);
        assert.equal(bar.voices[0].beats.reduce((n,b)=>n+b.playbackDuration,0),meter*960);
    }
}
console.log("PASS GP song round trip, Chinese lyrics, sections, chords, capo, pulse, 3/4 and 4/4");

import {ChordFinder, chordSvg, parseChord, degreeToChord, identifyChord} from "../frontend/src/components/guitar-chord.mjs";
import {matches} from "../frontend/src/pages/song.mjs";
const finder=new ChordFinder({maxFret:12,limit:100});
assert.equal(degreeToChord("F","IV").name,"Bb");
assert.equal(identifyChord([0,2,4,7]).name,"Cadd9");
assert.deepEqual(parseChord("G7#5").intervals,[0,4,8,10]);
for(const symbol of ["G/B","C/E","Am/G","G7#5","Cadd9","F#m7b5","Cmaj9","Bbmaj7"]){
    const list=finder.voicings(symbol);
    assert(list.length,symbol);
    assert.equal(new Set(list.map(x=>x.notation)).size,list.length);
    for(const v of list){
        const frets=v.frets.slice().reverse().map(n=>n??-1);
        assert(matches(symbol,frets,true),symbol+" "+frets);
        assert(Math.max(...frets)<=12);
        assert(v.relFrets.every(n=>n===null||(n>=0&&n<=5)));
    }
}
const high=finder.voicings("Am/G").find(x=>x.baseFret>0);
assert(high);
assert(!chordSvg(high,'"><script>').includes("<script>"));
const frets=high.frets.slice().reverse().map(f=>f??-1);
const custom={title:"高把位",artist:"",text:"[Am/G]",meter:4,capo:1,bpm:100,shapes:{"Am/G":frets}};
const score=at.importer.ScoreLoader.loadScoreFromBytes(exportSong(at,custom),new at.Settings());
assert.deepEqual(readSong(score).shapes,custom.shapes);
const actual=Array(6).fill(-1);
for(const n of score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes)actual[n.string-1]=n.fret;
assert.deepEqual(actual,frets);
console.log("PASS chord search, slash bass, SVG escaping, higher positions and saved fingering");

for(const meter of [3,4]){
    const phrase="2:1h3,2:3p1,3:2s4,D,U,-,=,_";
    const song={title:"节奏",artist:"",bpm:100,meter,capo:2,pulse:false,text:"[C|"+phrase+"]歌词[Dm|wave][F|strum][G|arp][C|folk][Em|quiet]"};
    const score=at.importer.ScoreLoader.loadScoreFromBytes(exportSong(at,song),new at.Settings());
    assert.deepEqual(readSong(score),song);
    assert.equal(transpose(song.text,2).split("]")[0],"[D|"+phrase);
    const bars=score.tracks[0].staves[0].bars;
    for(const bar of bars)assert.equal(bar.voices[0].beats.reduce((total,b)=>total+b.playbackDuration,0),960*meter);
    const beats=bars[0].voices[0].beats;
    assert.equal(beats[0].notes[0].hammerPullDestination.fret,3);
    assert.equal(beats[2].notes[0].hammerPullDestination.fret,1);
    assert.equal(beats[4].notes[0].slideTarget.fret,4);
    assert.equal(beats[6].brushType,at.model.BrushType.BrushDown);
    assert.equal(beats[7].brushType,at.model.BrushType.BrushUp);
    assert.throws(()=>exportSong(at,{...song,text:"[C|2:5h1]"}),/击弦/);
}
console.log("PASS phrase timing, techniques, source and GP round trip");

for(let span=1;span<=8;span++){
    const cells=["D",...Array(span-1).fill("_"),...Array(8-span).fill("-")];
    const bytes=exportSong(at,{title:"时值",artist:"",bpm:85,meter:4,capo:0,text:"[Am|"+cells.join(",")+"]"});
    const bar=at.importer.ScoreLoader.loadScoreFromBytes(bytes,new at.Settings()).tracks[0].staves[0].bars[0];
    const beats=bar.voices[0].beats;
    assert.equal(beats.reduce((n,b)=>n+b.playbackDuration,0),3840);
    assert.equal(beats.filter(b=>b.notes.length).reduce((n,b)=>n+b.playbackDuration,0),480*span);
}
console.log("PASS all eight sustain lengths");

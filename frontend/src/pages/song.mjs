import {phraseTex} from "./phrases.mjs";
import {ChordFinder, parseChord, transpose as shiftSymbol, STANDARD_TUNING} from "../components/guitar-chord.mjs";
﻿// ASCII chord symbols are editable. Only generated numeric tokens reach alphaTex.
const roots="C C# D Eb E F F# G Ab A Bb B".split(" ");
const natural={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const pc=n=>(n%12+12)%12;
const inversions={"G/B":"x20003","C/E":"032010","D/F#":"2x0232","F/C":"x33211","C/G":"332010","Am/G":"302210","G/D":"xx0003"};
const open={
 C:"x32010",D:"xx0232",E:"022100",F:"133211",G:"320003",A:"x02220",B:"x24442",
 Am:"x02210",Em:"022000",Dm:"xx0231",Bm:"x24432",
 Cmaj7:"x32000",Dmaj7:"xx0222",Fmaj7:"xx3210",Gmaj7:"320002",
 Am7:"x02010",Em7:"020000",Dm7:"xx0211",G7:"320001",D7:"xx0212",A7:"x02020",
 E7:"020100",Asus2:"x02200",Dsus2:"xx0230",Asus4:"x02230",Dsus4:"xx0233",Cadd9:"x32033"
};
const barre={
 "":["022100","x02220"],m:["022000","x02210"],7:["020100","x02020"],
 m7:["020000","x02010"],maj7:["021100","x02120"],sus4:["022200","x02230"],
 sus2:["024400","x02200"],add9:["024100","x02420"],5:["022xxx","x022xx"],
 dim:["0120xx","x0121x"],6:["022120","x02222"],m6:["022020","x02212"]
};
function root(s){return pc(natural[s[0]]+(s[1]==="#"?1:s[1]==="b"?-1:0))}
function familiar(symbol,shift=0){
    const m=/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(symbol);
    if(!m||!Object.hasOwn(barre,m[2]))return null;
    const r=pc(root(m[1])+shift),name=roots[r]+m[2];
    const bass=m[3]===undefined?null:pc(root(m[3])+shift);
    const choice=pc(r-4)<=pc(r-9)?0:1;
    const offset=open[name]?0:pc(r-(choice?9:4));
    const frets=[...(open[name]||barre[m[2]][choice])].map(n=>n==="x"?-1:Number(n)+offset);
    const full=name+(bass===null?"":"/"+roots[bass]);
    if(inversions[full])return {name:full,frets:[...inversions[full]].map(n=>n==="x"?-1:+n)};
    if(bass!==null){
        const string=frets[0]<0 && pc(bass-9)<pc(bass-4)?1:0;
        frets[string]=pc(bass-(string?9:4));
    }
    return {name:full,frets};
}
const finder=new ChordFinder({limit:1});
const cache=new Map();
export function matches(symbol,frets,rootBass=false){
    if(!Array.isArray(frets)||frets.length!==6||!frets.every(n=>Number.isInteger(n)&&n>=-1&&n<=15))return false;
    const pitches=frets.flatMap((f,i)=>f===-1?[]:[STANDARD_TUNING[5-i]+f]);
    const bass=Math.min(...pitches);
    let info;
    try{info=parseChord(symbol)}catch{return false}
    return pitches.length>=3 && (!(rootBass||info.bassPc!==info.rootPc)||pc(bass)===info.bassPc)
        && info.pcs.every(p=>pitches.some(n=>pc(n)===p))
        && pitches.every(n=>info.pcs.includes(pc(n))||(n===bass&&pc(n)===info.bassPc));
}
export function chord(symbol,shift=0,shapes={}){
    if(!symbol||symbol.length>24)return null;
    try{
        const name=shift?shiftSymbol(symbol,shift):symbol.trim();
        const custom=shapes?.[symbol];
        if(!shift&&matches(name,custom))return {name,frets:[...custom]};
        if(cache.has(name))return cache.get(name);
        const known=familiar(name);
        let result=known;
        if(!known||!matches(name,known.frets,true)||Math.max(...known.frets)-Math.min(...known.frets.filter(n=>n>0))>4){
            const spec=parseChord(name);
            const v=finder.voicings(spec,{minStrings:spec.suffix==="5"?3:4})[0];
            result=v?{name,frets:[...v.frets].reverse().map(f=>f??-1)}:null;
        }
        if(cache.size>=512)cache.clear();
        cache.set(name,result);
        return result;
    }catch{return null}
}
export function transpose(text,delta){
    return text.replace(/\[([^\]\n]+)\]/g,(tag,s)=>{try{return "["+[shiftSymbol(s.split("|")[0],delta),...s.split("|").slice(1)].join("|")+"]"}catch{return tag}});
}
export function parse(text,shapes={}){
    const lines=[],bars=[],unknown=new Set();
    let section="",offset=0;
    for(const line of text.split(/\r?\n/)){
        const base=offset;offset+=line.length+1;
        const header=/^\s*【(.+?)】\s*$/.exec(line);
        if(header){section=header[1];lines.push({section});continue}
        const parts=[];let pos=0;
        const tokens=line.split(/\[([^\]\n]+)\]/);
        if(tokens[0]?.trim() || tokens.length===1)parts.push({name:"",words:tokens[0],at:base,tag:""});
        for(let i=1;i<tokens.length;i+=2){
            const [name,...suffix]=tokens[i].split("|"),words=tokens[i+1];
            const tag="["+tokens[i]+"]";
            const shape=chord(name,0,shapes);
            if(!shape)unknown.add(name);
            const at=line.indexOf(tag,pos);pos=at+tag.length;
            parts.push({name,words,shape,phrase:suffix.join("|"),tag,at:base+at});
        }
        lines.push({parts});
        for(const part of parts){
            if(!part.name&&!part.words.trim())continue;
            bars.push({...part,section});section="";
        }
    }
    return {lines,bars,unknown:[...unknown]};
}
export function readSong(score){
    if(!score.notices?.startsWith("MyTabsSong/1:"))throw Error("这份谱面没有弹唱创作源稿");
    const data=JSON.parse(decodeURIComponent(score.notices.slice("MyTabsSong/1:".length)));
    if(typeof data.text!=="string"||data.text.length>40000)throw Error("弹唱源稿格式有误");
    const shapes=Object.fromEntries(Object.entries(data.shapes||{}).filter(([name,f])=>matches(name,f)));
    return {title:score.title,artist:score.artist,text:data.text,...(Object.keys(shapes).length?{shapes}:{}),pulse:data.pulse===true,bpm:score.tempo,
        capo:score.tracks[0].staves[0].capo,meter:score.masterBars[0].timeSignatureNumerator};
}
export function exportSong(at,song){
    const {bars,unknown}=parse(song.text,song.shapes);
    if(unknown.length)throw Error("暂不支持这些和弦，请修改后再保存　"+unknown.join("、"));
    if(!bars.some(b=>b.shape))throw Error("请先在歌词中插入一个和弦");
    if(bars.length>1200||song.text.length>40000)throw Error("单份弹唱谱最多 1200 小节、40000 字符");
    if(![3,4].includes(song.meter)||!Number.isInteger(song.bpm)||song.bpm<40||song.bpm>240||
        !Number.isInteger(song.capo)||song.capo<0||song.capo>12)throw Error("请检查拍号、速度和变调夹品位");
    const tex=bars.map((bar,i)=>{try{return phraseTex(bar,song.meter,song.pulse)}catch(e){throw Error("第 "+(i+1)+" 小节 · "+e.message)}}).join(" | ");
    const score=at.importer.ScoreLoader.loadAlphaTex("\\tempo "+song.bpm+" \\ts "+song.meter+" 4 "+tex,new at.Settings());
    score.title=song.title.trim();score.artist=song.artist.trim();
    const shapes=Object.fromEntries(bars.filter(b=>b.shape&&song.shapes?.[b.name]).map(b=>[b.name,b.shape.frets]));
    score.notices="MyTabsSong/1:"+encodeURIComponent(JSON.stringify({text:song.text,pulse:!!song.pulse,shapes}));
    const staff=score.tracks[0].staves[0];
    staff.capo=song.capo;
    score.tracks[0].name="弹唱吉他";
    score.tracks[0].playbackInfo.program=25;
    const ids=new Map();
    bars.forEach(({shape,words,section,name},i)=>{
        const beat=staff.bars[i].voices[0].beats[0];
        if(section){
            const marker=score.masterBars[i].section=new at.model.Section();
            marker.text=section;
        }
        if(!shape){beat.text=words;return}
        if(!ids.has(name)){
            const c=new at.model.Chord();
            c.name=name;c.strings=[...shape.frets].reverse();c.showDiagram=false;
            const id="c"+ids.size;
            staff.addChord(id,c);ids.set(name,id);
        }
        beat.chordId=ids.get(name);
        if(words.trim())beat.lyrics=[words.trim()];
    });
    return new at.exporter.Gp7Exporter().export(score);
}

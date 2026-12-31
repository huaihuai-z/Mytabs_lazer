import {visits,indexNotes,noteFrame,pedalIntervals} from "./performance.ts";
import {technique} from "./techniques.ts";

// The 1.10 cache has expanded playback occurrences, including repeats and jumps.
// Keep adaptation separate from LiveGP's algorithms and avoid changing cache objects.
export function createPracticeIndex(cache, track) {
    if(!cache?.masterBars?.length||!track)return null;
    const timeline=cache.masterBars.map(b=>({masterBar:b.masterBar,start:b.start,end:b.end,tempo:b.tempo||120,tempoChanges:b.tempoChanges||[]}));
    const sections=timeline.filter(b=>b.masterBar?.section).map(b=>({bar:b.masterBar.index,label:b.masterBar.section.text||b.masterBar.section.marker||"段落"}));
    visits(timeline,sections);
    const staff=track.staves[0];
    const strings=!!staff?.stringTuning?.tunings?.length;
    const captured=cache.mtPracticeNotes?.get(track.index);
    const rows=captured?captured.map(r=>({...r})).filter(r=>!r.note.isDead||staff.isPercussion):[];
    if(!captured)for(const mb of timeline)for(const current of strings?[staff]:track.staves){
        const bar=current?.bars[mb.masterBar.index];
        for(const voice of bar?.voices||[])for(const beat of voice.beats||[]){
            if(beat.isEmpty||beat.isRest)continue;
            const at=Math.max(timeline[0].start,mb.start+beat.playbackStart);
            const end=at+Math.max(1,beat.playbackDuration);
            for(const note of beat.notes||[]){
                if(note.isDead&&!staff.isPercussion)continue;
                rows.push({note,voice:(current.index||0)*32+voice.index,at,end:note.isStaccato?at+(end-at)*.5:end});
            }
        }
    }
    indexNotes(rows,timeline,strings,strings||staff?.isPercussion?[]:pedalIntervals({t:track},timeline));
    return {timeline,rows,strings};
}
export function practiceFrame(index,tick){
    if(!index)return {notes:[],future:[],stamp:""};
    const frame=noteFrame(index.rows,tick,-1);
    const notes=frame.active.map(row=>{
        const n=row.note,e=index.strings?technique(row,tick):null;
        return {string:n.string,fret:n.fret,pitch:row.pitch??n.realValue,tag:e?.tag||"",visualFret:e?.fret??n.fret,bend:e?.offset||0,id:n.id};
    });
    const future=frame.future.map(n=>n.realValue);
    return {notes,future,stamp:notes.map(n=>[n.id,n.string,n.fret,n.tag,Math.round(n.visualFret*24),Math.round(n.bend*24)].join(":")).join("|")+"/"+future.join(",")};
}

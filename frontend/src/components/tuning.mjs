import {isUkuleleTrack,ukuleleTunings} from "../../../backend/instruments.mjs";
// MIDI values run from the last numbered string to string 1 (not sorted by pitch).
// Ukulele re-entrant tuning therefore keeps its high fourth string first.
export const instruments={
    u4:{label:"4 弦尤克里里",standard:ukuleleTunings[0].notes},
    b4:{label:"4 弦贝斯",standard:[28,33,38,43]},
    b5:{label:"5 弦贝斯",standard:[23,28,33,38,43]},
    g6:{label:"6 弦吉他",standard:[40,45,50,55,59,64]},
    g7:{label:"7 弦吉他",standard:[35,40,45,50,55,59,64]},
    g8:{label:"8 弦吉他",standard:[30,35,40,45,50,55,59,64]}
};
export const frequency=(midi,a4=440)=>a4*2**((midi-69)/12);
export const cents=(hz,target,a4=440)=>1200*Math.log2(hz/frequency(target,a4));
const names="C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
export const note=m=>names[m%12]+(Math.floor(m/12)-1);
export function fromTrack(track){
    const staff=track?.staves?.find(s=>!s.isPercussion&&s.stringTuning?.tunings?.length);
    const strings=staff?.stringTuning?.tunings;
    if(!strings||strings.length<4||strings.length>8||!Array.from(strings).every(n=>Number.isInteger(n)&&n>=12&&n<=76))return null;
    const notes=Array.from(strings).reverse();
    const instrument=isUkuleleTrack(track)?"u4":(strings.length<6?"b":"g")+strings.length;
    return {instrument,notes,capo:staff.capo||0};
}
export function presets(id){
    if(id==="u4")return ukuleleTunings.map(t=>({name:t.name,notes:[...t.notes]}));
    const s=instruments[id].standard;
    const list=[{name:"标准调弦",notes:s}];
    for(const [name,delta] of [["降半音",-1],["降全音",-2],["降一个半音",-3],["降两个全音",-4]]){
        list.push({name,notes:s.map(n=>n+delta)});
    }
    for(const d of [0,1,2,3,4]){
        const notes=s.map((n,i)=>n-d-(i===0?2:0));
        if(notes[0]>=16)list.push({name:"Drop "+note(notes[0]).slice(0,-1),notes});
    }
    if(id==="g6")for(const [name,notes] of Object.entries({
        DADGAD:[38,45,50,55,57,62],"Open G":[38,43,50,55,59,62],
        "Open D":[38,45,50,54,57,62],"Open E":[40,47,52,56,59,64],
        "Open C":[36,43,48,55,60,64],"Double Drop D":[38,45,50,55,59,62],
        "Drop B":[35,42,47,52,56,61]
    }))if(!list.some(p=>p.name===name))list.push({name,notes});
    if(id==="b5")list.push({name:"高音 C · EADGC",notes:[28,33,38,43,48]});
    return list;
}
export function closest(hz,notes,a4,previous=-1){
    const errors=notes.map(m=>Math.abs(cents(hz,m,a4)));
    const best=Math.min(...errors);
    return errors[previous]<=best+15?previous:errors.indexOf(best);
}

// YIN cumulative mean normalized difference with a fixed analysis window.
// Downsample before comparing lags. Reuse the same scratch buffers on every frame.
export function detector(rate){
    const step=Math.max(1,Math.floor(rate/10000)),sr=rate/step;
    const max=Math.ceil(sr/15),min=Math.max(2,Math.floor(sr/1120));
    const size=Math.min(32768,2**Math.ceil(Math.log2((max*2+4)*step)));
    const x=new Float32Array(Math.floor(size/step)),dif=new Float64Array(max+2);
    return {size,detect(data,gate=.002){
        const start=data.length-x.length*step;
        let mean=0,squares=0;
        for(let i=0,k=start;i<x.length;i++){
            let sum=0;
            for(let j=0;j<step;j++)sum+=data[k++];
            const sample=sum/step;
            x[i]=sample;mean+=sample;squares+=sample*sample;
        }
        const rms=Math.sqrt(Math.max(0,squares/x.length-(mean/x.length)**2));
        if(rms<gate)return {hz:0,rms};
        const width=x.length-max-1;
        let total=0,best=0;
        dif[0]=1;
        for(let lag=1;lag<=max+1;lag++){
            let d=0;
            for(let j=0;j<width;j++){const v=x[j]-x[j+lag];d+=v*v}
            total+=d;
            dif[lag]=total?d*lag/total:1;
            if(lag<=min || (best && dif[best]<.105))continue;
            const i=lag-1;
            if(dif[i]<=dif[i-1]&&dif[i]<dif[lag]){
                if(!best||dif[i]<dif[best])best=i;
                if(dif[i]<.105 && (sr/i>=200 || dif[i]<=.012))break;
            }
        }
        if(!best||dif[best]>.22)return {hz:0,rms};
        // A weak low string fundamental can hide behind its second harmonic.
        // Only prefer a longer period if it greatly reduces the residual.
        if(sr/best<200 && dif[best]>.012){
            for(const multiple of [2,3]){
                const n=best*multiple;
                if(n+1>max)break;
                const k=dif[n-1]<dif[n]?n-1:dif[n+1]<dif[n]?n+1:n;
                if(dif[k]<dif[best]*.23){best=k;break}
            }
        }
        const a=dif[best-1],b=dif[best],c=dif[best+1];
        const shift=(a-c)/(2*(a-2*b+c)||1);
        // Refine at the original sample rate to remove pitch-dependent YIN bias.
        const center=Math.round((best+shift)*step);
        const error=lag=>{
            let sum=0;
            for(let i=0;i<data.length-center-2;i+=step){const y=data[i]-data[i+lag];sum+=y*y}
            return sum;
        };
        const left=error(center-1),mid=error(center),right=error(center+1);
        const fine=(left-right)/(2*(left-2*mid+right)||1);
        return {hz:rate/(center+(Math.abs(fine)<=1?fine:0)),rms,confidence:1-b};
    }};
}

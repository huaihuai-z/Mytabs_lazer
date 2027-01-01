// Eight slots per 4/4 bar. A linked pair occupies two sixteenths in one slot.
export const patterns={arp:"分解上行",wave:"往返分解",folk:"民谣分解",strum:"上下扫弦",pulse:"每拍一次",hold:"整小节",quiet:"整节休止"};
export function slots(bar,meter,pulse){
    const kind=bar.phrase||(pulse?"pulse":"hold"),n=meter*2;
    if(!bar.shape||kind==="quiet")return Array(n).fill("-");
    if(kind==="hold")return ["=", ...Array(n-1).fill("_")];
    if(kind==="pulse")return Array.from({length:n},(_,i)=>i%2?"_":"=");
    if(kind==="strum")return ["D","_","D","U","_","U","D","U"].slice(0,n);
    const pitches=bar.shape.frets.flatMap((v,i)=>v<0?[]:[(6-i)+":"+v]);
    const last=pitches.length-1;
    const order=kind==="arp"?[0,1,2,3,4,5,4,3]:kind==="wave"?[0,1,2,3,4,3,2,1]:
        kind==="folk"?[0,last-2,last-1,last,1,last-2,last-1,last]:null;
    if(order)return order.slice(0,n).map(i=>pitches[Math.min(last,Math.max(0,i))]);
    const custom=kind.split(",");
    if(custom.length>8)throw Error("每小节最多 8 个节奏格");
    return Array.from({length:n},(_,i)=>custom[i]||"-");
}
export function noteInfo(token){
    const m=/^([1-6]):(\d{1,2})(?:([hps])(\d{1,2}))?$/.exec(token);
    if(!m)return null;
    const [,string,start,tech,end]=m;
    return {string:+string,start:+start,tech:tech||"pick",end:+end};
}
export function phraseTex(bar,meter,pulse){
    const notes=bar.shape?.frets.flatMap((f,i)=>f<0?[]:[f+"."+(6-i)]);
    const hit=notes?"("+notes.join(" ")+")":"r";
    if(!notes||bar.phrase==="quiet")return meter===3?"r.2{d}":"r.1";
    const grid=slots(bar,meter,pulse);
    const out=[];
    for(let i=0;i<grid.length;i++){
        const token=grid[i];
        if(token==="-"||token==="_"){out.push("r.8");continue}
        const note=noteInfo(token);
        if(note && note.tech!=="pick"){
            const {string:s,start:a,end:b,tech:t}=note;
            if(a>24||b>24||a===b||(t==="h"&&a>b)||(t==="p"&&a<b))throw Error("击弦需升品，勾弦需降品，滑音需不同品位（0–24 品）");
            out.push(a+"."+s+"{"+(t==="s"?"sl":"h")+"}.16",b+"."+s+".16");
            while(grid[i+1]==="_"){out.push("-."+s+".8");i++}
            continue;
        }
        let value;
        if(["=","U","D"].includes(token))value=hit;
        else if(note&&note.start<=24)value=note.start+"."+note.string;
        else throw Error("乐句格式有误："+token);
        let span=1;
        while(grid[i+span]==="_")span++;
        const length={1:".8",2:".4",3:".4{d}",4:".2",6:".2{d}",7:".2{dd}",8:".1"}[span];
        const brush=token==="U"?"bu 60":token==="D"?"bd 60":"";
        let duration=length||".2";
        if(brush)duration=duration.endsWith("}")?duration.slice(0,-1)+" "+brush+"}":duration+"{"+brush+"}";
        out.push(value+duration);
        if(span===5)out.push(value.replace(/\d+\./g,"-.")+".8");
        i+=span-1;
    }
    return out.join(" ");
}

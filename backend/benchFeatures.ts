// Feature order is shared by calibration and inference. No title or artist data.
export function features(a:any){
 const m=a.motion,t=a.techniques,n=Math.max(1,m.attacks),seconds=Math.max(1,a.durationSec);
 const ratio=(v:number)=>Math.log1p(100*v/n);
 return [
  ...m.one,...m.four,n/seconds, Math.log1p(n),Math.log1p(seconds),
  Math.log1p(a.meterChanges), Math.log1p(a.tempoChanges),
  ratio(m.shifts),ratio(m.crossings),ratio(m.stretches),m.changesOfShape/n,
  Math.min(a.chords/n,1),Math.min(a.maxFretSpan,16),Math.min(m.wide,8),
  ratio(t.taps),ratio(t.hammerPulls),ratio(t.harmonics),ratio(t.bends),
  ratio(t.slides),ratio(t.whammy),ratio(t.palmMutes),ratio(t.tremolo),
  Math.log1p(a.peakNps), Math.log1p(a.avgNps)
 ];
}
export function profile(lead:any,tracks:any[]){
 const x=features(lead);
 const all=tracks.filter(t=>t.motion.attacks>=Math.max(16,lead.motion.attacks*.08)).map(features);
 if(!all.length)all.push(x);
 const max=x.map((_,i)=>Math.max(...all.map(t=>t[i])));
 const mean=x.map((_,i)=>all.reduce((s,t)=>s+t[i],0)/all.length);
 return {x,max,mean};
}

// Written bars are counted once. AlphaTab durations use 960 ticks per quarter.
// Bump ANALYTICS_VERSION whenever the counting formula changes so cached
// analytics in config.json are recomputed instead of being reused silently.
import { calibrateGuitar, CALIBRATION_VERSION } from "./guitarCalibration.ts";
export const ANALYTICS_VERSION=6
const clamp=(n:number)=>Math.max(0,Math.min(100,n))
export function analyze(score:any, tracks=score.tracks, scope="score"){
 const techniques={bends:0,whammy:0,slides:0,hammerPulls:0,taps:0,harmonics:0,palmMutes:0,deadNotes:0,vibrato:0,letRing:0,tremolo:0,rasgueado:0}
 // 统计条四类（均为「发声时刻」口径）：
 //   bendHits 推弦（最高优先）> chords 和弦（≥2 音，含扫弦）> singleNotes 单音；
 //   palmMutes 闷音（x）按时刻去重，与前三类可叠加；rests 休止。
 // 守恒：singleNotes + chords + bendHits + rests === totalBeats
 const a={version:ANALYTICS_VERSION,scope,totalBeats:0,totalNotes:0,singleNotes:0,chords:0,strums:0,rests:0,bendHits:0,palmMutes:0,techniques,
 up:0,down:0,bendTypes:{} as Record<string,number>,maxBend:0,peakNps:0,fastestDuration:Infinity,maxFretSpan:0,tempoChanges:0,meterChanges:0}
 let time=0,bpm=score.tempo||120,lastMeter='',shortest=Infinity
 const times:number[]=[], seconds:number[]=[]
 for(const m of score.masterBars){
  const den=m.timeSignatureDenominator||4, meter=m.timeSignatureNumerator+'/'+den
  if(lastMeter&&meter!==lastMeter)a.meterChanges++
  lastMeter=meter
  const length=m.calculateDuration(), changes=m.tempoAutomations||[]
  function elapsed(offset:number){
   let pos=0,t=0,rate=bpm
   for(const c of changes){
    const tick=(c.ratioPosition||0)*length
    if(tick>offset)break
    t+=(tick-pos)/16/rate;pos=tick;rate=c.value>0?c.value:rate
   }
   return t+(offset-pos)/16/rate
  }
  for(const track of tracks)for(const staff of track.staves){
   const frets=new Map<number,number[]>()
   for(const v of staff.bars[m.index]?.voices||[])for(const b of v.beats){
    if(b.isEmpty)continue
    const visible=b.notes.filter((n:any)=>n.isVisible!==false)
    // Only resolved ties sustain a previous attack. Keep effects written on the continuation.
    const notes=visible.filter((n:any)=>!(n.isTieDestination&&n.tieOrigin))
    const bendNow=visible.some((n:any)=>n.hasBend&&!n.isContinuedBend)
    const attack=notes.length>0
    if(!b.isRest&&!visible.length)continue
    if(attack||bendNow||b.isRest)a.totalBeats++
    if(b.isRest){a.rests++;continue}
    const strum=b.brushType||b.rasgueado||(b.pickStroke&&notes.length>=2)
    if(strum&&attack){
     a.strums++
     const dir=b.brushType||b.pickStroke
     if(dir===1||dir===3)a.up++
     if(dir===2||dir===4)a.down++
    }

    const anyX=notes.some((n:any)=>n.isPalmMute||n.isDead)||b.isPalmMute||b.deadSlapped
    if(bendNow){a.bendHits++;techniques.bends++}
    else if(notes.length>1)a.chords++
    else if(attack)a.singleNotes++
    if(anyX&&attack){a.palmMutes++;techniques.palmMutes++}
    const offset=Math.max(0,b.displayStart||0),start=time+elapsed(offset)
    const window=Math.floor(offset/1920)
    if(!frets.has(window))frets.set(window,[])
    const span=frets.get(window)!
    if(b.hasWhammyBar)techniques.whammy++
    if(b.rasgueado)techniques.rasgueado++
    if(b.isTremolo||b.tremoloPicking)techniques.tremolo++
    if(attack)a.fastestDuration=Math.min(a.fastestDuration,b.duration)
    if(attack&&b.displayDuration>0)shortest=Math.min(shortest,b.displayDuration)
    for(const n of visible){
     if(!(n.isTieDestination&&n.tieOrigin)){a.totalNotes++;times.push(start)}
     if(n.fret>0)span.push(n.fret)
     if(n.hasBend&&!n.isContinuedBend){
      a.bendTypes[n.bendType]=(a.bendTypes[n.bendType]||0)+1
      a.maxBend=Math.max(a.maxBend,n.maxBendPoint?.value||0)
     }
     const vib=n.vibrato||b.vibrato,ring=n.isLetRing||b.isLetRing||n.tieOrigin
     if(vib)techniques.vibrato++
     if(ring)techniques.letRing++
     if(n.isDead||b.deadSlapped)techniques.deadNotes++
     if(n.slideInType||n.slideOutType)techniques.slides++
     if(n.isHammerPullOrigin||b.isLegatoOrigin)techniques.hammerPulls++
     if(n.isLeftHandTapped||b.tap)techniques.taps++
     if(n.isHarmonic)techniques.harmonics++
    }
   }
   for(const f of frets.values())if(f.length)a.maxFretSpan=Math.max(a.maxFretSpan,Math.max(...f)-Math.min(...f))
  }
  time+=elapsed(length)
  for(const c of changes)if(c.value>0){if(m.index||c.ratioPosition)if(c.value!==bpm)a.tempoChanges++;bpm=c.value}
 }
 times.sort((x,y)=>x-y)
 let j=0,run=0,longest=0
 for(let i=0;i<times.length;i++){
  while(times[i]-times[j]>=1-1e-8)j++
  a.peakNps=Math.max(a.peakNps,i-j+1)
  const s=Math.floor(times[i]+1e-8);seconds[s]=(seconds[s]||0)+1
 }
 for(const count of seconds){run=count>=6?run+1:0;longest=Math.max(longest,run)}
 if(!isFinite(a.fastestDuration))a.fastestDuration=0
 const n=Math.max(1,a.totalNotes),t=techniques,chordDensity=a.chords/Math.max(1,a.totalBeats)
 const weight=t.bends+.9*t.hammerPulls+1.3*t.taps+.8*t.harmonics+.7*t.slides+.6*a.strums+.5*t.palmMutes+t.whammy
 const technique=clamp(100*Math.log1p(100*weight/n)/Math.log(151))
 const percentile=(x:number,bins:number[])=>100*bins.filter(v=>x>=v).length/bins.length
 const speed=.7*percentile(a.peakNps,[3,4,5,6,7,8,10,12,15,18])+.3*percentile(960/shortest,[2,3,4,6,8])
 const reading=clamp(50*chordDensity+5*a.maxFretSpan+5*a.meterChanges+2*a.tempoChanges)
 const stamina=clamp(100*Math.log1p(longest)/Math.log(61))
 const value=.4*technique+.28*speed+.17*reading+.15*stamina
 const autoDifficulty=a.totalNotes?Math.min(15.99,Math.max(0,Math.round((value-2)*.2*100)/100)):0
 return {...a,durationSec:time,avgNps:time?a.totalNotes/time:0,chordDensity,breakdown:{technique,speed,reading,stamina},autoDifficulty,starRating:autoDifficulty*9/16,confidence:Math.min(1,a.totalNotes/100)*Math.min(1,time/20)}
}
export function scan(score:any){
 const tracks=score.tracks.map((t:any)=>({id:t.index,name:t.name||t.shortName||'声部 '+(t.index+1),...analyze(score,[t],'track')}))
 const guitars=score.tracks.filter((t:any)=>!t.isPercussion&&t.playbackInfo.program>=24&&t.playbackInfo.program<=31)
 const sounding=(t:any)=>tracks.some((x:any)=>x.id===t.index&&x.totalNotes>0)
 const lead=guitars.find((t:any)=>sounding(t)&&/lead|solo|主奏|主音/i.test(t.name))||guitars.find(sounding)||score.tracks.find((t:any)=>!t.isPercussion&&sounding(t))||guitars[0]||score.tracks.find((t:any)=>!t.isPercussion)||score.tracks[0]
 const guitarIds=new Set(guitars.map((t:any)=>t.index))
 for(const tr of tracks){
   if(guitarIds.has(tr.id)&&tr.totalNotes>0)Object.assign(tr,calibrateGuitar(tr))
 }
 const primary=tracks.find((t:any)=>t.id===lead?.index)
 const aggregate=analyze(score)
 // Keep the existing main-guitar selection; score-wide statistics still include every part.
 if(primary && guitarIds.has(primary.id)&&primary.totalNotes>0)Object.assign(aggregate,{legacyAutoDifficulty:aggregate.autoDifficulty,autoDifficulty:primary.autoDifficulty,starRating:primary.starRating,calibrationVersion:CALIBRATION_VERSION})
 return {schemaVersion:ANALYTICS_VERSION,bpm:score.tempo,tracks,score:aggregate,defaultTrack:lead?.index,autoDifficulty:primary?.autoDifficulty??0,calibrationVersion:primary&&guitarIds.has(primary.id)&&primary.totalNotes>0?CALIBRATION_VERSION:null}
}

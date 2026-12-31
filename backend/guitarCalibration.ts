import {profile} from "./benchFeatures.ts";
import {model} from "./benchModel.ts";
export const CALIBRATION_VERSION="2026-12-30-motion";
const clamp=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));

function align(raw:number){
 const knots=model.knots;
 for(let i=1;i<knots.length;i++){
  const [x,y]=knots[i],[a,b]=knots[i-1];
  if(raw<=x)return .2*raw+.8*(b+(y-b)*(raw-a)/(x-a));
 }
 return 8.75;
}
export function calibrateGuitar(a:any,parts:any[]=[a]){
 if(!a.totalNotes)return {autoDifficulty:0,starRating:0};
 const {x,max,mean}=profile(a,parts);
 const raw=x.reduce((sum,v,i)=>{
  const combined=.35*v+.45*max[i]+.20*mean[i];
  return sum+model.w[i]*clamp((combined-model.mu[i])/model.sd[i],-4,4);
 },model.base);
 if(!Number.isFinite(raw))throw Error("Invalid guitar metrics");
 const autoDifficulty=Math.round(clamp(align(raw),1,8.75)*16/9*100)/100;
 const {one,four,attacks}=a.motion;
 // The displayed speed and stamina are descriptive, not regression weights.
 const breakdown={...a.breakdown,speed:clamp(one[2]/16*100,0,100),stamina:clamp(four[1]/12*100,0,100)};
 const included=parts.filter(t=>t.motion.attacks>=Math.max(16,attacks*.08));
 return {legacyAutoDifficulty:a.autoDifficulty,projectedDifficulty:raw*16/9,autoDifficulty,
  starRating:autoDifficulty*9/16,calibrationVersion:CALIBRATION_VERSION,breakdown,
  confidence:Math.min(1,attacks/80)*Math.min(1,a.durationSec/20),
  guitarParts:included.length||1};
}

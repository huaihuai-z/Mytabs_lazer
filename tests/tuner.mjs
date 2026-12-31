import assert from 'node:assert/strict';
import {detector,frequency,cents,closest,fromTrack,instruments,presets} from '../frontend/src/components/tuning.mjs';
let count=0,maxError=0;
for(const rate of [44100,48000,96000]){
    const d=detector(rate);
    const x=new Float32Array(d.size);
    assert.equal(d.detect(x).hz,0);
    let seed=1;
    const noise=()=>((seed=seed*16807%2147483647)/2147483647-.5);
    for(let i=0;i<x.length;i++)x[i]=noise();
    assert.equal(d.detect(x).hz,0);
    // Dominant second harmonic, including on a newly allocated detector.
    for(const n of [23,28,35,40]){
        for(let i=0;i<x.length;i++){
            const a=i/rate*frequency(n)*2*Math.PI;
            x[i]=.025*Math.sin(a)+.2*Math.sin(2*a);
        }
        assert(Math.abs(cents(detector(rate).detect(x).hz,n))<1);
    }
    for(let midi=12;midi<=76;midi++)for(const offset of [-22,0,18]){
        const f=frequency(midi+offset/100);
        for(let i=0;i<x.length;i++){
            const t=i/rate,a=t*f*2*Math.PI;
            x[i]=(.12*Math.sin(a)+.09*Math.sin(2*a)+.06*Math.sin(3*a))*Math.exp(-1.4*t)+.001*noise();
        }
        const value=d.detect(x).hz;
        const error=Math.abs(cents(value,midi)-offset);
        maxError=Math.max(maxError,error);
        assert(error<1.5,JSON.stringify({rate,midi,offset,value,error}));
        count++;
    }
}
for(const [id,{standard}] of Object.entries(instruments)){
    const staff={stringTuning:{tunings:standard.slice().reverse()},capo:2};
    assert.deepEqual(fromTrack({staves:[staff]}),{instrument:id,notes:standard,capo:2});
    for(const p of presets(id)){
        assert.equal(p.notes.length,standard.length);
        p.notes.forEach((n,i)=>assert.equal(closest(frequency(n,432),p.notes,432),i));
    }
}
assert.equal(fromTrack({staves:[{isPercussion:true}]}),null);
console.log('PASS simulated pitches',count,'max error',maxError.toFixed(3),'cents');

import assert from 'node:assert/strict';
import { CursorClock } from '../frontend/src/pages/cursorClock.mjs';
for(const hz of [60,120,144,240]) {
    const rate=108*.016, step=1000/hz;
    const c=new CursorClock(0,0);
    let prev=0, audio=0;
    for(let i=1;i<=hz*6;i++) {
        const t=i*step;
        if(t>=audio+64){
            audio+=64;
            c.sample(Math.round(audio*rate),t,rate);
        }
        const tick=c.read(t,rate);
        assert(tick>prev && tick-prev<=step*rate*1.27);
        assert(Math.abs(tick/rate-t)<step+2);
        prev=tick;
    }
    c.sample(300,6010,rate,true);
    assert.equal(c.read(6010,rate),300);
    c.sample(15,6020,rate);
    assert.equal(c.read(6020,rate),15);
    assert.equal(c.read(6050,rate,30),30);
    c.sample(15,6310,rate);
    assert(c.read(7000,rate)<=15+rate*155);
    c.sample(8100,7100,rate);
    assert.equal(c.read(7100,rate),8100);
}
console.log('PASS display clock, 60-240 Hz, seek, loop, range, stall and recovery');

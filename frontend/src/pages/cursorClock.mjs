// Playback notifications arrive in audio blocks. Keep a separate display
// clock so visual smoothing never changes transport, loops or note timing.
export class CursorClock {
    constructor(tick, now) {
        this.tick = this.anchor = tick;
        this.at = this.frame = now;
    }
    sample(tick, now, rate, seek = false) {
        if (seek || tick < this.anchor || now - this.at > 300 ||
            Math.abs(tick - this.tick) > rate * 235) {
            this.tick = tick;
            this.frame = now;
        } else if (this.anchor === tick) {
            return; // repeated timestamps must not advance a stalled player
        }
        this.anchor = tick;
        this.at = now;
    }
    read(now, rate, end = Infinity) {
        const elapsed = Math.max(0, now - this.frame);
        this.frame = now;
        const target = this.anchor + Math.min(155, Math.max(0,now-this.at))*rate;
        const predicted = this.tick + elapsed*rate;
        // Correct jitter gradually, without reversing between audio packets.
        const correction = (target-predicted) * -Math.expm1(-elapsed/145);
        const limit = elapsed*rate*.26;
        const next = elapsed>240 ? target : predicted+Math.max(-limit, Math.min(limit,correction));
        this.tick = Math.min(end, Math.max(this.tick, Math.min(next,this.anchor+155*rate)));
        return this.tick;
    }
}

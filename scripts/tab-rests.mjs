// Applied only to the renderer. GP source, playback events and voice indices stay intact.
export function findTabPlaceholders(staff) {
    const hidden = new Set();
    if (!staff || staff.isPercussion || staff.bars.length < 4) return hidden;
    for (let i=1; i<staff.bars[0].voices.length; i++) {
        const redundant = staff.bars.every(bar => {
            const beats = bar.voices[i]?.beats;
            if (beats?.length !== 1 || !bar.voices[0]?.beats.length) return false;
            const b = beats[0];
            return b.isRest && !b.isEmpty && !b.isFullBarRest && b.duration === 4 &&
                b.displayStart === 0 && !b.dots && !b.graceType && !b.slashed &&
                !b.text && !b.chordId && !b.lyrics?.length && !b.automations?.length &&
                !b.fermata && !b.hasTuplet && !Number.isFinite(b.restDisplayTone) &&
                bar.masterBar.timeSignatureNumerator * 4 > bar.masterBar.timeSignatureDenominator;
        });
        if (redundant) hidden.add(i);
    }
    return hidden;
}

// A real rest in an active voice needs its own horizontal space beside a
// simultaneous fret stack. Keep the shared time anchor over the frets.
export function tabRestInset(beat, width, fontSize) {
    const bar=beat.voice.bar;
    if (!bar.isMultiVoice || beat.isEmpty || bar.staff.isPercussion) return 0;
    const center=Math.floor((bar.staff.tuning.length-1)/2);
    let digits=0;
    for (const v of bar.voices) {
        if (v === beat.voice) continue;
        for (const other of v.beats) {
            if (other.displayStart !== beat.displayStart || other.isRest) continue;
            for (const note of other.notes) {
                if (note.isVisible && Math.abs(bar.staff.tuning.length-note.string-center)<=1)
                    digits=Math.max(digits, String(note.fret).length);
            }
        }
    }
    return digits ? width/2 + fontSize*(0.45*digits+0.32) : 0;
}

export function patchTabRests(code) {
    const entry="for (const index of this.bar.filledVoices) this.createVoiceGlyphs(this.bar.voices[index]);";
    const anchor="else if (this.restGlyph) this.onTimeX = this.restGlyph.x + this.restGlyph.width / 2;";
    for(const needle of [entry,anchor])if(code.split(needle).length!==2)throw Error("Check alphaTab rest layout: "+needle);
    return code.replace(entry,()=>`{
        const staff=this.bar.staff;
        const cache=mtSilentVoices;
        if(!cache.has(staff))cache.set(staff,findTabPlaceholders(staff));
        for (const index of this.bar.filledVoices)
            if(!cache.get(staff).has(index))this.createVoiceGlyphs(this.bar.voices[index]);
    }`).replace(anchor,()=>`else if(this.restGlyph){
        const gap=tabRenderer.showRests ? tabRestInset(this.container.beat,this.restGlyph.width,tabRenderer.resources.tablatureFont.size) : 0;
        this.width+=gap;
        this.computedWidth+=gap;
        this.onTimeX=this.restGlyph.x+this.restGlyph.width/2+gap;
    }`)+"\n"+findTabPlaceholders.toString()+"\n"+tabRestInset.toString()+"\nconst mtSilentVoices=new WeakMap();\n";
}

// Local playback adapter for alphaTab 1.8.x. No changes to score objects,
// soundfonts, exported files, generator prototypes, or external recordings.
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const smooth=t=>t*t*(3-2*t);
const endOf=points=>points?.[points.length-1]?.value ?? 0;
function anchors(points){
    return (points||[]).filter(p=>Number.isFinite(p.value)&&Number.isFinite(p.offset))
        .map(p=>({x:clamp(p.offset/60,0,1),y:p.value})).sort((a,b)=>a.x-b.x);
}

// Shape-preserving cubic Hermite interpolation. Extrema and plateaus have
// zero velocity. Collinear samples within a slide stay continuous.
function curve(list,fallback=0){
    if(!list.length)return ()=>fallback;
    const slopes=list.map((p,i)=>{
        if(!i||i===list.length-1)return 0;
        const a=list[i-1],b=list[i+1];
        if(p.x<=a.x||p.x>=b.x)return 0;
        const l=(p.y-a.y)/(p.x-a.x),r=(b.y-p.y)/(b.x-p.x);
        return l*r<=0?0:2*l*r/(l+r);
    });
    return x=>{
        if(x<list[0].x)return list[0].y;
        for(let i=1;i<list.length;i++){
            const a=list[i-1],b=list[i];
            if(x>=b.x)continue;
            const w=b.x-a.x;
            const t=(x-a.x)/w;
            return a.y+(b.y-a.y)*smooth(t)+w*t*(1-t)*((1-t)*slopes[i-1]-t*slopes[i]);
        }
        return list[list.length-1].y;
    };
}

function previousBend(n){
    let origin=n.tieOrigin;
    for(let i=0;origin && i<256;i++,origin=origin.tieOrigin){
        if(origin.hasBend)return endOf(origin.bendPoints);
    }
    return 0;
}

function pitchShape(at,n,ms,mode,slideSettings){
    const {BendStyle,BendType,VibratoType,WhammyType}=at.model;
    const beat=n.beat;
    const bp=anchors(n.hasBend?n.bendPoints:null);
    const wp=anchors(beat.hasWhammyBar?beat.whammyBarPoints:null);
    const basic=[BendType.Bend,BendType.Release,BendType.PrebendBend,BendType.PrebendRelease];
    if(bp.length===2 && basic.includes(n.bendType) && bp[0].x===0 && bp[1].x===1){
        const size=Math.abs(bp[1].y-bp[0].y)/2;
        if(n.bendStyle===BendStyle.Fast)bp[1].x=Math.min(1,72/ms);
        else if(mode==="natural" && n.bendStyle===BendStyle.Default){
            const release=bp[1].y<bp[0].y;
            const rise=clamp(76+size*29+ms*.066,90,release?270:235);
            bp[1].x=Math.min(.94,rise*(release?1.18:1)/ms);
        }
    }
    if(beat.whammyStyle===BendStyle.Fast && wp.length>1 && beat.whammyBarType!==WhammyType.Custom){
        const dip=beat.whammyBarType===WhammyType.Dip;
        const width=Math.min(1,(dip?155:95)/ms);
        for(const p of wp)p.x=(dip?0:1-width)+p.x*width;
    }
    const bend=curve(bp,previousBend(n)),bar=curve(wp);
    const vib=n.vibrato||beat.vibrato||n.tieOrigin?.vibrato||0;
    const wide=vib===VibratoType.Wide;
    const rise=bp.findIndex((p,i)=>i>0 && p.y!==bp[0].y);
    const delayed=rise>0?bp[rise].x*ms:0;
    const vibStart=Math.min(ms,Math.max(n.isTieDestination?0:57,delayed));
    const {SlideInType:In,SlideOutType:Out}=at.model;
    const span=slideSettings.simpleSlidePitchOffset;
    const simple=clamp(slideSettings.simpleSlideDurationRatio,.001,1);
    const shift=clamp(slideSettings.shiftSlideDurationRatio,0,.999);
    const entry=n.slideInType===In.IntoFromAbove?span:n.slideInType===In.IntoFromBelow?-span:0;
    const exit=n.slideOutType===Out.OutUp?span:n.slideOutType===Out.OutDown?-span:0;
    const linked=n.slideTarget&&(n.slideOutType===Out.Shift||n.slideOutType===Out.Legato);
    const target=linked?2*(n.slideTarget.calculateRealValue(false,true)-n.calculateRealValue(false,true)):0;
    const natural=mode==="natural";
    // Short shifts keep their initial note. Let larger moves travel longer,
    // while reserving a small landing before the next pick attack.
    const distance=Math.abs(target)/2;
    const landing=natural&&linked?Math.min(.055,8/ms):0;
    const travel=natural?Math.min(.74,(35+17*Math.sqrt(distance)+5*distance)/ms):1-shift;
    const from=1-landing-travel;
    const edge=natural?Math.min(.42,82/ms):simple;
    function glide(t,delta){
        t=clamp(t,0,1);
        if(!natural||t===0||t===1)return t;
        // A finger crosses discrete frets. Soften the transitions, reducing
        // the ripple when individual frets pass too fast to resolve.
        const u=smooth(t),frets=Math.abs(delta)*.5;
        if(frets<1||!Number.isInteger(frets))return u;
        const w=ms*(linked?travel:edge)/frets;
        return u-.58*clamp((w-5)/14,0,1)*Math.sin(2*Math.PI*u*frets)/(2*Math.PI*frets);
    }
    const pitch=x=>{
        // Bend points use quarter tones. Bar movement is applied only once,
        // never via both a channel wheel and a note wheel.
        let value=bend(x);
        if(entry&&x<edge)value+=entry*(1-glide(x/edge,entry));
        if(exit&&x>1-edge)value+=exit*glide((x-1+edge)/edge,exit);
        if(linked&&x>from)value+=(target-value)*glide((x-from)/travel,target-value);
        value+=bar(x);
        const t=x*ms-vibStart;
        if(vib && t>0){
            const env=smooth(clamp(t/75,0,1))*smooth(clamp((ms-x*ms)/36,0,1));
            // A gradual onset avoids an abrupt jump to full vibrato depth.
            const drift=mode==="natural" ? .035*Math.sin(t*.006):0;
            const phase=(t*.001*(wide?5.15:5.85)+drift)*2*Math.PI;
            const cents=wide?48:20;
            const movement=beat.vibrato||bp.length||n.isTieDestination ?
                Math.sin(phase) : (1-Math.cos(phase))*.5;
            value+=movement*env*cents/50;
        }
        return value;
    };
    const knots=[...bp,...wp].map(p=>p.x);
    if(linked)knots.push(from,1-landing);
    if(entry)knots.push(edge);
    if(exit)knots.push(1-edge);
    return {pitch,knots};
}

function playable(track){
    return track.staves.some(s=>!s.isPercussion && s.tuning?.length &&
        s.bars.some(b=>b.voices.some(v=>v.beats.some(beat=>
            beat.hasWhammyBar||beat.vibrato||beat.notes.some(n=>n.hasBend||n.vibrato||n.slideInType||n.slideOutType||n.hammerPullOrigin)))));
}

function emitCurve(at,writer,n,start,duration,bpm,key,ch,mode,slideSettings,base=0){
    const track=n.beat.voice.bar.staff.track.index;
    const ms=Math.max(1,duration*60000/(960*(bpm||120)));
    const {pitch,knots}=pitchShape(at,n,ms,mode,slideSettings);
    const moving=n.slideInType||n.slideOutType;
    const steps=Math.min(4096,Math.ceil(ms/(moving?2:4)),duration);
    const times=new Set([0,duration]);
    for(let i=1;i<steps;i++)times.add(Math.round(duration*i/steps));
    for(const x of knots)times.add(Math.round(x*duration));
    let last=-1;
    for(const t of Array.from(times).sort((a,b)=>a-b)){
        const value=clamp(Math.round(8192+(base+pitch(t/duration))*256),0,16383);
        if(value===last)continue;
        if(!Number.isFinite(value))throw Error("无效弯音值");
        writer.addNoteBend(track,start+t,ch,key,value);
        last=value;
    }
}

// Play the same repeat/tempo/tuplet logic through a private generator. Use a
// linear sink; inserting many bends into a sorted MIDI list is quadratic.
// Leave the original file untouched unless identity of note events is verified.
export function applyGuitarPitch(at,score,settings,file,mode="natural"){
    if(mode==="native" || !score?.tracks || file.tracks.length!==1)return 0;
    const changed=new Set(score.tracks.filter(playable).map(t=>t.index));
    if(!changed.size)return 0;
    const {MidiFileGenerator,AlphaSynthMidiFileHandler,MidiEventType:E}=at.midi;
    const events=[];
    const sink=new at.midi.MidiFile();
    sink.addEvent=e=>{
        if(changed.has(e.track)){
            if(e.type===E.PitchBend)return;
            // Some native grace/dead-note effects exceed the unsigned MIDI 2 range.
            if(e.type===E.PerNotePitchBend)e.value=clamp(e.value,0,0xffffffff);
        }
        events.push(e);
    };
    const writer=new AlphaSynthMidiFileHandler(sink);
    const gen=new MidiFileGenerator(score,settings,writer);
    gen.applyTranspositionPitches=false;
    const original=gen._generateNote;
    if(!original||!gen._getNoteDuration||!gen._determineChannel)throw Error("不兼容的 MIDI 生成器");
    let count=0;
    const addPitch=writer.addNoteBend.bind(writer);
    const skip=()=>{};
    // AlphaSynth addresses the sounding voice by its first key/channel.
    // Legato targets and ties do not have their own NoteOn event.
    function soundingOrigin(note){
        let root=note;
        for(let i=0;i<256;i++){
            const prev=root.tieOrigin||(root.slideOrigin?.slideOutType===at.model.SlideOutType.Legato?root.slideOrigin:null);
            if(!prev||prev===root||prev.beat.voice.bar.staff!==note.beat.voice.bar.staff)break;
            root=prev;
        }
        return root;
    }
    gen._generateNote=function(n,beatStart,beatDuration,bpm,brush,rasgueado){
        const staff=n.beat.voice.bar.staff,track=staff.track;
        const guitar=changed.has(track.index)&&!staff.isPercussion&&n.isStringed;
        const expressive=n.slideInType||(n.slideOutType>0&&n.slideOutType<=at.model.SlideOutType.OutDown)||n.hasBend||n.beat.hasWhammyBar||n.vibrato||n.beat.vibrato||n.tieOrigin?.vibrato;
        if(!guitar||!expressive||n.isDead||n.isTrill||n.beat.hasRasgueado||n.ornament){
            original.call(this,n,beatStart,beatDuration,bpm,brush,rasgueado);
            return;
        }
        const offset=!rasgueado && n.string<=brush.length ? brush[n.string-1]:0;
        const duration=Math.max(1,Math.round(this._getNoteDuration(n,beatDuration,bpm).noteOnly-offset));
        const root=soundingOrigin(n);
        const key=root.calculateRealValue(false,true),ch=this._determineChannel(track,root);
        const base=2*(n.calculateRealValue(false,true)-key);
        emitCurve(at,writer,n,beatStart+offset,duration,bpm,key,ch,mode,settings.player.slide,base);
        count++;
        // Keep the library's articulation, channel assignment and note lengths.
        writer.addNoteBend=skip;
        try{original.call(this,n,beatStart,beatDuration,bpm,brush,rasgueado)}
        finally{writer.addNoteBend=addPitch}
    };
    // Bind each played occurrence to its emitted events, including repeats.
    // A tied or legato continuation contributes bends to the same voice.
    const voices=[],latest=new Map(),links=[];
    const render=gen._generateNote;
    if(mode==="natural")gen._generateNote=function(n,...args){
        const begin=events.length;
        render.call(this,n,...args);
        const staff=n.beat.voice.bar.staff;
        if(!changed.has(staff.track.index)||staff.isPercussion||!n.isStringed)return;
        const root=soundingOrigin(n);
        let voice=latest.get(root);
        if(root===n){
            latest.delete(n);
            const pair=[];
            for(let i=begin;i<events.length;i++){
                const e=events[i];
                if(e.type===E.NoteOn||e.type===E.NoteOff)pair.push(e);
            }
            if(pair.length!==2||pair[0].type!==E.NoteOn||pair[1].type!==E.NoteOff)return;
            voice={on:pair[0],off:pair[1],bends:[],joins:[],root:n};
            latest.set(n,voice);
            voices.push(voice);
            const prev=n.slideOrigin||n.hammerPullOrigin;
            const hammer=prev&&prev===n.hammerPullOrigin&&!n.slideOrigin;

            if((hammer||(prev?.slideOutType===at.model.SlideOutType.Shift&&prev.slideTarget===n))&&
               prev.string===n.string&&prev.beat.voice.bar.staff===staff&&
               !n.slideInType&&![prev,n].some(x=>x.isDead||x.isTrill||x.ornament||x.beat.isTremolo||x.beat.hasRasgueado)){
                const prior=latest.get(soundingOrigin(prev));
                if(prior&&prior.off.tick===voice.on.tick&&prior.on.tick<voice.on.tick)
                    links.push([prior,voice,hammer,args[2]]);
            }
        }
        if(voice&&root!==n&&n.slideOrigin?.slideOutType===at.model.SlideOutType.Legato)
            voice.joins.push({tick:args[0]+writer.tickShift,bpm:args[2]});
        if(voice)for(let i=begin;i<events.length;i++){
            const e=events[i];
            if(e.type===E.PerNotePitchBend&&e.channel===voice.on.channel&&e.noteKey===voice.on.noteKey)
                voice.bends.push(e);
        }
    };
    gen.generate();
    events.sort((a,b)=>a.tick-b.tick);
    const native=file.tracks[0].events;
    const isPitch=e=>e.type===E.PitchBend||e.type===E.PerNotePitchBend;
    const originals=new Map();
    let k=0;
    for(let i=0;i<events.length;i++){
        if(isPitch(events[i]))continue;
        while(k<native.length&&isPitch(native[k]))k++;
        const a=native[k++],b=events[i];
        if(!a||a.type!==b.type||a.tick!==b.tick||a.track!==b.track||a.channel!==b.channel||a.noteKey!==b.noteKey)
            throw Error("谱面播放时序不匹配");
        originals.set(b,a);
    }
    if(native.slice(k).some(e=>!isPitch(e)))throw Error("谱面事件数不匹配");
    // Only join contiguous pairs. Keep a fresh attack across rests, repeated
    // pitches, competing unisons and slides outside the synth wheel range.
    const dropped=new Set(),lanes=new Map();
    const lane=e=>e.channel*128+e.noteKey;
    for(const v of voices){
        const id=lane(v.on);
        if(!lanes.has(id))lanes.set(id,[]);
        lanes.get(id).push(v);
    }
    for(const [a,b,hammer,bpm] of links){
        const head=a.head||a;
        const key=head.on.noteKey,channel=head.on.channel;
        const delta=b.on.noteKey-key;
        if(a.on.noteKey===b.on.noteKey||Math.abs(delta)>=16||b.off.tick<=b.on.tick)continue;
        const shift=delta*134217728; // MIDI 2 wheel, +/-16 semitones
        if(b.bends.some(e=>e.value+shift<0||e.value+shift>0xffffffff))continue;
        if(lanes.get(lane(head.on)).some(v=>v!==head&&v!==b&&!v.head&&
            v.on.tick<b.off.tick&&(v.end??v.off.tick)>b.on.tick))continue;
        dropped.add(a.off);
        dropped.add(b.on);
        b.head=head;
        head.end=b.off.tick;
        head.joins.push({tick:b.on.tick,bpm,hammer},...b.joins);
        originals.delete(b.off);
        b.off.channel=channel;
        b.off.noteKey=key;
        for(const e of b.bends){
            e.channel=channel;
            e.noteKey=key;
            e.value+=shift;
        }
    }
    // Local synth-only gain commands follow the voice, never a shared MIDI
    // channel. Include the approach so the landing cannot start a new swell.
    const gains=[];
    for(const head of voices){
        if(head.head||!head.joins.length)continue;
        const on=head.on,end=head.end??head.off.tick;
        let last=on.tick,loss=0;
        for(const {tick,bpm,hammer} of head.joins.sort((a,b)=>a.tick-b.tick)){
            if(tick<=last||tick>=end)continue;
            const tpm=960*(bpm||120)/60000;
            const lead=Math.min((tick-last)*.38,tpm*(hammer?22:62));
            const depth=Math.min(10,loss+(loss?1.7:hammer?3.6:5.2));
            for(const [atTick,db] of [[tick-lead,loss+(depth-loss)*.37],
                [tick-lead*.48,loss+(depth-loss)*.83],[tick,depth],
                [tick+Math.min(tpm*105,(end-tick)*.55),Math.min(10,depth+.85)]]){
                const when=Math.round(atTick);
                if(when<=on.tick||when>=end)continue;
                const e=new at.midi.NoteBendEvent(on.track,when,on.channel,on.noteKey,2147483648);
                e.mtLoss=db;
                gains.push(e);
            }
            last=tick;
            loss=depth;
        }
    }
    if(gains.length){
        for(const e of gains)events.push(e);
        events.sort((a,b)=>a.tick-b.tick);
    }
    file.tracks[0].events=events.filter(e=>!dropped.has(e)).map(e=>originals.get(e)||e);
    return count;
}

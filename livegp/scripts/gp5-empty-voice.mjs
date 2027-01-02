// alphaTab 1.9 only skips four fixed bytes for an empty GP5 voice.
// A placeholder may contain beat text (flag 4), or a GP5 secondary beam byte.
// Consume the complete, simple placeholder; leave complex beats to the full
// reader rather than guessing their binary length. The safety limits remain.
export function skipGpEmptyVoice(data,version){
    const start=data.position;
    const restore=()=>{data.position=start;return false};
    const flags=data.readByte();
    // Empty status, optional dotted rhythm and optional beat annotation.
    if(flags<0||(flags&64)===0||(flags&~69)!==0)return restore();
    const status=data.readByte();
    if(status<0||(status&2)!==0||data.readByte()<0)return restore();
    if(flags&4){
        // gpReadStringIntUnused: ignore 4-byte size, consume byte-sized text.
        for(let i=0;i<4;i++)if(data.readByte()<0)return restore();
        const length=data.readByte();if(length<0)return restore();
        for(let i=0;i<length;i++)if(data.readByte()<0)return restore();
    }
    // A placeholder with encoded notes is not safe to skip.
    if(data.readByte()!==0)return restore();
    if(version>=500){
        const lo=data.readByte(),hi=data.readByte();
        if(lo<0||hi<0)return restore();
        if(((lo|hi<<8)&2048)!==0&&data.readByte()<0)return restore();
    }
    return true;
}
export function patchGpEmptyVoice(engine){
    const start=engine.indexOf("\n\t\t_skipEmptyVoice() {");
    const end=engine.indexOf("\n\t\treadBeat(track, bar, voice) {",start);
    if(start<0||end<0||!engine.slice(start,end).includes("this.data.skip(2)"))throw Error("Check alphaTab GP5 empty-voice integration");
    return engine.slice(0,start)+"\n\t\t_skipEmptyVoice() { return ("+skipGpEmptyVoice.toString()+")(this.data,this._versionNumber); }"+engine.slice(end);
}

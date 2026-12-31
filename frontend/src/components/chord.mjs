const names = "C C♯ D E♭ E F F♯ G A♭ A B♭ B".split(" ");
const pc = n => ((n % 12) + 12) % 12;
export const pitch = n => names[pc(n)];
const patterns = [
    ["5",7], ["",4,7], ["m",3,7], ["dim",3,6], ["aug",4,8],
    ["7",4,7,10], ["maj7",4,7,11], ["m7",3,7,10], ["mMaj7",3,7,11],
    ["m7♭5",3,6,10], ["dim7",3,6,9], ["sus2",2,7], ["sus4",5,7],
    ["6",4,7,9], ["m6",3,7,9], ["7sus4",5,7,10], ["add9",2,4,7],
    ["madd9",2,3,7], ["9",2,4,7,10], ["m9",2,3,7,10], ["maj9",2,4,7,11],
    ["7♭9",1,4,7,10], ["7♯9",3,4,7,10], ["6/9",2,4,7,9],
    ["11",2,4,5,7,10], ["m11",2,3,5,7,10], ["13",2,4,7,9,10]
];
const mask = values => values.reduce((bits,n)=>bits | (1 << pc(n)),0);
const shapes = new Map(patterns.map(([quality,...steps])=>[mask([0,...steps]),quality]));
export function identify(notes){
    const ordered = notes.filter(Number.isFinite).sort((a,b)=>a-b);
    const tones = [...new Set(ordered.map(pc))];
    if (!tones.length) return {name:"休止",tones};
    const bass = tones[0];
    for(const root of tones){
        const quality = shapes.get(mask(tones.map(t=>t-root)));
        if(quality!==undefined) return {root,tones,name:pitch(root)+quality+(root===bass?"":"/"+pitch(bass))};
    }
    return {name:tones.map(pitch).join(" · "),tones};
}

// alphaTab numbers strings from the bass side. Show the played shape,
// including open strings, without inferring extra notes from the chord name.
export function fingerboard(notes,count){
    const frets = Array(count).fill(null);
    for(const n of notes){
        if(Number.isInteger(n.string)&&n.string>=1&&n.string<=count&&Number.isInteger(n.fret)&&n.fret>=0)
            frets[n.string-1]=n.fret;
    }
    const pressed = frets.filter(f=>f>0);
    const high = Math.max(0,...pressed);
    const first = high>5 ? Math.min(...pressed) : 1;
    return {frets,first,rows:Math.max(5,high-first+1)};
}

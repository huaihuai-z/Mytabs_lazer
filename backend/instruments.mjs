// Tuning arrays are physical last-numbered string to first string.
export const ukuleleTunings=[
    {name:"标准调弦 · High G (gCEA)",notes:[67,60,64,69]},
    {name:"Low G (GCEA)",notes:[55,60,64,69]},
    {name:"D 调弦 · High A (aDF♯B)",notes:[69,62,66,71]},
    {name:"D 调弦 · Low A (ADF♯B)",notes:[57,62,66,71]},
    {name:"Baritone · DGBE",notes:[50,55,59,64]}
];
export function isUkuleleTrack(track){
    const staff=track?.staves?.find(s=>!s.isPercussion&&(s.stringTuning?.tunings?.length||s.tuning?.length));
    const strings=staff?.stringTuning?.tunings??staff?.tuning;
    if(strings?.length!==4)return false;
    const label=[track?.name,track?.shortName,staff?.stringTuning?.name].filter(Boolean).join(" ");
    if(/ukulele|ukelele|尤克里里|乌克丽丽|ウクレレ/i.test(label))return true;
    if(/\bbass\b|mandolin|violin|贝斯|曼陀林|小提琴/i.test(label)||track?.playbackInfo?.program>=32&&track.playbackInfo.program<=39)return false;
    const notes=Array.from(strings).reverse();
    return ukuleleTunings.some(t=>t.notes.every((n,i)=>n===notes[i]));
}

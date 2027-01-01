
// Some GPIF exports embed the complete percussion dictionary but address it
// with GM articulation IDs. Indexed kits and actual Latin percussion must
// retain their own maps. Normalize the in-memory score before MIDI generation.
export function normalizeKit(t) {
  const table = t.percussionArticulations;
  if (!t.staves.some(s=>s.isPercussion)) return false;
  const ids = new Set<number>();
  const ties=[];
  for (const st of t.staves) if(st.isPercussion) for (const bar of st.bars) for (const voice of bar.voices)
    for (const beat of voice.beats) for (const note of beat.notes) {
      if(note.isTieDestination && note.tieOrigin){ties.push(note);continue}
      if (Number.isInteger(note.percussionArticulation) && note.percussionArticulation>=0)
        ids.add(note.percussionArticulation);
    }
  // A GP5 tie may omit the drum ID. Resolve chained ties in score order.
  function repairTies(raw){
    for(const n of ties){
      const origin=n.tieOrigin.percussionArticulation;
      if(Number.isInteger(origin) && origin>=0 &&
          (!Number.isInteger(n.percussionArticulation) || (raw && n.percussionArticulation===0)))
        n.percussionArticulation=origin;
    }
  }
  repairTies(false);
  if(!table || table.length<60)return false;
  const keys = [...ids];
  if (keys.some(id=>id<35) || !keys.some(id=>[35,36].includes(id)) ||
      !keys.some(id=>[37,38,40].includes(id)) || !keys.some(id=>[42,44,46,49,51].includes(id))) return false;
  const core=keys.filter(id=>id<=59);
  const wrong=core.filter(id=>table[id]?.outputMidiNumber>59 && table.some(a=>a.id===id && a.outputMidiNumber===id));
  if (wrong.length<3 || wrong.length*2<core.length) return false;
  repairTies(true);
  t.percussionArticulations=[];
  return true;
}

// Preserve authored sections, accept short standalone beat labels, then
// apply per-song user edits. Do not interpret lyrics or playing directions.
export function chapterList(model,custom,length) {
  const map=new Map<number,any>();
  for(const track of model.tracks) for(const h of track.hints || []) {
    const label=h.text?.trim().replace(/^\[(.*)\]$/,"$1").trim();
    if(h.sound || !label || !/^(?:(?:guitar|bass|drum|keyboard|piano|吉他|贝斯|鼓)\s*)?(?:intro|outro|verse|pre[- ]?(?:chorus|verse)|chorus|refrain|bridge|solo|interlude|breakdown|break|riff|ending|coda|前奏|主歌|副歌|间奏|桥段|独奏|尾奏|尾声|过门|导歌)(?:\s*[-#.:]?\s*(?:[a-z]|[0-9]{1,2}|[IVX]+|[一二三四五六七八九]))?$/i.test(label)) continue;
    if(!map.has(h.bar))map.set(h.bar,{bar:h.bar,label,name:label});
  }
  for(const s of model.sections)map.set(s.bar,s);
  for(const [key,value] of Object.entries(custom??{})){
    const bar=Number(key);
    if(Number.isInteger(bar)&&bar>=0&&bar<length&&typeof value==="string"&&value.trim())
      map.set(bar,{bar,label:value.slice(0,48),name:value.slice(0,48),custom:true});
  }
  return [...map.values()].sort((a,b)=>a.bar-b.bar);
}

// Include attacks entirely between two player callbacks, even when their
// sounding duration is shorter than a frame. Don't replay a seek or a rest.
export function drumFrame(rows,tick,voice,previous,windowTicks) {
  let lo=0,hi=rows.length;
  while(lo<hi){const i=(lo+hi)>>>1;if(rows[i].at<=tick)lo=i+1;else hi=i}
  const notes=[],active=[];
  const after=previous!=null && tick>=previous && tick-previous<=windowTicks?previous:tick-1;
  for(let i=lo-1;i>=0;i--){
    const row=rows[i];
    if(row.at<=after && row.maxEnd<=tick)break;
    if(voice>=0&&row.voice!==voice)continue;
    if(!row.note.isTieDestination && (row.at>after||row.end>tick)){notes.push(row.note);active.push(row)}
  }
  return {notes,active,future:[],index:lo};
}

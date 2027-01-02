import { isUkuleleTrack } from "../../backend/instruments.mjs";
import { identify, fingerboard } from "../../frontend/src/components/chord.mjs";
import { fingerings, lastAt } from "./music";
import { projectEvents } from "./performance";

function eligible(t) {
  return t.strings && t.staff.tuning.length >= 4 && t.staff.tuning.length <= 8 &&
    (isUkuleleTrack(t.t) || t.program >= 24 && t.program <= 39 || t.beats.some(({b})=>b.chord?.name && b.notes.some(n=>n.string>0)) || /guitar|bass|吉他|贝[司斯]|ギター|ベース/i.test(t.t.name));
}

function eventsFor(t, voice) {
  const groups = new Map<number, any>();
  for (const {at,b,v} of t.beats) {
    if (voice >= 0 && voice !== v || b.voice.bar.staff !== t.staff) continue;
    if (!groups.has(at)) groups.set(at,{at,notes:[]});
    const group = groups.get(at);
    if (b.chord?.name?.trim()) group.obj = b.chord;
    for (const n of b.notes)
      if (!n.isDead && n.string > 0 && n.fret >= 0) group.notes.push(n);
  }
  const named = [], inferred = [];
  for (const {at,notes,obj} of groups.values()) {
    const f = notes.length > 1 && notes.some(n=>!n.isTieDestination)
      ? fingerboard(notes,t.staff.tuning.length).frets.map(x=>x ?? -1) : null;
    const shape = f?.filter(x=>x>=0).length >= 2 ? f : null;
    if (obj) named.push({at,name:obj.name.trim(),obj,shape});
    else if (shape) {
      const match = identify(notes.map(n=>n.realValue));
      if (match.root != null) inferred.push({at,name:match.name,shape});
    }
  }
  return {named,inferred};
}

export function changes(model,tr,voice,timeline) {
  if (!eligible(tr)) return [];
  const {named,inferred} = eventsFor(tr,voice);
  let source = named;
  // A single repeated label in a full arrangement can be a fragment.
  if (named.length && new Set(named.map(e=>e.name)).size===1 && inferred.length)
    source = [...named,...inferred].sort((a,b)=>a.at-b.at);
  if (!source.length) {
    source = model.chords.filter(c=>c.track!==tr.t.index).map(({at,name})=>({at,name}));
    if (!source.length) source = inferred;
    if (!source.length) {
      for (const track of model.tracks) {
        if (track===tr || !eligible(track)) continue;
        const other = eventsFor(track,-1).inferred;
        if (other.length > source.length) source = other.map(({at,name})=>({at,name}));
      }
    }
  }
  const result = [];
  for (const event of projectEvents(source,timeline,true)) {
    event.name = event.name?.replaceAll("♯","#").replaceAll("♭","b");
    if (event.name !== result.at(-1)?.name) result.push(event);
  }
  return result;
}

export function upcoming(events,tick,p) {
  const i = lastAt(events,tick);
  const loop = p.loop && p.b > p.a;
  let j = i+1;
  if (events[j]?.clear) j++;
  if (!loop || events[j]?.at < p.b) return events[j];
  // When A is in the middle of a chord, that chord resumes at A.
  j = Math.max(0,lastAt(events,p.a));
  while (events[j]?.at < p.b) {
    if (!events[j].clear && events[j].name !== events[i]?.name) return events[j];
    j++;
  }
}

let cache, previous, label, position;
export function preview(model,tr,timeline,p,tick,capo,chordName,asShape,diagram) {
  const box = document.getElementById("chordPreview");
  if (cache?.timeline !== timeline || cache.tr !== tr || cache.voice !== p.voice) {
    cache = {timeline,tr,voice:p.voice,events:changes(model,tr,p.voice,timeline),shapes:new Map()};
    previous = null;
    box.hidden = !cache.events.length;
  }
  if (box.hidden) return;
  const next = upcoming(cache.events,tick,p);
  const current = cache.events[lastAt(cache.events,tick)];
  const event = next ?? (current?.clear ? null : current);
  const caption = document.getElementById("previewCaption");
  const mode = !next && event ? "当前和弦" : "下一和弦";
  if (caption.textContent !== mode) caption.textContent = mode;
  const title = event ? chordName(event.name,asShape) : "—";
  if (event === previous && title === label && position === capo) return;
  previous = event;
  label = title;
  position = capo;
  let f = event?.shape, source = "原谱";
  if (event && !f) {
    const name = chordName(event.name);
    const key = JSON.stringify([name,capo,event.obj?.strings]);
    if (!cache.shapes.has(key))
      cache.shapes.set(key,fingerings({name,obj:event.obj},tr.staff,capo,tr.frets)[0]);
    const choice = cache.shapes.get(key);
    // Unusual GP symbols can be outside the chord dictionary. Only trust
    // an explicit diagram from this track, never another instrument's shape.
    const strings = event.obj?.strings;
    const original = strings?.length === tr.staff.tuning.length &&
      strings.every(n=>Number.isInteger(n) && n>=-1 && n<=tr.frets-capo) &&
      strings.filter(n=>n>=0).length>=2 ? [...strings].reverse() : null;
    f = original ?? choice?.f;
    source = original || choice?.source === "原谱" ? "原谱" : "参考";
  }
  document.getElementById("previewName").textContent = title;
  document.getElementById("previewSource").textContent = f ? source : "";
  document.getElementById("previewShape").innerHTML = f ? diagram(f) : event ? "暂无指法" : "已到末尾";
}

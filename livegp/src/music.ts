import * as Chord from "@tonaljs/chord";
declare const __guitarPositions__: Record<string, Record<string, number[][]>>;
export const pc = (n: number) => ((n % 12) + 12) % 12;
const sharp = "C C# D D# E F F# G G# A A# B".split(" "),
  flat = "C Db D Eb E F Gb G Ab A Bb B".split(" ");
export const pitch = (n: number, flats = false) =>
  (flats ? flat : sharp)[pc(n)];
export function root(s: string) {
  if (!s || !/^([A-G])[#b]*$/.test(s)) return -1;
  return pc(
    sharp.indexOf(s[0]) +
      [...s.slice(1)].reduce((v, k) => v + (k === "#" ? 1 : -1), 0),
  );
}
function normalize(s: string) {
  return s
    .replace(/Ø.*$/, "m7b5")
    .replace("m7M", "mMaj7")
    .replace("7M9", "maj9")
    .replace("7M", "maj7");
}
function chordInfo(name: string) {
  const main = normalize(name.split("/")[0]);
  const special = main.match(/^([A-G][#b]?)(m7\(11\)|m7\(b13\)|\(no5\))$/);
  if (!special) return Chord.get(main);
  const base = Chord.get(special[1] + (special[2] === "(no5)" ? "" : "m7"));
  const intervals =
    special[2] === "(no5)"
      ? ["1P", "3M"]
      : [...base.intervals, special[2] === "m7(11)" ? "11P" : "13m"];
  return { ...base, intervals };
}
export function shift(s: string, n: number, flats = false) {
  return !n
    ? s
    : s.replace(
        /(^|\/)([A-G][#b]?)/g,
        (_, slash, key) => slash + pitch(root(key) + n, flats),
      );
}
export function roman(name: string, key: number, minor: boolean) {
  const c = chordInfo(name);
  if (!c.tonic || root(c.tonic) < 0) return "";
  let i = pc(root(c.tonic) - key),
    r = (
      minor
        ? [
            "I",
            "♭II",
            "II",
            "III",
            "♯III",
            "IV",
            "♭V",
            "V",
            "VI",
            "♯VI",
            "VII",
            "♯VII",
          ]
        : [
            "I",
            "♭II",
            "II",
            "♭III",
            "III",
            "IV",
            "♭V",
            "V",
            "♭VI",
            "VI",
            "♭VII",
            "VII",
          ]
    )[i];
  if (["Minor", "Diminished"].includes(c.quality)) r = r.toLowerCase();
  return (
    r +
    normalize(name)
      .slice(c.tonic.length)
      .split("/")[0]
      .replace(/^m(?!aj)/, "")
      .replace("dim", "°")
  );
}
export function tones(name: string) {
  const c = chordInfo(name);
  return c.intervals.map((iv) => {
    const n = pc(root(c.tonic) + semitone(iv)),
      degree = parseInt(iv);
    const letter = "CDEFGAB"[("CDEFGAB".indexOf(c.tonic[0]) + degree - 1) % 7];
    const diff = pc(n - root(letter));
    return {
      note: letter + (["", "#", "##"][diff] ?? (diff === 11 ? "b" : "bb")),
      pc: n,
      interval:
        (iv.endsWith("d") && ![1, 4, 5].includes(degree)
          ? "♭♭"
          : /m|d/.test(iv)
            ? "♭"
            : iv.endsWith("A")
              ? "♯"
              : "") + degree,
    };
  });
}
function semitone(s: string) {
  const i = (parseInt(s) - 1) % 7;
  return (
    [0, 2, 4, 5, 7, 9, 11][i] +
    (s.endsWith("m")
      ? -1
      : s.endsWith("d")
        ? [0, 3, 4].includes(i)
          ? -1
          : -2
        : s.endsWith("A")
          ? 1
          : 0)
  );
}
export function fingerings(c, st, capo, frets = 24) {
  const set = tones(c.name).map((t) => t.pc),
    bass = c.name.split("/")[1];
  const limit = frets - capo;
  let list = [],
    valid = (f: number[]) => {
      const notes = f.flatMap((x, i) =>
        x < 0 ? [] : [st.tuning.at(-1 - i) + capo + x],
      );
      return (
        notes.length &&
        f.every((x) => x <= limit) &&
        Math.max(...f) - Math.min(...f.filter((x) => x > 0)) <= 4 &&
        notes.every((n) => set.includes(pc(n)) || pc(n) === root(bass)) &&
        (!bass || pc(Math.min(...notes)) === root(bass))
      );
    };
  if (c.obj?.strings?.length === st.tuning.length) {
    const f = [...c.obj.strings].reverse();
    if (valid(f)) list.push({ source: "原谱", f });
  }
  const name = normalize(shift(c.name, -capo)),
    d = chordInfo(name);
  if (st.tuning.join() === "64,59,55,50,45,40" && d.tonic) {
    const key = [
      "C",
      "Csharp",
      "D",
      "Eb",
      "E",
      "F",
      "Fsharp",
      "G",
      "Ab",
      "A",
      "Bb",
      "B",
    ][root(d.tonic)];
    const suffix = name.slice(d.tonic.length) || "major";
    const shapes = __guitarPositions__[key]?.[suffix === "m" ? "minor" : suffix];
    for (const f of Array.isArray(shapes) ? shapes : []) {
      if (valid(f) && !list.some((a) => a.f.join() === f.join()))
        list.push({ source: "参考", f });
    }
  }
  // Search compact four-fret positions on adjacent strings. Validate pitches
  // against the sounding chord, including the actual lowest note in inversions.
  const tuning = [...st.tuning].reverse().map((n) => n + capo);
  if (
    !set.length ||
    set.length > tuning.length ||
    tuning.length > 8 ||
    list.length >= 4
  )
    return list;
  const allowed = new Set([...set, root(bass)]);
  const choices = new Map<string, { f: number[]; cost: number }>();
  for (let start = 1; start <= Math.min(12, limit); start++) {
    const options = tuning.map((open) =>
      [0, start, start + 1, start + 2, start + 3].filter(
        (f) => f <= limit && allowed.has(pc(open + f)),
      ),
    );
    function search(i: number, shape: number[], pressed: number) {
      if (shape.length >= Math.max(2, set.length)) {
        const f = Array(tuning.length).fill(-1);
        f.splice(i - shape.length, shape.length, ...shape);
        const values = shape.map((x, j) => tuning[i - shape.length + j] + x);
        if (set.every((n) => values.some((v) => pc(v) === n)) && valid(f)) {
          const span = pressed
            ? Math.max(...shape) - Math.min(...shape.filter((x) => x > 0))
            : 0;
          const cost =
            span * 2 +
            pressed +
            Math.max(...shape) * 0.55 -
            shape.length * 1.5 +
            (pc(Math.min(...values)) === set[0] ? 0 : 4);
          choices.set(f.join(), { f, cost });
        }
      }
      if (i >= options.length) return;
      for (const fret of options[i]) {
        if (fret && pressed >= 4) continue;
        search(i + 1, [...shape, fret], pressed + Number(fret > 0));
      }
    }
    for (let i = 0; i <= tuning.length - set.length; i++) search(i, [], 0);
  }
  for (const { f } of [...choices.values()].sort((a, b) => a.cost - b.cost)) {
    if (!list.some((a) => a.f.join() === f.join()))
      list.push({ source: "调弦参考", f });
    if (list.length >= 6) break;
  }
  return list;
}
export function lastAt(a: any[], pos: number) {
  let lo = 0,
    hi = a.length;
  while (lo < hi) {
    let m = (lo + hi) >> 1;
    if (a[m].at <= pos) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}
export const current = (a, pos) => a[lastAt(a, pos)];
export function xmlMeta(xml: string) {
  // alphaTab has already parsed the notes. Do not materialize a second DOM
  // for the score body when GPIF uses the standard section order.
  const start = xml.indexOf("<MasterBars>");
  const end = xml.lastIndexOf("</Rhythms>") + "</Rhythms>".length;
  const parser = new DOMParser();
  const compact = start > 0 && end > start && xml.lastIndexOf("</Tracks>") < start &&
    !/<(?:Automation|BackingTrack|Assets)\b/.test(xml.slice(start,end));
  let doc = parser.parseFromString(compact ? xml.slice(0,start) + xml.slice(end) : xml, "application/xml");
  if (compact && doc.querySelector("parsererror")) doc = parser.parseFromString(xml,"application/xml");
  const val = (x, k) => x.querySelector(k)?.textContent?.trim() || "";
  const backing = doc.querySelector("BackingTrack");
  const tracks = Array.from(doc.querySelectorAll("Tracks > Track"), (t) => {
    const defs = Array.from(t.querySelectorAll("Sounds > Sound"));
    const sounds = Array.from(t.querySelectorAll("Automation"))
      .filter((x) => val(x, "Type") === "Sound")
      .map((x) => {
        const [path, name, role] = val(x, "Value").split(";");
        const d = defs.find(
          (d) =>
            val(d, "Name") === name?.trim() &&
            val(d, "Role") === role &&
            val(d, "Path") === path,
        );
        return {
          bar: +val(x, "Bar"),
          pos: +val(x, "Position"),
          name: (d && val(d, "Label")) || name?.trim() || path,
          id: val(x, "Value"),
          visible: val(x, "Visible") !== "false",
          bank: d
            ? ((+val(d, "MSB") & 127) << 7) | (+val(d, "LSB") & 127)
            : null,
          program: d && val(d, "Program") !== "" ? +val(d, "Program") : null,
        };
      });
    const frets = Number(val(t, 'Property[name="FretCount"] Number')) || 24;
    const lyricTexts = Array.from(t.querySelectorAll(":scope > Lyrics > Line"), line => val(line,"Text"));
    return { sounds, frets, lyricTexts };
  });
  if (backing) {
    const asset = [...doc.querySelectorAll("Assets > Asset")].find(
      (a) => a.getAttribute("id") === val(backing, "AssetId"),
    );
    const path =
      asset &&
      (val(asset, "OriginalFilePath") || val(asset, "EmbeddedFilePath"));
    const last = [...doc.querySelectorAll("Automation")]
      .filter((a) => val(a, "Type") === "SyncPoint")
      .at(-1);
    const rate =
      last && +val(last, "OriginalTempo") / +val(last, "ModifiedTempo");
    (tracks as any).backing = {
      name: path?.split(/[\\/]/).pop(),
      muted:
        val(backing, "PlaybackState") === "Mute" ||
        val(backing, "Enabled") === "false",
      padding: +val(backing, "FramePadding"),
      rate: rate > 0 && Number.isFinite(rate) ? rate : 1,
    };
  }
  return tracks;
}
// Match before expanding repeats. Keep the original beat timing and verse slots.
export function bindLyricPhrases(events, texts: string[] = []) {
  const compact = (text:string) => text.normalize("NFC").replace(/\s/g,"");
  texts.forEach((text, slot) => {
    const rows = text.trim().split(/\r\n?|\n/).map(compact);
    if (rows.filter(Boolean).length < 2) return;
    const offsets = new Map<number,number>(), beats = [];
    let stream = "";
    for (const event of events) {
      const part = compact(event.lines[slot] || "");
      if (!part) continue;
      offsets.set(stream.length, beats.length);
      beats.push(event);
      stream += part;
    }
    offsets.set(stream.length, beats.length);
    let cursor = 0, paragraph = 0;
    for (const [index,row] of rows.entries()) {
      if (!row) { paragraph++; continue; }
      // A spoken line may exist only in the text box. Don't skip ahead
      // to a later chorus when the following line matches right here.
      if (!stream.startsWith(row,cursor) && rows[index+1] && stream.startsWith(rows[index+1],cursor)) continue;
      const start = stream.indexOf(row,cursor);
      if (start < 0) continue;
      const end = start + row.length;
      const from = offsets.get(start), to = offsets.get(end);
      if (from == null || to == null) continue;
      const phrase = {paragraph,slot};
      for (let i=from;i<to;i++) (beats[i].phrases ??= [])[slot] = phrase;
      cursor = end;
    }
  });
  return events;
}
export function analyze(score, raw) {
  let chords = new Map(),
    lyrics = new Map(),
    sections = [],
    tracks = [];
  for (const mb of score.masterBars)
    if (mb.section)
      sections.push({
        bar: mb.index,
        marker: mb.section.marker?.trim(),
        label:
          [mb.section.marker, mb.section.text].filter(Boolean).join(" ") ||
          String(mb.index + 1),
        name: mb.section.text || mb.section.marker,
      });
  for (const t of score.tracks) {
    const staff = t.staves[0],
      drum = staff.isPercussion || t.isPercussion,
      strings = !drum && staff.showTablature;
    const beats = [],
      trackLyrics = new Map(),
      hints = [],
      bars = [],
      voices = new Set<number>(),
      sounds = raw[t.index]?.sounds || [];
    let max = 0;
    for (const st of t.staves)
      for (const bar of st.bars) {
        bars.push({
          st,
          bar,
          voices: bar.voices,
          key: bar.keySignature,
          display: st.displayTranspositionPitch,
        });
        for (const v of bar.voices)
          for (const b of v.beats) {
            const at = b.absolutePlaybackStart;
            if (!b.isEmpty) voices.add(v.index);
            if (b.chord?.name && !chords.has(at))
              chords.set(at, {
                at,
                name: b.chord.name,
                obj: b.chord,
                track: t.index,
              });
            const lines = b.lyrics?.filter(Boolean);
            if (lines?.length) {
              if (!trackLyrics.has(at))
                trackLyrics.set(at,{at,bar:bar.index,lines:[...b.lyrics]});
              const previous = lyrics.get(at)?.lines ?? [];
              const unique = [...new Set([...previous, ...lines])];
              lyrics.set(at, {
                at,
                lines: unique,
                text: unique.join(" / "),
                bar: bar.index,
              });
            }
            if (b.text) hints.push({ at, text: b.text, bar: bar.index });
            for (const n of b.notes)
              if (n.fret >= 0) max = Math.max(max, n.fret);
            beats.push({
              at,
              b,
              v: v.index,
              end: at + Math.max(b.playbackDuration, 1),
            });
          }
      }
    beats.sort((a, b) => a.at - b.at);
    for (const s of sounds) {
      const mb = score.masterBars[s.bar];
      if (!mb) continue;
      // GPIF Sound positions use quarter-note units. The importer can attach a
      // change in the middle of the bar to the first beat of the first voice.
      const offset = Math.max(
        0,
        Math.min(mb.calculateDuration(), Math.round(s.pos * 960)),
      );
      const candidates = t.staves.flatMap(
        (st) => st.bars[s.bar]?.voices.flatMap((v) => v.beats) ?? [],
      );
      const beat =
        candidates.find((b) => b.displayStart === offset && !b.isEmpty) ??
        candidates.find((b) => b.playbackStart === offset);
      s.at = mb.start + (beat?.playbackStart ?? offset);
      s.program ??=
        beat?.automations.find((a) => a.type === 2)?.value ??
        t.playbackInfo.program;
      if (
        beat &&
        s.visible &&
        s.at > 0 &&
        s.name &&
        !beat.text?.includes(s.name)
      )
        beat.text = [beat.text, s.name].filter(Boolean).join(" · ");
      if (s.visible && !hints.some((h) => h.at === s.at && h.text === s.name))
        hints.push({ at: s.at, text: s.name, bar: s.bar, sound: true });
    }
    for (let j = sounds.length - 1; j >= 0; j--)
      if (!Number.isFinite(sounds[j].at)) sounds.splice(j, 1);
    sounds.sort((a, b) => a.at - b.at);
    tracks.push({
      t,
      staff,
      strings,
      drum,
      bars,
      beats,
      lyricEvents: bindLyricPhrases([...trackLyrics.values()].sort((a,b)=>a.at-b.at), raw[t.index]?.lyricTexts),
      voices: [...voices].sort(),
      sounds,
      hints: hints.sort((a, b) => a.at - b.at),
      max,
      frets: Math.max(max + staff.capo, raw[t.index]?.frets || 24),
      balance: t.playbackInfo.balance,
      program: t.playbackInfo.program,
    });
  }
  const sorted = (m) => [...m.values()].sort((a, b) => a.at - b.at);
  return { tracks, chords: sorted(chords), lyrics: sorted(lyrics), sections };
}
export function windowStart(
  numbers: number[],
  start: number,
  width: number,
  max: number,
) {
  if (!numbers.length) return start;
  let lo = numbers[0],
    hi = lo;
  for (const n of numbers) {
    if (Math.max(n, hi) - Math.min(n, lo) >= width) break;
    lo = Math.min(lo, n);
    hi = Math.max(hi, n);
  }
  if (lo >= start && hi < start + width) return start;
  return Math.max(
    0,
    Math.min(max - width + 1, Math.floor((lo + hi - width + 1) / 2)),
  );
}


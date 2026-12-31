export interface Preset {
  bank: number;
  program: number;
  name: string;
}
export const patchId = ({ bank, program }) => bank * 128 + program;
export const patchName = (p: Preset) =>
  p.name + " · B" + p.bank + " / P" + p.program;

// Walk RIFF lists instead of scanning the sample bytes for a text marker.
export function readPresets(bytes: Uint8Array) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder("windows-1252");
  const tag = (i: number) => decoder.decode(bytes.subarray(i, i + 4));
  if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "sfbk")
    throw Error("不是有效的 SoundFont");
  const result: Preset[] = [];
  function walk(start: number, end: number, pdta = false) {
    if (end > bytes.length) throw Error("音色库数据不完整");
    for (let i = start; i + 8 <= end;) {
      const length = data.getUint32(i + 4, true),
        next = i + 8 + length;
      if (next > end) throw Error("音色库数据块越界");
      if (!pdta && tag(i) === "LIST" && tag(i + 8) === "pdta")
        walk(i + 12, next, true);
      if (pdta && tag(i) === "phdr") {
        if (length % 38) throw Error("预设表格式不正确");
        // phdr ends in a terminal EOP record.
        for (let j = i + 8; j < next - 38; j += 38) {
          const program = data.getUint16(j + 20, true),
            bank = data.getUint16(j + 22, true);
          const name = decoder
            .decode(bytes.subarray(j, j + 20))
            .split("\0")[0]
            .trim();
          if (program < 128 && bank <= 16383)
            result.push({ bank, program, name: name || "Program " + program });
        }
      }
      i = next + (length & 1);
    }
  }
  walk(12, 8 + data.getUint32(4, true));
  if (!result.length) throw Error("未找到可用的音色预设");
  return result.sort((a, b) => a.program - b.program || a.bank - b.bank);
}

export function presetFor(index: Map<number, Preset>, track, mix, sound) {
  const base = sound?.program ?? track.program;
  const bank = track.drum
    ? 128
    : (sound?.bank ?? track.t.playbackInfo.bank ?? 0);
  const choice =
    mix.policy === "整轨锁定"
      ? mix.lock
      : mix.policy === "指定替换"
        ? mix.replace[sound?.id ?? "default"]
        : undefined;
  // v0.2 stored only the program number. Preserve those choices in bank zero.
  const requested =
    choice == null
      ? null
      : track.drum && choice < 128
        ? 16384 + choice
        : choice;
  const override = index.get(requested);
  const original =
    index.get(bank * 128 + base) ?? index.get((track.drum ? 16384 : 0) + base);
  const preset =
    override ??
    original ??
    index.get(track.drum ? 16384 : 0) ??
    [...index.values()].find((p) => (p.bank === 128) === track.drum);
  return {
    preset: preset ?? { bank, program: base, name: "Program " + base },
    missing: requested != null && !override,
  };
}

export function soundChanges(track, timeline) {
  const result = [];
  const byBar = new Map<number, any[]>();
  for (const s of track.sounds) {
    if (!byBar.has(s.bar)) byBar.set(s.bar, []);
    byBar.get(s.bar).push(s);
  }
  let previous = -1;
  for (const mb of timeline) {
    const i = mb.masterBar.index,
      base = mb.masterBar.start;
    const events = byBar.get(i) || [];
    // On a backwards jump restore the preset in force at this passage's entrance.
    if ((i <= previous || previous < 0) && !events.some((s) => s.at === base)) {
      const last = track.sounds.filter((s) => s.at <= base).at(-1);
      result.push({
        ...last,
        id: last?.id ?? "default",
        at: mb.start,
        restored: true,
      });
    }
    for (const s of events) result.push({ ...s, at: mb.start + s.at - base });
    previous = i;
  }
  return result;
}

// Preset names and ordering do not affect the MIDI program numbers.
export function needsNewPrograms(tracks, mix, index: Map<number, Preset>) {
  return tracks.some(track => {
    const m = mix(track.t.index);
    return track.performanceSounds?.some(s => s.sentPatch != null &&
      s.sentPatch !== patchId(presetFor(index, track, m, s).preset));
  });
}

export function programMidi(
  A,
  file,
  tracks,
  timeline,
  mix,
  index: Map<number, Preset>,
) {
  const replacements = new Set<number>();
  const changes = [];
  const shift = file.tickShift || 0;
  for (const track of tracks) {
    const i = track.t.index,
      m = mix(i),
      pi = track.t.playbackInfo;
    const steps = (track.performanceSounds = soundChanges(track, timeline));
    if (!track.sounds.length && m.policy === "原谱") continue;
    replacements.add(i);
    for (const s of steps) {
      const { preset } = presetFor(index, track, m, s);
      s.sentPatch = patchId(preset);
      const when = Math.max(0, Math.round(s.at + shift));
      for (const ch of new Set([pi.primaryChannel, pi.secondaryChannel])) {
        changes.push(
          new A.midi.ControlChangeEvent(i, when, ch, 0, preset.bank >> 7),
          new A.midi.ControlChangeEvent(i, when, ch, 32, preset.bank & 127),
          new A.midi.ProgramChangeEvent(i, when, ch, preset.program),
        );
      }
    }
  }
  // Keep bank selection and program change ahead of note-on at the same tick.
  for (const lane of file.tracks)
    lane.events = lane.events.filter(
      (e) =>
        !replacements.has(e.track) ||
        !(e.type === 192 || (e.type === 176 && [0, 32].includes(e.controller))),
    );
  for (const e of changes) file.addEvent(e);
  for (const lane of file.tracks) {
    const rank = (e) =>
      e.type === 176 && [0, 32].includes(e.controller)
        ? 0
        : e.type === 192
          ? 1
          : 2;
    lane.events.sort((a, b) => a.tick - b.tick || rank(a) - rank(b));
  }
}


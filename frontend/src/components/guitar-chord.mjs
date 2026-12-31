/* ============================================================
 * guitar-chord.js — 6 弦标准调弦 (E A D G B E) 和弦推导与指法搜索
 *
 * 基于 youngdro《吉他和弦推导算法》(juejin.cn/post/6844903633012817927) 重构:
 *  1. 底层改用 MIDI 半音数运算，消除简谱字符串/等音名的歧义；
 *  2. 和弦命名改用「音程模板表」，修正原文 7#5 与 aug7 的乐理错误；
 *  3. 保留原文「逐弦递归 + 把位窗口 + 三重过滤」主框架，补齐斜杠和弦、
 *     转调、按和弦名反查、SVG 字符串输出等弹唱创作所需能力。
 *
 * Mytabs-lazer adapts the supplied guitar-chord.js to ES modules.
 * Search uses sounding MIDI bass, explicit muted strings and bounded windows.
 * ============================================================ */
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  // 1 弦(E4) → 6 弦(E2)，与你常用的 6 弦标准调弦一致
  const STANDARD_TUNING = [64, 59, 55, 50, 45, 40];

  // 音程模板：按「相对根音的半音集合」定义和弦，按常见度从高到低排列
  const CHORD_TYPES = [
    { suffix: '',       intervals: [0, 4, 7],        label: '大三和弦' },
    { suffix: 'm',      intervals: [0, 3, 7],        label: '小三和弦' },
    { suffix: '7',      intervals: [0, 4, 7, 10],    label: '属七和弦' },
    { suffix: 'maj7',   intervals: [0, 4, 7, 11],    label: '大七和弦' },
    { suffix: 'm7',     intervals: [0, 3, 7, 10],    label: '小七和弦' },
    { suffix: 'sus4',   intervals: [0, 5, 7],        label: '挂四和弦' },
    { suffix: 'sus2',   intervals: [0, 2, 7],        label: '挂二和弦' },
    { suffix: 'aug',    intervals: [0, 4, 8],        label: '增三和弦' },
    { suffix: 'dim',    intervals: [0, 3, 6],        label: '减三和弦' },
    { suffix: 'dim7',   intervals: [0, 3, 6, 9],     label: '减七和弦' },
    { suffix: 'm7b5',   intervals: [0, 3, 6, 10],    label: '半减七和弦' },
    { suffix: 'mM7',    intervals: [0, 3, 7, 11],    label: '小大七和弦' },
    { suffix: '7#5',    intervals: [0, 4, 8, 10],    label: '增属七和弦' },
    { suffix: 'maj7#5', intervals: [0, 4, 8, 11],    label: '增大七和弦' },
    { suffix: '6',      intervals: [0, 4, 7, 9],     label: '大六和弦' },
    { suffix: 'm6',     intervals: [0, 3, 7, 9],     label: '小六和弦' },
    { suffix: 'add9',   intervals: [0, 4, 7, 14],    label: '加九和弦' }
  ];
  CHORD_TYPES.push({suffix:'5', intervals:[0,7], label:'强力和弦'},
    {suffix:'9', intervals:[0,2,4,7,10], label:'属九和弦'},
    {suffix:'m9', intervals:[0,2,3,7,10], label:'小九和弦'},
    {suffix:'maj9', intervals:[0,2,4,7,11], label:'大九和弦'});
  const TYPE_BY_SUFFIX = Object.create(null);
  CHORD_TYPES.forEach(t => { TYPE_BY_SUFFIX[t.suffix.toLowerCase()] = t; });
  // 兼容原文及常见简写
  const SUFFIX_ALIAS = {
    'M7': 'maj7', 'Mm7': '7', 'mm7': 'm7', 'm7-5': 'm7b5',
    'aug7': '7#5', 'M7+5': 'maj7#5', 'Maj7#5': 'maj7#5', 'ø7': 'm7b5',
    '-7': 'm7', '+': 'aug', 'o': 'dim', 'o7': 'dim7'
  };

  // 音名 → pitch class (0=C … 11=B)
  const NAME_TO_PC = {
    C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
    E: 4, Fb: 4, 'E#': 5, F: 5, 'F#': 6, Gb: 6, G: 7,
    'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11
  };

  function pcToName(pc, preferFlat) {
    const n = ((pc % 12) + 12) % 12;
    return (preferFlat ? FLAT : SHARP)[n];
  }

  function keyToPc(name) {
    const pc = NAME_TO_PC[String(name).trim()];
    if (pc === undefined) throw new Error('未知音名: ' + name);
    return pc;
  }

  // 兼容原文简谱记号：'1' '#'/'b' 前缀，'.' 表示八度，返回 MIDI 相对 C4(60) 的音高
  const NUM_TO_PC = [0, 2, 4, 5, 7, 9, 11]; // 1→C, 2→D, …, 7→B
  function numberedToMidi(str) {
    const s = String(str);
    const num = Number((s.match(/[1-7]/) || [])[0]);
    if (!num) return null;
    let pc = NUM_TO_PC[num - 1];
    if (s.indexOf('#') >= 0) pc = (pc + 1) % 12;
    else if (s.indexOf('b') >= 0) pc = (pc + 11) % 12;
    const dots = (s.match(/\./g) || []).length;
    const leftDots = s.indexOf('.') >= 0 && s.indexOf('.') < s.indexOf(String(num)) ? dots : 0;
    const octave = leftDots > 0 ? -leftDots : dots;
    return 60 + octave * 12 + pc;
  }

  // 解析和弦名，如 "C", "Am7", "F#maj7", "C/E", "G7/B"
  function parseChord(name) {
    const raw = String(name).trim().replaceAll("♭","b").replaceAll("♯","#");
    const m = raw.match(/^([A-Ga-g])([#b]?)(.*?)(?:\/([A-Ga-g])([#b]?))?$/);
    if (!m) throw new Error('无法解析和弦名: ' + name);
    const preferFlat = m[2] === 'b' || (m[5] === 'b');
    const rootPc = keyToPc(m[1].toUpperCase() + m[2]);
    let suffix = (m[3] || '').trim();
    if (Object.hasOwn(SUFFIX_ALIAS,suffix)) suffix=SUFFIX_ALIAS[suffix];
    const type = TYPE_BY_SUFFIX[suffix.toLowerCase()];
    if (!type) throw new Error('暂不支持的和弦类型后缀: "' + suffix + '"');
    const bassPc = m[4] ? keyToPc(m[4].toUpperCase() + (m[5] || '')) : rootPc;
    const intervals = type.intervals;
    const pcs = intervals.map(i => (rootPc + i) % 12);
    return {
      name: raw,
      rootPc, rootName: pcToName(rootPc, preferFlat),
      suffix: type.suffix, label: type.label,
      bassPc, bassName: pcToName(bassPc, preferFlat),
      preferFlat, intervals, pcs
    };
  }

  // 由音高集合反推和弦名（对应原文 ChordName.getChordName，修正了音程映射错误）
  function identifyChord(pcs) {
    const uniq = [...new Set(pcs.map(p => ((p % 12) + 12) % 12))].sort((a, b) => a - b);
    if (uniq.length < 2 || uniq.length > 5) return null;
    let best = null;
    for (const r of uniq) {
      const rel = uniq.map(p => (p - r + 12) % 12).sort((a, b) => a - b);
      for (const t of CHORD_TYPES) {
        if (t.intervals.length !== rel.length) continue;
        if (t.intervals.every(v=>rel.includes(v%12))) {
          // 同音高可能有多种解释（如等音），优先取三和弦/更常见的后缀
          const score = (t.intervals.length === 3 ? 0 : 1) + CHORD_TYPES.indexOf(t) * 0.01;
          if (!best || score < best.score) best = { rootPc: r, suffix: t.suffix, label: t.label, score };
        }
      }
    }
    if (!best) return null;
    return {
      rootPc: best.rootPc,
      suffix: best.suffix,
      label: best.label,
      name: pcToName(best.rootPc) + best.suffix
    };
  }

  function transpose(chordName, semitones) {
    const c = parseChord(chordName);
    const step = ((Number(semitones) % 12) + 12) % 12;
    const root = pcToName((c.rootPc + step) % 12, c.preferFlat);
    const bass = c.bassPc !== c.rootPc ? '/' + pcToName((c.bassPc + step) % 12, c.preferFlat) : '';
    return root + c.suffix + bass;
  }

  // 六线谱记号：1 弦在前、6 弦在后；null→x, 0→0, 1..9→数字, ≥10→[n] 避免歧义
  function voicingToString(frets) {
    return frets.map(f => (f == null ? 'x' : f >= 10 ? '[' + f + ']' : String(f))).join('');
  }

  // 估算左手手指数：最低品位若为高把位记为大横按 1 指，其余更高品位各 1 指（沿用原文近似）
  function estimateFingers(frets) {
    const active = frets.filter(f => f != null);
    if (!active.length) return 0;
    const minFret = Math.min(...active);
    let n = minFret > 0 ? 1 : 0;
    for (const f of active) if (f > minFret) n++;
    return n;
  }

  class ChordFinder {
    constructor(options) {
      this.opt = Object.assign({
        tuning: STANDARD_TUNING.slice(), // 1→6 弦空弦 MIDI
        maxFret: 15,
        window: 5,                  // 把位窗口宽度（0 品起算时含 0..5 共 6 品）
        minStrings: 4,              // 最少发声弦数
        maxFingers: 4,              // 最多手指数
        requireBassRoot: true,      // 最低发声弦必须是根音（或斜杠低音）
        allowAdjacentDuplicate: false, // 相邻两弦是否允许同一音高
        limit: 60                   // 单个和弦最多返回指法数
      }, options || {});
    }

    /**
     * 搜索某个和弦的全部指法
     * @param {string|object} spec 和弦名（如 'C' 'Am7' 'C/E'）或 parseChord 结果
     * @param {object} opts 可覆盖构造函数的选项
     * @returns {Array<{frets, notation, baseFret, fingers, barre, pcs, name}>}
     */
    voicings(spec, opts) {
      const o = Object.assign({}, this.opt, opts || {});
      const chord = typeof spec === 'string' ? parseChord(spec) : spec;
      const targetPcs = new Set([...chord.pcs, chord.bassPc]);
      const tuning = o.tuning;
      const maxBase = o.maxFret - (o.window - 1);
      const list = [], seen = new Set();

      // 从低把位到高把位，按固定品宽窗口逐弦递归穷举（与原文 calc 同构）
      for (let base = 0; base <= maxBase; base++) {
        const lo = base, hi = base === 0 ? base + o.window : base + o.window - 1;
        const frets = new Array(6).fill(null);
        const dfs = (s, prevPitch, count=0) => {
          if(count+6-s<o.minStrings)return;
          if (s === 6) {
            if(base>0 && (!frets.includes(base)||Math.max(...frets)<=5))return;
            const key=voicingToString(frets);
            if(seen.has(key))return;
            seen.add(key);
            const out=this._filter(frets,chord,o);
            if(out) list.push(out);
            return;
          }
          frets[s]=null;
          dfs(s+1,null,count);
          for (let f = lo; f <= hi && f <= o.maxFret; f++) {
            const pc = ((tuning[s] + f) % 12 + 12) % 12;
            if (!targetPcs.has(pc)) continue;
            if (!o.allowAdjacentDuplicate && s > 0 && tuning[s]+f === prevPitch) continue;
            frets[s] = f;
            dfs(s + 1, tuning[s]+f, count+1);
            frets[s] = null;
          }
        };
        dfs(0, -1);
      }

      const gaps=v=>v.frets.slice(v.frets.findIndex(f=>f!=null),v.frets.findLastIndex(f=>f!=null)+1).filter(f=>f==null).length;
      const cmp = o.sortBy === 'strings'
        ? (a, b) => b.soundingStrings - a.soundingStrings || a.fingers - b.fingers || a.baseFret - b.baseFret
        : o.sortBy === 'position'
          ? (a, b) => a.baseFret - b.baseFret || Math.max(...a.frets)-Math.max(...b.frets) || a.notation.localeCompare(b.notation)
          : (a, b) => gaps(a)-gaps(b) || a.baseFret - b.baseFret || b.soundingStrings-a.soundingStrings || a.fingers - b.fingers ||
              b.openCount - a.openCount || a.notation.localeCompare(b.notation);
      list.sort(cmp);
      return list.slice(0, o.limit);
    }

    _filter(frets, chord, o) {
      const tuning = o.tuning;
      const out = frets.slice();
      const pcAt = s => ((tuning[s] + out[s]) % 12 + 12) % 12;

      const active = out.map((f, i) => f == null ? null : i).filter(i => i !== null);
      if (active.length < o.minStrings) return null;
      const pitches=active.map(s=>tuning[s]+out[s]);
      const bass=Math.min(...pitches);
      if((o.requireBassRoot || chord.bassPc!==chord.rootPc) && bass%12!==chord.bassPc)return null;
      if(pitches.some(n=>n!==bass && !chord.pcs.includes(n%12)))return null;

      // 2) 和弦组成音完整性：所有组成音必须都发声
      const played = new Set(active.map(pcAt));
      if (!chord.pcs.every(p => played.has(p))) return null;

      // 3) 手指数过滤
      const fingers = estimateFingers(out);
      if (fingers > o.maxFingers) return null;

      // 4) 横按信息（用于绘图；最低品位上 ≥2 根弦时视为大横按）
      const minFret = Math.min(...active.map(s => out[s]));
      const maxFret = Math.max(...active.map(s => out[s]));
      const minStrings = active.filter(s => out[s] === minFret);
      const barre = (minFret > 0 && minStrings.length >= 2)
        ? { fret: minFret, fromString: Math.min(...minStrings) + 1, toString: Math.max(...minStrings) + 1 }
        : null;
      const baseFret = maxFret <= 5 ? 0 : minFret;
      const rel = out.map(f => f == null ? null : baseFret > 0 ? f - baseFret + 1 : f);
      return {
        frets: out,
        relFrets: rel,
        notation: voicingToString(out),
        baseFret,
        fingers,
        openCount: out.filter(f => f === 0).length,
        soundingStrings: active.length,
        barre,
        pcs: [...played],
        name: chord.name
      };
    }
  }

  // 大调音阶级数 → 自然和弦名（含可选七和弦后缀）
  const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
  const ROMAN_UPPER = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const ROMAN_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
  const DIATONIC_QUALITY = ['', 'm', 'm', '', '', 'm', 'dim'];
  const DIATONIC_SEVENTH = ['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5'];

  function degreeToChord(keyName, degree) {
    const key = parseChord(keyName);
    const m = String(degree).trim().match(/^([IViv]{1,3})(.*)$/);
    if (!m || !/^(?:7|maj7|m7|dim|m7b5|sus2|sus4|add9|m|9)?$/.test(m[2])) return null;
    const upper = m[1].toUpperCase();
    const idx = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'].indexOf(upper);
    if (idx < 0) return null;
    let suffix;
    if (!m[2]) suffix = DIATONIC_QUALITY[idx];
    else if (m[2] === '7') suffix = DIATONIC_SEVENTH[idx];
    else suffix = SUFFIX_ALIAS[m[2]] || m[2];
    const root = pcToName((key.rootPc + MAJOR_STEPS[idx]) % 12, key.preferFlat || keyName==="F");
    return { degree: m[1] + m[2], roman: upper + suffix, name: root + suffix, degreeIndex: idx };
  }

  function progression(keyName, degrees, finder) {
    const f = finder || new ChordFinder();
    return degrees.map(d => {
      const c = degreeToChord(keyName, d);
      if (!c) throw new Error('无法识别级数: ' + d);
      const vs = f.voicings(c.name);
      c.voicing = vs[0] || null;
      c.alternatives = vs;
      return c;
    });
  }

  // 独立 SVG 字符串绘制（不依赖 DOM；修复原文 defs id 重复与横按坐标偏移）
  let svgUid = 0;
  function chordSvg(voicing, title) {
    const uid = 'gc' + (++svgUid);
    const rel = voicing.relFrets || (voicing.baseFret > 0
      ? voicing.frets.map(f => f == null ? null : f - voicing.baseFret + 1)
      : voicing.frets);
    const name = title || voicing.name || '';
    const parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 170" class="gc-chord-svg" role="img" aria-label="${escapeXml(name)} ${escapeXml(voicing.notation)}">`,
      `<defs>`,
      `<g id="${uid}-x"><path d="M-5 -5 L5 5 M-5 5 L5 -5" stroke="#a8a1c6" stroke-width="1.4" fill="none"/></g>`,
      `<g id="${uid}-o"><circle cx="0" cy="0" r="6" stroke="#a8a1c6" stroke-width="1.4" fill="none"/></g>`,
      `<g id="${uid}-d"><circle cx="0" cy="0" r="7.5" fill="#bca9ff"/></g>`,
      `</defs>`,
      `<text x="75" y="20" text-anchor="middle" font-size="17" font-weight="700" fill="#eeeaff">${escapeXml(name)}</text>`,
      `<rect x="25" y="45" width="100" height="100" rx="4" fill="none" stroke="#a8a1c6" stroke-width="2"/>`,
      `<path d="M25 65 H125 M25 85 H125 M25 105 H125 M25 125 H125 M45 45 V145 M65 45 V145 M85 45 V145 M105 45 V145 ${voicing.baseFret ? "" : "M25 40 H125"}" stroke="#a8a1c6" stroke-width="2" fill="none"/>`
    ];
    // 大横按条
    if (voicing.barre) {
      const b = voicing.barre;
      const x1 = 25 + 20 * (6 - b.toString);
      const x2 = 25 + 20 * (6 - b.fromString);
      const y = 35 + 20 * (b.fret - Math.max(1,voicing.baseFret) + 1);
      parts.push(`<rect x="${x1 - 9}" y="${y - 7}" width="${x2 - x1 + 18}" height="14" rx="7" fill="#bca9ff"/>`);
    }
    rel.forEach((f, idx) => {
      const stringNo = idx + 1;
      const x = 25 + 20 * (6 - stringNo);
      if (f == null) parts.push(`<use href="#${uid}-x" x="${x}" y="30"/>`);
      else if (f === 0) parts.push(`<use href="#${uid}-o" x="${x}" y="30"/>`);
      else if (f <= 5) parts.push(`<use href="#${uid}-d" x="${x}" y="${35 + 20 * f}"/>`);
    });
    if (voicing.baseFret > 0) {
      parts.push(`<text x="12" y="62" text-anchor="middle" font-size="13" font-weight="700" fill="#eeeaff">${voicing.baseFret}</text>`);
    }
    parts.push(`<text x="75" y="164" text-anchor="middle" font-size="11" fill="#eeeaff">${escapeXml([...voicing.frets].reverse().map(f=>f??"×").join(" "))}</text>`);
    parts.push('</svg>');
    return parts.join('');
  }

  function escapeXml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  }

  export {
    SHARP, FLAT, STANDARD_TUNING, CHORD_TYPES,
    pcToName, keyToPc, numberedToMidi,
    parseChord, identifyChord, transpose,
    voicingToString, estimateFingers,
    ChordFinder, degreeToChord, progression, chordSvg
  };

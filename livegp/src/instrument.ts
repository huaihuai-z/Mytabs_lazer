import { pc, pitch, windowStart, tones } from "./music";
import { technique } from "./techniques";
// MIDI 21–108. Keep a stable view through rests and small phrase changes.
export function pianoRange(
  now: number[],
  next: number[],
  width: number,
  previous?: number[],
) {
  const inside = (n: number) => n >= 21 && n <= 108;
  const held = now.filter(inside),
    preview = next.filter(inside);
  const base = Math.max(17, Math.min(49, Math.floor(width / 26)));
  const focus = held.length ? held : preview.slice(0, 1);
  if (!focus.length && previous) return previous;
  if (!focus.length) focus.push(60);
  let lo = Math.min(...focus),
    hi = Math.max(...focus);
  for (const n of preview) {
    if (Math.max(hi, n) - Math.min(lo, n) > Math.max(base + 6, hi - lo)) break;
    lo = Math.min(lo, n);
    hi = Math.max(hi, n);
  }
  const span = Math.min(87, Math.max(base - 1, hi - lo + 5));
  if (
    previous &&
    lo >= previous[0] &&
    hi <= previous[1] &&
    previous[1] - previous[0] <= span + 8
  )
    return previous;
  const left = Math.max(
    21,
    Math.min(108 - span, Math.round((lo + hi - span) / 2)),
  );
  return [left, left + span];
}
export class Stage {
  animate?: (tick: number) => void;
  base = document.createElement("canvas");
  private board = document.createElement("canvas");
  private boardKey = "";
  range?: number[];
  rangeWidth = 0;
  canvas = document.createElement("canvas");
  start = 0;
  id = "";
  last = "";
  drums: any;
  host = document.querySelector<HTMLElement>("#instrument");
  constructor() {
    this.host.append(this.canvas);
  }
  async setup(track, hidden = false) {
    this.animate = undefined;
    this.drums?.dispose();
    this.drums = null;
    this.last = "";
    if (!track.strings) {
      this.boardKey = "";
      this.board.width = this.base.width = 0;
    }
    this.range = undefined;
    this.start = 0;
    this.id = track.drum ? "drum" : track.strings ? "strings" : "keys";
    document.body.dataset.stage = this.id;
    this.canvas.hidden = track.drum;
    if (hidden) { this.id = ""; return; }
    if (track.drum) {
      const { kit } = await import("./kit");
      if (this.id === "drum" && !this.drums) this.drums = kit(this.host);
    }
  }
  draw(
    track,
    notes,
    future,
    whole,
    capo,
    chord,
    mode,
    dark,
    shift,
    hit,
    barStart,
    flats = false,
    active = [],
    tick = 0,
  ) {
    if (track.drum) {
      this.drums?.update(notes, hit, barStart, dark);
      return;
    }
    const canvas = this.canvas,
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const effects = track.strings
      ? active.filter((row) => technique(row, tick))
      : [];
    const dpr = Math.min(2, devicePixelRatio);
    const stamp = [
      dpr,
      ...effects.map((row) => row.at + "/" + row.note.id),
      w,
      h,
      whole,
      capo,
      chord,
      mode,
      dark,
      shift,
      flats,
      ...notes.map((n) => n.id),
      future[0]?.id,
    ].join(":");
    if (stamp === this.last) {
      this.animate?.(tick);
      return;
    }
    this.animate = undefined;
    this.last = stamp;
    const width = Math.floor(w * dpr),
      height = Math.floor(h * dpr);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const rect = (x, y, dx, dy, color) => {
      c.fillStyle = color;
      c.fillRect(x, y, dx, dy);
    };
    const grad = (y, h, ...colors) => {
      let g = c.createLinearGradient(0, y, 0, y + h);
      colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
      return g;
    };
    const circle = (x, y, r, col, line = 0) => {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      if (line) {
        c.strokeStyle = col;
        c.lineWidth = line;
        c.stroke();
      } else {
        c.fillStyle = col;
        c.fill();
      }
    };
    const label = (s, x, y, col, size) => {
      c.fillStyle = col;
      c.font = "600 " + size + "px Arial";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(s, x, y);
    };
    const marks = mode && chord ? tones(chord) : [];
    const style = getComputedStyle(document.body);
    const accent = style.getPropertyValue("--accent").trim();
    const dot = track.strings
      ? dark
        ? style.getPropertyValue("--panel").trim()
        : accent.replace(/[\da-f]{2}/gi, (hex) =>
            Math.round(153 + parseInt(hex, 16) * 0.4).toString(16),
          )
      : dark
        ? "#090a0c"
        : accent;
    const dotText = track.strings && !dark ? "#102f30" : "#fff";
    const marker = (x, y, r, n, hit) => {
      const active = !!hit;
      const t = marks.find((a) => a.pc === pc(n));
      if (!active && !t) return;
      let col = active ? dot : t.interval === "1" ? "#ea8527" : "#647f97";
      circle(x, y, r + 1, "#14282788");
      circle(x, y, r, active ? col : "#fafbfa");
      circle(x, y, r, active ? "#ffffffdb" : col, 1.25);
      const txt = active
        ? hit.isDead
          ? "×"
          : pitch(n, flats)
        : mode === "音名"
          ? t.note
          : t.interval;
      if (r >= 7 || (active && r >= 4.6) || hit?.isDead)
        label(
          txt,
          x,
          y,
          active ? dotText : "#142629",
          hit?.isDead
            ? r * 1.75
            : Math.min(
                r * 1.45,
                Math.max(9, r * 1.12),
                (2.35 * r) / txt.length,
              ),
        );
    };
    const all = [...notes, ...future];
    if (track.strings) {
      const strings = track.staff.tuning,
        dy = (h - 22) / strings.length,
        L = 35,
        F = track.frets;
      const targets = effects.flatMap(({note}) => [note.slideTarget, note.hammerPullOrigin]).filter(Boolean);
      // A capo makes relative fret zero a physical location. Keep it in
      // view across alternating open and fretted notes, including pull-offs.
      const onBoard = (n) => n.fret > 0 || (capo > 0 && n.fret === 0);
      const nearby = [...notes, ...targets, ...future.slice(0, 8)];
      const includeClamp = capo > 0 && nearby.some(n => n.fret === 0);
      const sounding = (includeClamp ? nearby : [...notes, ...targets])
        .filter(onBoard)
        .map((n) => n.fret);
      const span = whole
        ? F
        : Math.min(
            F,
            Math.max(
              5,
              Math.floor(w / 65),
              Math.max(...sounding) - Math.min(...sounding) + 1,
            ),
          );
      const positions = [...notes, ...targets, ...future]
        .filter(onBoard)
        .map((n) => n.fret + capo - 1);
      this.start = whole ? 0 : windowStart(positions, this.start, span, F - 1);
      const x = (i) =>
        L + ((w - L) * (1 - 2 ** (-i / 19))) / (1 - 2 ** (-span / 19));
      const slot = capo - this.start;
      const clampWidth = Math.min(19, Math.max(7, (x(slot) - x(slot-1)) * .37));
      const openX = capo > 0 ? x(slot) - clampWidth/2 - 3 : 14;
      const ink = dark ? "#f8e8d3" : "#382617";
      // Reuse one static fretboard. Only notes and technique overlays move.
      const boardKey = [
        w,
        h,
        dpr,
        dark,
        strings.length,
        this.start,
        span,
        capo,
      ].join(":");
      if (this.boardKey === boardKey) {
        c.drawImage(this.board, 0, 0, width / dpr, height / dpr);
      } else {
        rect(0, 0, w, h - 20, dark ? "#402016" : "#ffcf8b");
        let seed = 9;
        const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < h * 5; i++) {
          const y = rand() * (h - 20);
          c.beginPath();
          c.moveTo(0, y);
          c.bezierCurveTo(
            w * 0.27,
            y + rand() * 14,
            w * 0.7,
            y - rand() * 18,
            w,
            y + rand() * 5,
          );
          c.lineWidth = rand() * 1.25;
          c.strokeStyle = rand() > 0.47 ? "#2b0e0316" : "#fff4c015";
          c.stroke();
        }
        rect(
          0,
          0,
          w,
          h - 20,
          grad(0, h - 20, "#18060044", "#ffe9b41a", "#00000000", "#1f090645"),
        );
        const inlays: [number, number, number][] = [];
        for (let i = 0; i <= span; i++) {
          const fret = i + this.start,
            X = x(i),
            mid = (X + x(i - 1)) / 2;
          if (i) {
            const marked = [0, 3, 5, 7, 9].includes(fret % 12);
            if (marked || X - x(i - 1) > 16)
              label(fret, mid, h - 9, dark ? "#c9d0d3" : "#5f6464", 11);
            // Inlays follow physical fret numbers, including in a shifted window.
            const octave = fret % 12 === 0;
            if (marked) {
              const radius = Math.min(6, dy * 0.29, (X - x(i - 1)) * 0.23);
              for (const fraction of octave ? [0.25, 0.75] : [0.5]) {
                inlays.push([mid, (h - 22) * fraction, radius]);
              }
            }
          }
          rect(X - 2, 0, 5, h - 20, "#271a16aa");
          rect(X - 2, 0, 3, h - 21, "#a7a49c");
          rect(X - 1, 0, 1, h - 22, "#faf9ef");
          if (fret === 0) rect(X - 4, 0, 7, h - 20, "#fff7db");
        }
        strings.forEach((t, j) => {
          let y = dy * (j + 0.5),
            sw = Math.min(2 + j * 0.78, dy * 0.31);
          rect(27, y - sw / 2 + 2, w, sw, "#21160d88");
          rect(
            27,
            y - sw / 2,
            w,
            sw,
            grad(y - sw / 2, sw, "#444", "#faf6ea", "#989895", "#373737"),
          );
        });
        // Keep dots legible where the middle string coincides with an inlay.
        for (const [x, y, r] of inlays) circle(x, y, r, ink);
        // Clamp on top of the strings, just behind the fret wire.
        if (capo > 0 && slot >= 0 && slot <= span) {
          c.save();
          c.translate(openX, 0);
          c.scale(clampWidth/18, 1);
          const metal = c.createLinearGradient(-9, 0, 9, 0);
          ["#101317","#545d63","#2a3034","#15191c","#08090a","#83898c"].forEach((v,i)=>metal.addColorStop(i/5,v));
          c.shadowColor = "#0009";
          c.shadowOffsetX = 2;
          c.shadowBlur = 3;
          c.fillStyle = "#121416";
          c.beginPath();
          c.roundRect(-10, 0, 20, h-19, 4);
          c.fill();
          c.shadowBlur = c.shadowOffsetX = 0;
          c.fillStyle = metal;
          c.beginPath();
          c.roundRect(-9, 1, 18, h-16, 5);
          c.fill();
          c.beginPath();
          c.moveTo(-8,h-23);
          c.quadraticCurveTo(-12,h-13,-21,h-12);
          c.quadraticCurveTo(-24,h-7,-17,h-7);
          c.lineTo(3,h-12);
          c.lineTo(6,h-20);
          c.fill();
          circle(0,h-19,6,"#13171b");
          circle(0,h-19,4,"#a7adb0");
          circle(0,h-19,2,"#383d41");
          c.restore();
        }
        this.board.width = width;
        this.board.height = height;
        this.board.getContext("2d").drawImage(canvas, 0, 0);
        this.boardKey = boardKey;
      }
      strings.forEach((t, j) => {
        const y = dy * (j + 0.5);
        const hits = notes.filter(
          (n) =>
            n.string === strings.length - j &&
            !effects.some((r) => r.note === n),
        );
        const open = hits.find((n) => !n.fret);
        if (open && capo > 0) {
          marker(openX, y, Math.min(dy * .46, 13), t + capo, open);
        } else if (open) {
          const r = Math.min(dy * 0.46, 13);
          circle(14, y, r, dot);
          circle(14, y, r, "#ffffffdb", 1.25);
        }
        label(
          !capo && open?.isDead ? "×" : pitch(t + capo, flats),
          14,
          y,
          open && !capo ? dotText : ink,
          Math.min(15, dy * 0.69),
        );
        for (let i = 1; i <= span; i++) {
          const fret = this.start + i;
          if (fret <= capo) continue;
          marker(
            (x(i) + x(i - 1)) / 2,
            y,
            Math.min(16, dy * 0.44, (x(i) - x(i - 1)) * 0.42),
            t + fret,
            hits.find((n) => n.fret + capo === fret),
          );
        }
      });
      if (effects.length) {
        const base = this.base;
        base.width = canvas.width;
        base.height = canvas.height;
        base.getContext("2d").drawImage(canvas, 0, 0);
        const center = (f: number) => {
          if (f === 0) return openX;
          const i = Math.min(span, Math.max(1, f + capo - this.start));
          return (x(i) + x(i - 1)) / 2;
        };
        const tint = dark ? "#92f5dd" : "#006354";
        this.animate = (now) => {
          c.clearRect(0, 0, w, h);
          c.drawImage(base, 0, 0, w, h);
          for (const row of effects) {
            const n = row.note,
              j = strings.length - n.string;
            if (j < 0 || j >= strings.length) continue;
            const motion = technique(row, now);
            if (!motion) continue;
            const origin = center(n.fret);
            const X = center(Math.max(0, motion.fret));
            const y = dy * (j + 0.5);
            const Y = y - motion.offset * dy * (j === 0 ? -1 : 1);
            const r = Math.min(
              n.fret ? 15 : 12,
              dy * 0.38,
              (x(1) - x(0)) * 0.4,
            );
            c.save();
            c.lineCap = "round";
            c.lineWidth = 2.5;
            c.strokeStyle = tint;
            c.beginPath();
            if (n.slideTarget && n.slideOutType) {
              const target = center(n.slideTarget.fret);
              c.save();
              c.globalAlpha = 0.7;
              c.setLineDash([3, 5]);
              c.moveTo(X, Y);
              c.lineTo(target, y);
              c.stroke();
              c.restore();
              circle(target, y, r * 0.8, tint, 1.5);
              c.beginPath();
            }
            if (n.hammerPullOrigin && motion.impact > 0) {
              const from = center(n.hammerPullOrigin.fret);
              c.save();
              c.globalAlpha = Math.sqrt(motion.impact);
              c.moveTo(from, y);
              c.quadraticCurveTo(
                (from + X) / 2,
                y + (motion.tag.includes("H") ? -1 : 1) * dy * 0.74,
                X,
                Y,
              );
              c.stroke();
              c.restore();
              c.beginPath();
            }
            if ((n.beat.slap || n.beat.pop) && motion.impact > 0) {
              const length = Math.min(120, w * 0.22);
              const direction = X > w * 0.66 ? -1 : 1;
              c.moveTo(X, Y);
              for (let k = 1; k <= 48; k++) {
                const u = k / 48;
                const wave = Math.sin(
                  (n.beat.slap ? 8 : 4) * Math.PI * u - (now - row.at) / 25,
                );
                c.lineTo(
                  X + direction * length * u,
                  y + wave * dy * 0.36 * (1 - u) * Math.sqrt(motion.impact),
                );
              }
            } else if (Math.abs(X - origin) > 1) {
              c.moveTo(origin, y);
              c.lineTo(X, Y);
            } else {
              c.moveTo(X - 3 * r, y);
              c.lineTo(X, Y);
              c.lineTo(X + 3 * r, y);
            }
            c.stroke();
            if (motion.impact) {
              c.globalAlpha = Math.sqrt(motion.impact);
              circle(X, Y, r * (2.1 - motion.impact), tint, 2);
            }
            c.restore();
            marker(
              X,
              Y,
              r * (1 + 0.2 * motion.impact),
              strings[j] + capo + n.fret,
              n,
            );
            const size = Math.max(9, Math.min(12, dy * 0.48));
            c.font = "bold " + size + "px Arial";
            const tw = c.measureText(motion.tag).width + 10;
            const right =
              motion.tag.startsWith("→") ||
              (!motion.tag.startsWith("←") &&
                X + r + tw + 5 < w &&
                (X - r - tw < 4 || !(n.beat.slap || n.beat.pop)));
            const tx = Math.max(
              0,
              Math.min(w - tw, right ? X + r + 3 : X - r - tw - 3),
            );
            const clipped = right ? tx < X + r : tx + tw > X - r;
            const ty = clipped ? Y + (Y < h / 2 ? 1 : -1) * (r + size) : y;
            c.fillStyle = dark ? "#b7f3e7" : "#124c46";
            c.beginPath();
            c.roundRect(tx, ty - size * 0.7, tw, size * 1.4, 4);
            c.fill();
            label(motion.tag, tx + tw / 2, ty, dark ? "#122622" : "#fff", size);
          }
        };
        this.animate(tick);
      }
    } else {
      const active = new Set<number>(notes.map((n) => n.realValue + shift));
      if (this.rangeWidth !== w) {
        this.rangeWidth = w;
        this.range = undefined;
      }
      if (!whole)
        this.range = pianoRange(
          [...active],
          future.map((n) => n.realValue + shift),
          w,
          this.range,
        );
      let [left, right] = whole ? [21, 108] : this.range;
      const black = (n) => [1, 3, 6, 8, 10].includes(pc(n));
      if (black(left)) left--;
      if (black(right)) right++;
      const keys = Array.from({ length: right - left + 1 }, (_, i) => left + i),
        kw = w / keys.filter((n) => !black(n)).length;
      rect(0, 0, w, h, dark ? "#080b10" : "#514e4b");
      const ivory = dark ? "#aab2be" : "#faf9f5";
      const lip = Math.min(7, h * 0.05);
      const key = (x, y, width, height, r, fill) => {
        c.fillStyle = fill;
        c.beginPath();
        c.roundRect(x, y, width, height, [0, 0, r, r]);
        c.fill();
      };
      for (const layer of [false, true]) {
        let x = 0;
        for (const n of keys) {
          if (black(n) === layer) {
            const pressed = active.has(n),
              W = layer ? kw * 0.6 : kw - 1,
              X = layer ? x - W / 2 : x;
            const depth = lip * (pressed ? 0.32 : 1),
              H = (layer ? h * 0.62 : h - 1) - depth;
            const radius = Math.min(W * 0.12, 3);
            c.save();
            if (layer) {
              c.shadowColor = "#0007";
              c.shadowOffsetX = 1 * dpr;
              c.shadowOffsetY = depth * 0.75 * dpr;
              c.shadowBlur = 4 * dpr;
            }
            key(
              X,
              1,
              W,
              H + depth - 1,
              radius,
              layer ? "#090a0d" : dark ? "#626b76" : "#b1aba2",
            );
            c.restore();
            if (layer) {
              const face = c.createLinearGradient(X, 0, X + W, 0);
              for (const [stop, color] of [
                [0, "#101114"],
                [0.08, "#55585b"],
                [0.16, "#282a2d"],
                [0.8, "#17191b"],
                [0.94, "#36383b"],
                [1, "#08090b"],
              ] as const)
                face.addColorStop(stop, color);
              key(X, 1, W, H - 1, radius, face);
              rect(X + W * 0.12, H - 2, W * 0.76, 1, "#ffffff60");
            } else {
              key(
                X,
                1,
                W,
                H - 1,
                radius,
                pressed ? (dark ? "#828b99" : "#e4e1db") : ivory,
              );
              rect(X, 1, W, h * 0.12, grad(1, h * 0.12, "#0003", "#0000"));
              rect(X + 1, H - 2, W - 2, 1, "#fffa");
              if (!pc(n) && kw > 15 && (!pressed || h > 120))
                label(
                  "C" + (n / 12 - 1),
                  X + W * 0.5,
                  H - 9,
                  "#515963",
                  Math.min(12, kw * 0.55),
                );
            }
            if (pressed) rect(X + 1, H, W - 2, Math.max(2, depth), dot);
            marker(
              X + W * 0.5,
              H * (layer ? 0.75 : 0.8),
              Math.min(14, W * 0.44, h * 0.105),
              n,
              pressed,
            );
          }
          if (!black(n)) x += kw;
        }
      }
    }
  }
}


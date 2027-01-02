import {patchGpEmptyVoice} from "./scripts/gp5-empty-voice.mjs";
import {patchTabRests} from "../scripts/tab-rests.mjs";
import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";
import {hash,writePwa} from "./scripts/pwa.mjs";
import {targets} from "./scripts/targets.mjs";
import {adaptNumbered} from "./scripts/numbered.mjs";
import {voiceRestSteps} from "./scripts/voice-rest.mjs";
import {gpStemDirection} from "./scripts/gp-stems.mjs";
import {soundFontPatches} from "./scripts/soundfont.mjs";
export default defineConfig(({ mode }) => {
  const online = Object.hasOwn(targets, mode),
    out = online ? "dist-" + mode : "dist";
  const {hashed, pwa} = online ? targets[mode] : {};
  const dir = path.join("用户资料", online ? "ExampleGP" : "TestGP");
  const songs = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => /\.gp([345x])?$/i.test(f))
    : [];
  const defaultFont = "GeneralUser-GS.sf2";
  const fontDir = path.join("用户资料", "SoundFonts");
  const fontPath = (name) => path.join(fontDir, name);
  const fonts = !fs.existsSync(fontDir) ? [] : online
    ? [defaultFont]
    : fs
        .readdirSync(fontDir)
        .filter((f) => /\.sf[23]$/i.test(f))
        .sort((a, b) =>
          a === defaultFont
            ? -1
            : b === defaultFont
              ? 1
              : fs.statSync(fontPath(a)).size - fs.statSync(fontPath(b)).size,
        );
  const initialSong = songs[0] ?? "";
  const resources = new Map();
  if (fonts.includes(defaultFont))
    resources.set("licenses/GeneralUser-GS.txt", fontPath("GeneralUser-GS.LICENSE.txt"));
  const at = "node_modules/@coderline/alphatab/dist/";
  for (const pkg of [
    "@coderline/alphatab",
    "@fontsource/barlow-semi-condensed",
    "@fontsource/inter",
    "@fontsource/roboto-mono",
    "@fontsource/nunito",
    "@tombatossals/chords-db",
    "three",
    "lucide",
    "fflate",
    "idb-keyval",
    "@tonaljs/chord",
  ]) {
    const dir = "node_modules/" + pkg;
    const license = fs
      .readdirSync(dir)
      .find((name) => /^licen[cs]e(\.md|\.txt)?$/i.test(name));
    if (license)
      resources.set(
        "licenses/" + pkg.replace("/", "-") + ".txt",
        dir + "/" + license,
      );
  }
  const notices = [fs.readFileSync("LICENSE.txt", "utf8")];
  for (const [name, file] of resources) {
    if (name.startsWith("licenses/"))
      notices.push("—— " + name + " ——\n\n" + fs.readFileSync(file, "utf8"));
  }
  notices.push("—— idb-keyval · Apache 2.0 ——\n\n" + fs.readFileSync("Apache-2.0.txt", "utf8"));
  // Some static hosts send text/plain without a charset. A BOM also works offline.
  const utf8Text = text => "\uFEFF" + text.replace(/^\uFEFF/, "");
  for (const file of fs.readdirSync(at + "font"))
    resources.set("engine/font/" + file, at + "font/" + file);
  // Distribute the adapted MPL source in readable form. Never modify node_modules.
  let engine = fs
    .readFileSync(at + "alphaTab.js", "utf8")
    // Some embedded browsers expose audio node names without an audio
    // context. Keep MIDI generation and hit testing, skip the audio worker.
    .replace(
      "createWorkerPlayer() {",
      `createWorkerPlayer() {
        if (typeof window.Worker !== "function" ||
            (typeof window.AudioContext !== "function" && typeof window.webkitAudioContext !== "function") ||
            (!(window.isSecureContext && typeof window.AudioWorkletNode === "function") &&
             typeof window.ScriptProcessorNode !== "function")) return null;`,
    )
    .replaceAll("\r\n", "\n");
  for (const [match, replacement] of [
    ...soundFontPatches,
    // Reuse large GP entries already inflated asynchronously by the browser.
    // Only the GP7/8 importer supplies a map, keyed by the exact byte offset.
    ["try {\n\t\t\t\tentries = fileSystem.read();",
     "try {\n        fileSystem.liveGPChunks = this.settings.importer.liveGPChunks;\n        entries = fileSystem.read();"],
    ["if (compressed) {\n\t\t\t\tconst inflated = this._inflater.inflate(uncompressedSize, this._maxDecodingBufferSize);",
     `const chunk = this.liveGPChunks?.get(readable.position);
      if (compressed && chunk && (chunk.data.length === uncompressedSize || ((flags & 8) && !uncompressedSize))) {
        data = chunk.data;
        readable.skip(chunk.packed);
      } else $&`],
    // Only GP beat annotations use mixed scripts. Keep lyrics and section titles independent.
    ["var textEffectInfo = {", String.raw`
    const liveGPCjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\u3099-\u309c\u30a0-\u30ff\uff01-\uff9f]/u;
    class LiveGPAnnotation extends TextGlyph {
      static measure;
      doLayout() {
        const canvas = this.renderer.scoreRenderer.canvas;
        const metric = LiveGPAnnotation.measure ??= (typeof document !== "undefined"
          ? document.createElement("canvas") : new OffscreenCanvas(1,1)).getContext("2d");
        const upright = new Font("Georgia, serif", 13, 0);
        this.height = this.width = 0;
        this.rows = this._lines.map(line => {
          const runs = [];
          for (const ch of line) {
            const font = liveGPCjk.test(ch) ? upright : this.font;
            if (runs.at(-1)?.font !== font) runs.push({font,text:""});
            runs.at(-1).text += ch;
          }
          let width = 0, height = this.font.size;
          for (const run of runs) {
            canvas.font = run.font;
            // SVG collapses spaces at text boundaries. Keep separators and
            // measure the actual fallback font instead of alphaTab's Latin table.
            run.text = run.text.replace(/ /g,"\u00a0");
            metric.font = run.font.toCssString();
            const size = canvas.measureText(run.text);
            run.x = width;
            width += metric.measureText(run.text).width;
            height = Math.max(height,size.height);
          }
          const y = this.height;
          this.height += height;
          this.width = Math.max(this.width,width);
          return {runs,y};
        });
      }
      paint(cx,cy,canvas) {
        const old = canvas.textAlign, font = canvas.font;
        canvas.textAlign = this.textAlign;
        for (const row of this.rows) for (const run of row.runs) {
          canvas.font = run.font;
          canvas.fillText(run.text,cx+this.x+run.x,cy+this.y+row.y);
        }
        canvas.font = font;
        canvas.textAlign = old;
      }
    }
    var textEffectInfo = {`],
    ["return new TextGlyph(0, 0, beat.text, renderer.resources.elementFonts.get(34), 0);",
     "const Label = liveGPCjk.test(beat.text) ? LiveGPAnnotation : TextGlyph; return new Label(0, 0, beat.text, renderer.resources.elementFonts.get(34), 0);"],
    // Reuse the decoded GPIF while importing. No second unzip or retained XML.
    ["gpifParser.parseXml(xml, this.settings);\n\t\t\tconst score = gpifParser.score;",
     `gpifParser.parseXml(xml, this.settings);
      const score = gpifParser.score;
      if (this.settings.importer.liveGPMetadata && xml.length < 64000000)
        this.settings.importer.liveGPMetadata(score, xml);`],
    // A single staff shown as standard + TAB needs no extra group bracket.
    ["if (!firstVisibleStaff || !lastVisibleStaff) this.canPaint = false;",
     "if (!firstVisibleStaff || !lastVisibleStaff || (this._system.layout.renderer.tracks.length === 1 && this._system.layout.renderer.tracks[0].staves.length === 1)) this.canPaint = false;"],
    // Segno/Coda are centered glyphs. Keep their left edge inside the destination
    // measure, clear of the previous volta or jump text, including in layout bounds.
    ["const beginHeight = this._doSideLayout(this._barBeginGlyphs);",
     `const beginHeight = this._doSideLayout(this._barBeginGlyphs);
      for (const g of this._barBeginGlyphs) g.x = g.width / 2 + 6;`],
    ["for (const g of this._barBeginGlyphs) {\n\t\t\t\tconst right = this.x + g.width;",
     "for (const g of this._barBeginGlyphs) {\n\t\t\t\tconst right = this.x + g.x + g.width / 2;"],
    // SVG tiles show overflow. Painting the next bar's overhang here would
    // duplicate its entire effect band (lyrics, bar numbers, etc.) whenever
    // just the first glyph crosses the edge. Clipped canvases still need it.
    ["if (end < this.barRenderers.length) this.barRenderers[end].paintLeftOverhang(x, y, canvas);",
     "if (!(canvas instanceof SvgCanvas) && end < this.barRenderers.length) this.barRenderers[end].paintLeftOverhang(x, y, canvas);"],
    ['this._noteString = n.isDead ? "x" : fret.toString();',
     'this._noteString = n.isDead ? "X" : fret.toString();'],
    // Tied dead notes still store a fret for playback. Keep the TAB symbol.
    ["(n.tieOrigin.fret - n.beat.voice.bar.staff.transpositionPitch).toString()",
     'n.isDead || n.tieOrigin.isDead ? "X" : (n.tieOrigin.fret - n.beat.voice.bar.staff.transpositionPitch).toString()'],
    // Align fret labels on the actual chord axis. Layout width estimates
    // vary by digit and can differ from the browser's final font metrics.
    ["canvas.fillText(this._noteString, x, y);",
     `if (this._trillNoteString) canvas.fillText(this._noteString, x, y);
      else {
        const align = canvas.textAlign;
        canvas.textAlign = TextAlign.Center;
        try {
          canvas.fillText(this._noteString, cx + this.x + columnWidth / 2, y);
        } finally {
          canvas.textAlign = align;
        }
      }`],
    // GP grace beats can carry their target's dot. They have no separate TAB rhythm stem.
    ["if (this.container.beat.dots > 0 && tabRenderer.rhythmMode !== 0)",
     "if (this.container.beat.graceType === 0 && this.container.beat.dots > 0 && tabRenderer.rhythmMode !== 0)"],
    // Keep a single TAB grace near its target even when the standard staff
    // needs a wider prefix for accidentals. Move the bounds along with the text.
    ["currentBeatGlyph.x -= lastGraceSpring.graceBeatWidth;",
     `currentBeatGlyph.x -= lastGraceSpring.graceBeatWidth;
      const target = beatGlyphs[i+1];
      if (currentBeatGlyph instanceof TabBeatContainerGlyph &&
          currentBeatGlyph.graceGroup.beats.length===1 && target?.beat===afterGraceBeat &&
          afterGraceBeat?.notes.some(n=>n.hasBend)) {
        const spacing = afterGraceBeat.voice.bar.staff.showStandardNotation ? 7 : Math.max(8, this.renderer.resources.tablatureFont.size * .6);
        const gap = (currentBeatGlyph.onNotes.width + target.onNotes.width)/2 + spacing + (afterGraceBeat.duration===2 ? 4 : 0);
        currentBeatGlyph.x = Math.max(currentBeatGlyph.x,
          positions[graceTargetSpring.index] - currentBeatGlyph.onTimeX - gap);
      }`],
    // Reserve space in the shared spring before positioning the following grace group.
    ["layoutings.addBeatSpring(this, preBeatStretch, postBeatStretch);",
      `// TAB alone has no grace-note stem or accidental to separate the two fret labels.
       if (this instanceof TabBeatContainerGlyph && this.graceType !== 0 &&
           !this.beat.voice.bar.staff.showStandardNotation && this.graceGroup.isComplete &&
           this.graceIndex === this.graceGroup.beats.length - 1) {
         const clearance = Math.max(8, this.renderer.resources.tablatureFont.size * .6);
         postBeatStretch += clearance + (this.beat.nextBeat?.duration === 2 ? 4 : 0);
       }
       if (this._bend && this.beat) {
         const size = this.renderer.resources.tablatureFont.size;
         const release = this.beat.notes.some(n=>n.bendType===4 || n.bendType===8);
         layoutings.liveGPBends = true;
         const held = this.beat.notes.some(n => n.bendType === 2 && n.tieDestination &&
           n.tieDestination.beat.voice.bar === this.beat.voice.bar && !n.tieDestination.hasBend && !n.tieDestination.slideOutType);
         if (held && !release) postBeatStretch += size;
         else if (this.beat.notes.some(n=>n.hasBend && n.bendType!==6 && n.bendType!==5))
           postBeatStretch += size * (release ? 2.65 : this.beat.notes.some(n=>n.bendType===3) ? 1.3 : 2.15);
       }
       // A diagonal can overhang the beat spacing. Keep space for dots,
       // accidentals and effects, and keep the outer bar edges intact.
       let leftSpace = preBeatStretch;
       if (this instanceof TabBeatContainerGlyph && this.beat?.notes.some(n =>
           n.isTieDestination && n.slideOutType && n.tieOrigin?.beat.voice.bar === this.beat.voice.bar)) {
         leftSpace += this.renderer.resources.tablatureFont.size * .75;
       }
       if (this.beat?.slashed && this.beat.duration >= 4 && !this.graceType &&
           (this instanceof TabBeatContainerGlyph || this instanceof ScoreBeatContainerGlyph)) {
         layoutings.liveGPStrums = true;
         const inset = Math.min(1.5, Math.max(0, (this.onNotes.width - 9) / 2));
         if (this.beat.index > 0) leftSpace = Math.max(4.5,preBeatStretch-inset);
         if (!this.beat.isLastOfVoice && !this.beat.dots) postBeatStretch = Math.max(4.5,postBeatStretch-inset);
       }
       layoutings.addBeatSpring(this, leftSpace, postBeatStretch);`],
    // Keep every beat's collision minimum but don't spread the widest
    // tie/strum gap across all the other beats. Overlay constraints run later.
    ["this._updateMinStretchForce(requiredSpaceForce);",
     "this._updateMinStretchForce(this.liveGPStrums ? requiredSpaceForce * .73 : requiredSpaceForce);"],
    // A bend or grace cluster can set a very high force for every beat.
    // Cap only the shared stretch. Each spring still enforces its own minimum.
    ["this._updateSpringsByStretchForce();",
     `this._updateSpringsByStretchForce();
      const budget = this.liveGPBends ? Math.max(236, this.minVoiceWidth * 1.06) : Math.max(292, this.minVoiceWidth * 1.12);
      if (this.calculateVoiceWidth(this.minStretchForce) > budget) {
        let low = 0, high = this.minStretchForce;
        for (let i = 0; i < 12; i++) {
          const mid = (low + high) / 2;
          if (this.calculateVoiceWidth(mid) > budget) high = mid;
          else low = mid;
        }
        this.minStretchForce = low;
      }`],
    // A plain tied continuation of a rising bend carries rhythm only.
    // Retain fret reminders for releases, slides and new bars.
    ["if (n.beat.index === 0 && this.renderer.settings.notation.notationMode === 0 || (n.bendType === 2",
     "if (n.slideOutType !== 0 || n.bendType===7 || (n.tieOrigin?.hasBend && n.tieOrigin.bendType!==2 && !n.hasBend && !n.isTieOrigin) || n.beat.index === 0 && this.renderer.settings.notation.notationMode === 0 || (n.bendType === 2"],
    ["this.tabBendLabelPadding = .3 * this.oneStaffSpace;", "this.tabBendLabelPadding = .86 * this.oneStaffSpace;"],
    ["if (!isMultiBeatBend) endX -= tabBendArrowSize / 2;",
     `if (!isMultiBeatBend) {
        endX -= tabBendArrowSize / 2 + (endBeat?.nextBeat?.graceType ? 4 : 0);
        if (note.isTieDestination && note.bendType===7 && endBeat?.isLastOfVoice)
          endX -= Math.min(12, Math.max(0, endX-startX-24));
      }
      else if (endNote.hasBend && endNoteRenderer.staff === startNoteRenderer.staff) {
        // Match the next hold/release anchor. No gap between consecutive curves.
        endX = cx + endNoteRenderer.x + endNoteRenderer.getBeatX(endNote.beat, 2);
      } else if (note.tieDestination && note.tieDestination.beat.voice.bar === note.beat.voice.bar) {
        const stop = cx + startNoteRenderer.x + startNoteRenderer.getBeatX(note.tieDestination.beat, 0);
        endX = Math.min(endX, Math.max(startX + 8, stop - tabBendArrowSize));
      }`],
    ["if (i === 0) cx += this.renderer.smuflMetrics.postNoteEffectPadding;",
     "if (i === 0 && !note.isContinuedBend && !note.isTieDestination && !(note.isTieOrigin && this._paintEndNote?.hasBend)) cx += this.renderer.smuflMetrics.postNoteEffectPadding;"],
    ["else y2 = cy - smufl.tabBendPerValueHeight * secondPt.lineValue;",
     `else y2 = cy - smufl.tabBendPerValueHeight * secondPt.lineValue;
      if (note.bendType === 6 && firstPt.value === 0) y2 = Math.min(y2, y1 - 15);`],
    ["const stackedHeight = smufl.tabBendStaffPadding + labelTop;",
     "if (this._notes.some(n=>n.bendType===6)) bendHeight += 14; const stackedHeight = smufl.tabBendStaffPadding + labelTop;"],
    ["canvas.bezierCurveTo((x1 + x2) / 2, y1, x2, y1, x2, y2 + arrowOffset);",
     `if (secondPt.value < firstPt.value)
         canvas.bezierCurveTo(x1+(x2-x1)*.58, y1, x2, y1+(y2-y1)*.25, x2, y2 + arrowOffset);
       else canvas.bezierCurveTo((x1 + x2) / 2, y1, x2, y1, x2, y2 + arrowOffset);`],
    ["const arrowSize = smufl.glyphWidths.get(60284);","const arrowSize = smufl.glyphWidths.get(60284) * .74;"],
    ["canvas.font = this.renderer.resources.tablatureFont;\n\t\t\t\tconst hasTrill",
      "canvas.font = n.beat.graceType && this.renderer.settings.notation.smallGraceTabNotes ? this.renderer.resources.graceFont : this.renderer.resources.tablatureFont;\n\t\t\t\tconst hasTrill"],
    ["if (tremoloGlyph) tremoloGlyph.x = effectX;",
     "if (tremoloGlyph) { tremoloGlyph.x = effectX; if (this.container.beat.duration===2 && this.noteNumbers) tremoloGlyph.y += 4; }"],
    // Whole notes have no stem to align to. Center the narrower X within
    // its own chord column, keeping displaced seconds and other voices apart.
    ["this._alignNoteHeadsGroup(noteGroup);",
     `this._alignNoteHeadsGroup(noteGroup);
      if (this.beat?.duration === 1) {
        for (const head of this._infos) {
          if (!(head instanceof DeadNoteHeadGlyph)) continue;
          const column = noteGroup.correctNotes.includes(head) ? noteGroup.correctNotes : noteGroup.displacedNotes;
          const ref = column?.find(g => g.note?.beat === this.beat && !g.note.isDead && !g.centerOnStem);
          if (ref) head.x = ref.x + (ref.width - head.width) / 2;
        }
      }`],
    // A displaced head only extends the ledger lines it actually needs.
    ["const lineWidth = this.width + lineExtension * 2 - this.noteStartX;",
     `if (this.minStepsNote.steps > -2 && this.maxStepsNote.steps < scoreRenderer.drawnLineCount * 2) return;
      const paintLedger = (step, top, trimLeft, trimRight) => {
        let left = Infinity, right = -Infinity;
        for (const head of this._infos) {
          if (top ? head.steps > step : head.steps < step) continue;
          left = Math.min(left, head.x);
          right = Math.max(right, head.x + head.width);
        }
        left = Math.max(left - lineExtension, this.noteStartX - lineExtension + trimLeft);
        right = Math.min(right + lineExtension, this.width + lineExtension - trimRight);
        if (right > left) canvas.fillRect(cx + left, cy + y - lineYOffset, right - left, lineYOffset * 2);
      };`],
    ["let y = firstTopLedgerY;", "let step = -2, y = firstTopLedgerY;"],
    ["canvas.fillRect(cx - lineExtension + this.noteStartX + topTrimLeft, cy + y - lineYOffset, lineWidth - topTrimLeft - topTrimRight, this.renderer.smuflMetrics.legerLineThickness * scale);",
     "paintLedger(step, true, topTrimLeft, topTrimRight); step -= 2;"],
    ["y = firstBottomLedgerY;", "step = scoreRenderer.drawnLineCount * 2; y = firstBottomLedgerY;"],
    ["canvas.fillRect(cx - lineExtension + this.noteStartX + bottomTrimLeft, cy + y - lineYOffset, lineWidth - bottomTrimLeft - bottomTrimRight, this.renderer.smuflMetrics.legerLineThickness * scale);",
     "paintLedger(step, false, bottomTrimLeft, bottomTrimRight); step += 2;"],
    // Reserve the extra articulation gap before measuring effect overflow.
    ["aboveBeatEffectsY -= effect.height;", "aboveBeatEffectsY -= effect.height + (effect instanceof ArticStaccatoAboveGlyph ? 2.5 : 0);"],
    ["effect.y = belowBeatEffectsY;", "if (effect instanceof ArticStaccatoAboveGlyph) belowBeatEffectsY += 2.5; effect.y = belowBeatEffectsY;"],
    // Seconds can displace one head across the stem. Anchor the articulation
    // to the most populated column, preferring the outer head on a tie.
    ["if (minEffectY !== null) scoreRenderer.registerBeatEffectOverflowsForBeat",
     `const dot = aboveBeatEffects?.get("Staccato") ?? belowBeatEffects?.get("Staccato");
      if (dot && !this.beat.deadSlapped) {
        const columns = new Map();
        for (const note of this.beat.notes) {
          const head = this.getNoteGlyph(note);
          if (!head) continue;
          const center = head.x + head.width / 2;
          columns.set(center, (columns.get(center) ?? 0) + 1);
        }
        const outer = aboveBeatEffects?.has("Staccato") ? this.minStepsNote : this.maxStepsNote;
        let anchor = outer.x + outer.width / 2;
        for (const [x, count] of columns) if (count > (columns.get(anchor) ?? 0)) anchor = x;
        dot.x = anchor - this.width / 2;
      }
      if (minEffectY !== null) scoreRenderer.registerBeatEffectOverflowsForBeat`],
    // Both fret stacks and rhythm slashes use a single articulation lane.
    ["var TabBeatGlyph = class TabBeatGlyph extends BeatOnNoteGlyphBase {",
     `var TabBeatGlyph = class TabBeatGlyph extends BeatOnNoteGlyphBase {
      paint(cx, cy, canvas) {
        super.paint(cx, cy, canvas);
        if (!this._tabStaccato) return;
        const color = ElementStyleHelper.applyBeat(canvas, 11, this.container.beat);
        try { this._tabStaccato.paint(cx + this.x, cy + this.y, canvas); }
        finally { ElementStyleHelper.restore(canvas, color); }
      }`],
    ["this.stemX = this.slash ? this.slash.x + this.slash.stemX : this.middleX;",
     `this.stemX = this.slash ? this.slash.x + this.slash.stemX : this.middleX;
      this._tabStaccato = null;
      const marked = this.slash ? this.container.beat.notes.some(n => n.isVisible && n.isStaccato)
        : this.noteNumbers?.noteGlyphs.some(g => !g.isEmpty && g.note.isStaccato);
      if (marked) {
        const dot = new ArticStaccatoAboveGlyph(this.onTimeX, 0);
        dot.renderer = tabRenderer;
        dot.doLayout();
        dot.y = tabRenderer.getLineY(0) - tabRenderer.resources.tablatureFont.size / 2 - 4 - dot.height;
        this._tabStaccato = dot;
        tabRenderer.registerBeatEffectOverflowsForBeat(this.container.beat, dot.y, dot.y + dot.height);
      }`],
    // Match the visible TAB column for both the oval and its detached stem.
    // An X occupies a string just like a fret. Leave tied/ghost labels alone.
    ["var TabNoteChordGlyph = class extends Glyph {",
      `var TabNoteChordGlyph = class extends Glyph {
        get liveGPHalf() {
          return this.beat.duration === 2 && !this._isGrace && this._notes.length > 0
            && this.maxStringNote.string - this.minStringNote.string === this._notes.length - 1
            && this._notes.every(g => !g.isEmpty && /^(?:[0-9]+|X)$/.test(g._noteString));
        }
        // Share the actual ink boundary with the rhythm stem. A tall oval
        // has a slightly higher center and more room around its fret column.
        get liveGPHalfOval() {
          const tall = this._notes.length > 2;
          const pad = this.renderer.resources.tablatureFont.size / 2;
          const ys = this._notes.map(g => g.y);
          return {
            tall,
            top: Math.min(...ys) - pad - (tall ? 4 : 1),
            bottom: Math.max(...ys) + pad + (tall ? 2 : 1)
          };
        }`],
    // Keep tremolo strokes next to the oval. Only a bottom-string oval
    // needs extra stem length below the normal rhythm baseline.
    ["let effectY = this.getHighestNoteY(2) + tabHeight / 2;",
     `let effectY = this.getHighestNoteY(2) + tabHeight / 2;
      if (this.beat.isTremolo && this.liveGPHalf) {
        effectY = Math.max(...this._notes.map(g => g.y)) + tabHeight / 2 + (this._notes.length > 2 ? .5 : -.5);
      }`],
    ["g.paintCentered(cx, cy, canvas, w);",
      `g.paintCentered(cx, cy, canvas, w);
        }
        if (this.liveGPHalf) {
          const { top, bottom, tall } = this.liveGPHalfOval;
          const x = cx + w/2, y = cy + (top+bottom)/2;
          const rx = w/2 + (tall ? 4 : 3.5);
          const ry = (bottom-top)/2;
          const k = tall ? .7 : .552285;
          canvas.beginPath();
          canvas.moveTo(x,y-ry);
          canvas.bezierCurveTo(x+rx*k,y-ry,x+rx,y-ry*k,x+rx,y);
          canvas.bezierCurveTo(x+rx,y+ry*k,x+rx*k,y+ry,x,y+ry);
          canvas.bezierCurveTo(x-rx*k,y+ry,x-rx,y+ry*k,x-rx,y);
          canvas.bezierCurveTo(x-rx,y-ry*k,x-rx*k,y-ry,x,y-ry);
          canvas.stroke();`],
    // Start short TAB slide-outs outside the oval. Keep slide targets fixed.
    ["const offsetX = this.renderer.smuflMetrics.postNoteEffectPadding;",
     `const circled = (this._outType === 3 || this._outType === 4) && this._startNote.beat.duration === 2
        && startNoteRenderer.getBeatContainer(this._startNote.beat)?.onNotes?.noteNumbers?.liveGPHalf;
      const offsetX = this.renderer.smuflMetrics.postNoteEffectPadding + (circled ? 4 : 0);`],
    // LiveGP moves through rests from the left edge, not the centered glyph.
    // Target that edge for seeks and playback, without alphaTab's normal 2x
    // transition extrapolation. Condensed rests can also point backwards.
    ["let startBeatX = beatBoundings.onNotesX;",
      `let startBeatX = beatBoundings.onNotesX;
       let cursorTicks = lookupResult.tickDuration;
       const remaining = lookupResult.masterBar.end - lookupResult.start;
       const nextIndex = nextBeat?.voice.bar.index;
       const enteringRest = nextIndex !== undefined && nextIndex !== barBoundings.index &&
         cursorHandler.liveGPIsRest?.(nextIndex);
       const stopAtBarline = enteringRest || nextBeatX < startBeatX ||
         (remaining > 0 && cursorTicks > remaining && nextBeatX >= barBounds.x + barBounds.w);
       if (stopAtBarline) {
         nextBeatX = barBoundings.realBounds.x + barBoundings.realBounds.w;
         if (remaining > 0 && cursorTicks > remaining) {
           duration *= remaining / cursorTicks;
           cursorTicks = remaining;
         }
       }`],
    ["let ratioPosition = lookupResult.tickDuration > 0 ? relativePosition / lookupResult.tickDuration : 0;",
      "let ratioPosition = cursorTicks > 0 ? Math.max(0, relativePosition / cursorTicks) : 0;"],
    ["cursorHandler.transitionBeatCursor(beatCursor, beatBoundings, startBeatX, nextBeatX, duration, cursorMode);",
      "cursorHandler.transitionBeatCursor(beatCursor, beatBoundings, startBeatX, nextBeatX, duration, stopAtBarline ? 0 : cursorMode);"],
    // Use GM wood blocks in the loaded SoundFont. Key 33 is missing in many kits.
    ["this.percussionKeys.add(SynthConstants.MetronomeKey);",
      "this.percussionKeys.add(76); this.percussionKeys.add(77);"],
    ["this.channelNoteOff(this._metronomeChannel, SynthConstants.MetronomeKey);",
      "for (const key of [76,77]) this.channelNoteOff(this._metronomeChannel, key);"],
    ["this.channelNoteOn(this._metronomeChannel, SynthConstants.MetronomeKey, 95 / 127);",
      "const accent = m.event.metronomeNumerator === 0; this.channelNoteOn(this._metronomeChannel, accent ? 76 : 77, accent ? 1 : 0.78);"],
    // TAB and slash staves share this layout logic. A beam may begin with
    // ordinary notes and contain several distinct tuplets further along.
    ...Array(2).fill([
      "const group = h.beats[0].tupletGroup;\n\t\t\t\tif (group.beats.length > 0 && group.beats[0] === h.beats[0]) {",
      `for (const beat of h.beats) {
          const group = beat.tupletGroup;
          if (!group || group.beats[0] !== beat) continue;`,
    ]),
    // Reserve two independent rows above the notation. alphaTab's category
    // 3 shares a baseline across a system, while category 2 floats per bar.
    [
      'effectId: "EffectChordNames",',
      'effectId: "EffectChordNames", contributesToBeatSpacing: true,',
    ],
    [
      'placementCategory: 2\n\t};\n\t// src/rendering/glyphs/CrescendoGlyph.ts',
      'placementCategory: 3\n\t};\n\t// src/rendering/glyphs/CrescendoGlyph.ts',
    ],
    // Marker y is the top of its band. Do not inherit the previous glyph's baseline.
    [
      "renderer.resources.elementFonts.get(25), 0);",
      "renderer.resources.elementFonts.get(25), 0, 0);",
    ],
    [
      'placementCategory: 2\n\t};\n\t// src/rendering/glyphs/NoteOrnamentGlyph.ts',
      'placementCategory: 4\n\t};\n\t// src/rendering/glyphs/NoteOrnamentGlyph.ts',
    ],
    [
      "if (band.info.placementCategory === 3) while (groupEnd < bands.length && bands[groupEnd].info.placementCategory === 3",
      "if (band.info.placementCategory >= 3) while (groupEnd < bands.length && bands[groupEnd].info.placementCategory >= 3",
    ],
    [
      "const preBeat = Math.max(0, -glyph.getBoundingBoxLeft());",
      "const gap = this.info.notationElement === 16 ? 5 : 0; const preBeat = gap + Math.max(0, -glyph.getBoundingBoxLeft());",
    ],
    [
      "const postBeat = Math.max(0, glyph.getBoundingBoxRight());",
      "const postBeat = gap + Math.max(0, glyph.getBoundingBoxRight());",
    ],
    [
      "for (let k = 0; k < groupBands.length; k++) {",
      `if (isTop && (groupEffectId === "EffectMarker" || groupEffectId === "EffectChordNames")) {
        groupMagnitude += groupEffectId === "EffectMarker" ? 10 : 5;
        const height = groupBands.reduce((h,b) => Math.max(h,b.height), 0);
        for (const b of groupBands) b.height = height;
      }
      for (let k = 0; k < groupBands.length; k++) {`,
    ],
    // Keep GP8's automatic stem hints separate from UserTransposedPitchStemOrientation.
    // In particular, a leading rest must not claim the direction of a whole beam.
    ['case "GPVersion":', '$&\n          this.liveGP8 = parseInt(n.innerText, 10) === 8;'],
    ['const beatId = node.getAttribute("id");', '$&\n      if (this.liveGP8) beat.liveGPStemHint = null;'],
    ['case "TransposedPitchStemOrientation":',
     `$&
        if (this.liveGP8) {
          beat.liveGPStemHint = c.innerText === "Upward" ? 0 : c.innerText === "Downward" ? 1 : null;
          break;
        }`],
    ["clone.preferredBeamDirection = original.preferredBeamDirection;",
     "$&\n      clone.liveGPStemHint = original.liveGPStemHint;"],
    // checkBeat also probes the first beat of the next group. Commit a flip
    // only after accepting that beat, and ignore GP8 overrides on rests.
    ["if (beat.invertBeamDirection) this.invertBeamDirection = true;", ""],
    ["if (this.preferredBeamDirection == null && beat.preferredBeamDirection !== null) this.preferredBeamDirection = beat.preferredBeamDirection;",
     `if (!beat.isRest || beat.liveGPStemHint === undefined) {
          if (beat.invertBeamDirection) this.invertBeamDirection = true;
          $&
        }`],
    ["var ScoreBarRenderer = class ScoreBarRenderer extends LineBarRenderer {",
     gpStemDirection.toString() + "\n$&"],
    ["if (helper.preferredBeamDirection !== null) return helper.preferredBeamDirection;",
     `$&
      const gpDirection = gpStemDirection(helper);
      if (gpDirection != null) return this._invertBeamDirection(helper, gpDirection);`],
    // Choose a free staff line before reserving the rest's collision box.
    // This hook is inside the automatic branch, after authored rest positions.
    [
      "var ScoreBeatGlyph = class ScoreBeatGlyph extends BeatOnNoteGlyphBase {",
      voiceRestSteps.toString() + "\n$&",
    ],
    [
      "if (beat.duration === 1 && lineCount !== 1 && lineCount !== 3) steps -= 2;",
      "$&\n\t\t\t\tsteps = voiceRestSteps(beat, steps, BeamingHelper.computeLineHeightsForRest);",
    ],
    // Collision slots are keyed by displayStart. Test the full interval,
    // including a taller rest that encloses the first voice completely.
    ["applyRestCollisionOffset(beat, currentY, linesToPixel) {",
     "$&\n      if (Number.isFinite(beat.restDisplayTone) && Number.isFinite(beat.restDisplayOctave)) return 0;"],
    ["reservedAreas.has(beat.playbackStart)", "reservedAreas.has(beat.displayStart)"],
    ["reservedAreas.get(beat.playbackStart)", "reservedAreas.get(beat.displayStart)"],
    ["oldRestTopY >= slotTopY && oldRestTopY <= slotBottomY || oldRestBottomY >= slotTopY && oldRestBottomY <= slotBottomY",
     "oldRestTopY <= slotBottomY && oldRestBottomY >= slotTopY"],
    // A two-voice GP8 staff places the second voice below the first.
    ["if (beat.voice.index === 1) newRestTopY = reservedSlots.topY",
     `const bar = beat.voice.bar;
      const lower = beat.liveGPStemHint !== undefined && !bar.staff.isPercussion &&
          bar.staff.standardNotationLineCount === 5 && bar.filledVoices.size === 2;
      if (beat.voice.index === 1 && !lower) newRestTopY = reservedSlots.topY`],
    ["else newRestTopY = reservedSlots.bottomY;",
     "else newRestTopY = reservedSlots.bottomY + (lower ? linesToPixel : 0);"],
    ["existingRests.has(this.container.beat.playbackStart) && existingRests.get(this.container.beat.playbackStart).has(this.container.beat.playbackDuration) && existingRests.get(this.container.beat.playbackStart).get(this.container.beat.playbackDuration)",
     "existingRests.get(this.container.beat.displayStart)?.has(this.container.beat.playbackDuration) && existingRests.get(this.container.beat.displayStart).get(this.container.beat.playbackDuration)"],
    // Keep automatic ottavas out of GP's authored values and MIDI generation.
    [
      "get displayValueWithoutBend() {",
      `get liveGPSteps() {
        return AccidentalHelper.computeStepsWithoutAccidentals(this.beat.voice.bar, this);
      }
      get displayValueWithoutBend() {`,
    ],
    ["switch (this.beat.ottava) {", "switch (this.beat.liveGPOttava ?? this.beat.ottava) {"],
    ["switch (beat.ottava) {", "switch (beat.liveGPOttava ?? beat.ottava) {"],
    ["new OttavaGlyph(beat.ottava, aboveStaff)", "new OttavaGlyph(beat.liveGPOttava ?? beat.ottava, aboveStaff)"],
    ["return from.ottava === to.ottava;", "return (from.liveGPOttava ?? from.ottava) === (to.liveGPOttava ?? to.ottava);"],
    // alphaTab 1.9 moves low notes but only registers the upper effect.
    // Attach the matching lower band to the standard staff, never to TAB.
    ["effect: createOttaviaEffectInfo(true),",
      "effect: createOttaviaEffectInfo(false), mode: 1 }, { effect: createOttaviaEffectInfo(true),"],
    ['new LineRangedGlyph("LetRing", 23)', 'new LineRangedGlyph("Let ring", 23)'],
    // CSS owns beat width. Keep vertical scaling but avoid shrinking 3px to .03px.
    ["beatCursorContainer.width = 3;", "beatCursorContainer._xscale = 1; beatCursorContainer.width = 3;"],
    // Position events continue while a background tab's animation frames are
    // suspended. Invalidate every stage, including a pending CSS transition.
    [
      "_onPlayerPositionChanged(e) {",
      `_liveGPCursorEpoch = 0;
      liveGPResumeCursor(tick, speed) {
        this._liveGPCursorEpoch++;
        this._cursorUpdateTick(tick, false, speed, false, true);
      }
      _liveGPCursorFrame(action) {
        if (document.hidden) return;
        const epoch = this._liveGPCursorEpoch;
        this.uiFacade.beginInvoke(() => {
          if (!this._isDestroyed && !document.hidden && epoch === this._liveGPCursorEpoch) action();
        });
      }
      _onPlayerPositionChanged(e) {`,
    ],
    ...[
      "\n\t\t\t\tconst cursorSpeed = e.modifiedTempo / e.originalTempo;",
      "\n\t\t\t\tthis._internalCursorUpdateBeat(",
      "\n\t\t\t\t\t\tcursorHandler.transitionBeatCursor(",
    ].map(body => ["this.uiFacade.beginInvoke(() => {" + body, "this._liveGPCursorFrame(() => {" + body]),
    [
      "const isDown = this.tieDirection === 1;",
      `const isDown = this.tieDirection === 1;
      if (/^(tab|score)\\.tie\\.[0-9]+$/.test(this.slurEffectId)) {
        const n = this.startNote, dest = this.endNote;
        const a = n.beat, b = dest.beat, tab = this.slurEffectId.startsWith("tab.");
        const slash = a.slashed && b.slashed;
        if (slash && n !== a.notes.find(v => v.isVisible && v.tieDestination?.beat === b)) return;
        const left = this.lookupStartBeatRenderer(), right = this.lookupEndBeatRenderer();
        if ((slash || tab && n.string === dest.string) && left && right && left.staff.system === right.staff.system) {
          const x1 = cx + (slash ? left.x + left.getBeatX(a, 2) : this._startX);
          const x2 = cx + (slash ? right.x + right.getBeatX(b, 2) : this._endX);
          const count = left.bar.staff.tuning.length;
        const side = !slash && tab && a.notes.some(v=>v.hasBend) && a.notes.length>1
          ? (n.string === Math.max(...a.notes.map(v=>v.string)) ? -1 : 1)
          : tab && (dest.bendType===7 || n.bendType===2 && !dest.hasBend && a.voice.bar===b.voice.bar) ? 1 : slash || n.string <= count / 2 ? 1 : -1;
          const line = tab ? left.getLineY(slash ? Math.floor((count-1)/2) : count-n.string) : left.getScoreY(4);
          const y = cy + rendererY + line + side * (slash ? (tab ? 14.5 : 11) : 2);
          let start = x1 + (slash ? -5 : 4 + String(n.fret).length * 2);
        let end = x2 - (slash ? (tab ? 10 : 6) : (a.voice.bar === b.voice.bar ? 2 : 8 + String(dest.fret).length * 2));
        const tiedSlide = tab && !slash && dest.slideOutType && a.voice.bar===b.voice.bar;
        if (tiedSlide) {
          start = cx + left.x + left.getNoteX(n, 2) + 1.5;
          end = cx + right.x + right.getNoteX(dest, 0) - 1.5;
        }
        if (tab && !slash && dest.bendType===7 && a.voice.bar===b.voice.bar) {
          end -= 9;
          start = Math.max(start, end-32);
        }
        if (tab && !slash && b.notes.some(v=>v.bendType===3 || v.tieDestination?.bendType===7) && a.voice.bar === b.voice.bar)
          end = Math.min(end, start + (a.notes.length>1 ? 32 : 15));
          if (end - start > 3) {
            const inset = (end-start)*.28, depth = side*Math.min(6,(end-start)*(tiedSlide ? .42 : .26));
            canvas.beginPath();
            canvas.moveTo(start,y);
            canvas.bezierCurveTo(start+inset,y+depth,end-inset,y+depth,end,y);
            canvas.bezierCurveTo(end-inset,y+depth-side*1.7,start+inset,y+depth-side*1.7,start,y);
            canvas.fill();
            return;
          }
        }
      }`,
    ],
    // Give large fret numbers room without changing standard notation.
    ["return this.smuflMetrics.tabLineSpacing;",
     "return Math.max(this.smuflMetrics.tabLineSpacing, this.resources.tablatureFont.size - 2);"],
    // Shorten adjacent slide tips instead of stretching the whole bar.
    ...["previousBeat", "nextBeat"].map(neighbor => [
      "const sizeX = this.renderer.smuflMetrics.simpleSlideWidth;",
      `const neighbor = this._startNote.beat.${neighbor};
       const paired = neighbor?.voice.bar === this._startNote.beat.voice.bar &&
         neighbor.notes.some(n => n.string === this._startNote.string && ${neighbor === "previousBeat" ? "(n.slideOutType === 3 || n.slideOutType === 4)" : "n.slideInType !== 0"});
       const sizeX = this.renderer.smuflMetrics.simpleSlideWidth * (paired ? .65 : 1);`
    ]),
    // Labeled shifts and legato slides only need a diagonal on TAB.
    ["var ScoreSlideLineGlyph = class extends Glyph {",
     `var ScoreSlideLineGlyph = class extends Glyph {
      _hasSlideLabel() {
        const note = this._startNote;
        return (this._outType === 1 || this._outType === 2) && note.slideTarget &&
          this.renderer.settings.notation.isNotationElementVisible(57) && hasSegment(note.beat, 1);
      }`],
    ["_getAccidentalsWidth(renderer, beat) {\n\t\t\treturn renderer.getBeatContainer(beat).accidentalsWidth;\n\t\t}\n\t\t_computeSlideOut() {",
     `_getAccidentalsWidth(renderer, beat) {
        return renderer.getBeatContainer(beat).accidentalsWidth;
      }
      _computeSlideOut() {
        if (this._hasSlideLabel()) return null;`],
    // Clear the accidental between the slur and the destination head.
    ["var ScoreEffectSlurGlyph = class ScoreEffectSlurGlyph extends ScoreSlurGlyph {",
     `var ScoreEffectSlurGlyph = class ScoreEffectSlurGlyph extends ScoreSlurGlyph {
      getTieHeight(...args) {
        const height = super.getTieHeight(...args);
        const dest = this.endNote;
        if (dest?.slideOrigin?.beat === this._startBeat && this._startBeat.voice.bar === this._endBeat.voice.bar &&
            this.lookupEndBeatRenderer()?.getBeatContainer(this._endBeat)?.accidentalsWidth > 0)
          return height + this.renderer.smuflMetrics.oneStaffSpace * .45;
        return height;
      }`],
    // Shift slides have a destination but no legato arc. Reuse the label
    // layout without creating a slur or changing playback articulation.
    ["function hasSegment(beat, kind) {",
     `function isShiftSlideLabel(n, kind) {
        return kind === 1 && n.slideOutType === 1 && n.slideTarget != null;
      }
      function hasSegment(beat, kind) {`],
    ["n.isVisible && n.effectSlurSegment && n.effectSlurSegment.kind === kind",
     "n.isVisible && (n.effectSlurSegment?.kind === kind || isShiftSlideLabel(n, kind))"],
    ["const segment = n.effectSlurSegment;",
     `const segment = isShiftSlideLabel(n, kind)
        ? { kind, text: null, fromNote: n, toNote: n.slideTarget }
        : n.effectSlurSegment;`],
    // alphaTab stores rests separately. A beam override applies only to
    // the next boundary, so consult the intervening rest after a note.
    ["else switch (this.beats[this.beats.length - 1].beamingMode) {",
     `else switch ((this.restBeats?.length && this.restBeats[this.restBeats.length - 1] === beat.previousBeat
        ? beat.previousBeat : this.beats[this.beats.length - 1]).beamingMode) {`],
    // A chord followed by rhythm slashes has no melodic contour. Level
    // the beam at its outer end before computing stem and rest clearance.
    ["const drawingInfo = this.initializeBeamDrawingInfo(h, direction);",
     `const drawingInfo = this.initializeBeamDrawingInfo(h, direction);
      if (h.beats.length > 1 && h.beats.every((beat, i) => i === 0 || beat.slashed)) {
        drawingInfo.startY = drawingInfo.endY = direction === 0
          ? Math.min(drawingInfo.startY, drawingInfo.endY)
          : Math.max(drawingInfo.startY, drawingInfo.endY);
      }`],
    // Fill touching SVG stems and beams once. Separate fills double the
    // opacity of fractional edge pixels where the two shapes overlap.
    ["paintBar(cx, cy, canvas, h, beamsElement) {",
     `paintBar(cx, cy, canvas, h, beamsElement) {
      const target = canvas;
      let ink = null;
      const flush = () => {
        if (!ink) return;
        const previous = target.color;
        target.color = ink;
        target.fill();
        target.color = previous;
        ink = null;
      };
      if (target instanceof SvgCanvas) canvas = {
        color: target.color,
        fillRect(x, y, w, height) {
          if (w > 0 && height > 0) this.beamPolygon(x, y, x + w, y, height);
        },
        beamPolygon(x1, y1, x2, y2, size) {
          if (ink && ink.rgba !== this.color.rgba) flush();
          if (!ink) target.beginPath();
          ink = this.color;
          // Keep all subpaths clockwise for the SVG nonzero fill rule.
          const top = Math.min(size, 0), bottom = Math.max(size, 0);
          target.moveTo(x1, y1 + top);
          target.lineTo(x2, y2 + top);
          target.lineTo(x2, y2 + bottom);
          target.lineTo(x1, y1 + bottom);
          target.closePath();
        }
      };`],
    ["if (h.graceType === 2) {\n\t\t\t\tconst beatLineX = this.getBeatX(h.beats[0], 3);",
     `flush();
      canvas = target;
      if (h.graceType === 2) {
        const beatLineX = this.getBeatX(h.beats[0], 3);`],
    ["static paintSingleBar(canvas, x1, y1, x2, y2, size) {",
     `static paintSingleBar(canvas, x1, y1, x2, y2, size) {
        if (canvas.beamPolygon) return canvas.beamPolygon(x1, y1, x2, y2, size);`],
    // Draw the whole stem group first. End halfway inside the primary beam
    // and cover the full stem width, including on slopes and fractional zoom.
    ["const y2 = cy + this.y + this.calculateBeamY(h, stemX);",
     "const y2 = cy + this.y + this.calculateBeamY(h, stemX) + barSize / 2;"],
    ["this.paintBeamingStem(beat, cy + this.y, cx + this.x + stemX, stemY1, stemY2, canvas);",
     `this.paintBeamingStem(beat, cy + this.y, cx + this.x + stemX, stemY1, stemY2, canvas);
      }
      for (const [i, beat] of h.beats.entries()) {
        if (beat.deadSlapped) continue;
        const stemX = this.getBeatX(beat, 3);`],
    ["let barStartX = Math.floor(stemX + stemThickness);", "let barStartX = stemX;"],
    ["barEndX = Math.floor(this.getBeatX(h.beats[i + 1], 3));", "barEndX = this.getBeatX(h.beats[i + 1], 3) + stemThickness;"],
    ["if (isFullBarJoin) barEndX = Math.ceil(this.getBeatX(h.beats[i + 1], 3));",
     "if (isFullBarJoin) barEndX = this.getBeatX(h.beats[i + 1], 3) + stemThickness;"],
    ["barEndX = Math.ceil(stemX);", "barEndX = stemX + stemThickness;"],
    // Even steps are staff or ledger lines. Reserve spaces for their own
    // notes first, then place line dots above unless a second occupies it.
    [
      "for (const note of this.container.beat.notes) if (note.isVisible) {\n\t\t\t\t\tconst g = this._createBeatDot(sr.getNoteSteps(note), group);",
      `const beat = this.container.beat;
      const visible = beat.notes.filter(n => n.isVisible);
      const steps = new Map();
      for (const note of visible) {
        steps.set(beat.slashed ? sr.heightLineCount - 2 : sr.getNoteSteps(note), note);
      }
      const occupied = new Set([...steps.keys()].filter(step => step % 2 !== 0));
      for (const [step, note] of steps) {
        let line = step;
        if (step % 2 === 0) {
          line = step - 1;
          if (occupied.has(line)) line = step + 1;
          while (occupied.has(line)) line += 2;
          occupied.add(line);
        }
        const g = this._createBeatDot(line, group);`,
    ],
    [
      "const y = this.getNoteY(this.container.beat.maxNote, 4);",
      "const y = tabRenderer.getLineY(tabRenderer.bar.staff.tuning.length - 1) + 12;",
    ],
    [
      "const previousColor = ElementStyleHelper.applyBeat(canvas, 7, beat);\n\t\t\ttry {\n\t\t\t\tlet holes = [];",
      `const previousColor = ElementStyleHelper.applyBeat(canvas, 7, beat);
      try {
        // Detach stems from circled half notes and hidden tied fret numbers.
        const numbers = beat.duration === 2 && this.getBeatContainer(beat)?.onNotes?.noteNumbers;
        const half = numbers?.liveGPHalf;
        const continued = beat.notes.length && beat.notes.every(n => n.isTieDestination && !n.slideOutType &&
          (n.bendType===3 || n.bendType===7 || (!n.hasBend && (!n.tieOrigin?.hasBend || n.tieOrigin.bendType===2 || n.isTieOrigin))));
        if (!beat.slashed && !beat.isRest && (half || (beat.index > 0 && continued))) {
          if (beat.notes.some(n=>n.bendType===3 && n.tieOrigin?.bendType===5)) {
            const group = this.helpers.getBeamingHelperForBeat(beat)?.beats;
            if (group && group.indexOf(beat)>0 && group.at(-1)!==beat) return;
          }
          const lastLine = cy + this.getLineY(this.bar.staff.tuning.length - 1);
          const tremolo = half && beat.isTremolo && numbers.beatEffects.get("tremolo");
          const extend = tremolo && numbers.minStringNote.string === 1;
          const markBottom = tremolo && cy + tremolo.y + tremolo.height;
          let start = extend ? markBottom + .75
            : tremolo ? Math.min(markBottom + 2, bottomY - 5) : Math.max(topY, lastLine + 3);
          if (half && !tremolo) start = Math.max(start, cy + numbers.y + numbers.liveGPHalfOval.bottom + 3.5);
          const end = extend ? start + 4 : bottomY;
          if (end > start) canvas.fillRect(x, start, this.smuflMetrics.stemThickness, end - start);
          return;
        }
        let holes = [];`,
    ],
    // Apply the same boundaries in layout and the playback tick lookup. A
    // marked bar must be excluded even when it would start a new rest group.
    [
      "if (!bar.isRestOnly) {",
      "if (!bar.isRestOnly || t.liveGPSeparateRests?.has(masterBar.index)) {",
    ],
    [
      "if (currentGroupStartIndex > startIndex && masterBar.previousMasterBar &&",
      "if (masterBar.index > startIndex && masterBar.previousMasterBar &&",
    ],
    // Tempo is shown in the transport. A hidden sync adjustment shouldn't
    // interrupt a rest, but leave every tempo event on the playback timeline.
    [
      "if (a.value !== tempo) hasTempoChange = true;",
      "if (a.value !== tempo && !stylesheet.liveGPHideTempo) hasTempoChange = true;",
    ],
    // A collapsed rest takes its right barline from the final measure in the group.
    [
      "const bar = this.renderer.bar;\n\t\t\tconst masterBar = bar.masterBar;\n\t\t\tconst actualLineType = this._isRight",
      "const bar = this._isRight ? this.renderer.lastBar : this.renderer.bar;\n\t\t\tconst masterBar = bar.masterBar;\n\t\t\tconst actualLineType = this._isRight",
    ],
    // Partial painting uses renderer indices; score navigation uses source indices.
    [
      "currentPartial.width += result.width;\n\t\t\t\tcurrentBarIndex++;",
      "currentPartial.width += result.width; currentBarIndex = result.lastMasterBarIndex + 1;",
    ],
    [
      "e.lastMasterBarIndex = partial.masterBars[partial.masterBars.length - 1].index;",
      "e.lastMasterBarIndex = partial.results[partial.results.length - 1].lastMasterBarIndex;",
    ],
    [
      "get showMultiBarRest() {\n\t\t\treturn this.staff.isCascadePrimary;",
      "get showMultiBarRest() { return true;",
    ],
    // Forward actual count-in ticks separately so they never seek the score.
    [
      "this._tickPosition = args.currentTick;\n\t\t\tif (this.sequencer.isPlayingMain)",
      "this._tickPosition = args.currentTick; if(this.sequencer.isPlayingCountIn) this.positionChanged.trigger({...args,liveCount:true}); if (this.sequencer.isPlayingMain)",
    ],
    [
      'case "alphaSynth.positionChanged":',
      'case "alphaSynth.positionChanged": if(data.args.liveCount){window.dispatchEvent(new CustomEvent("livegp-count",{detail:data.args}));break;}',
    ],
    // Muted strums use the same TAB line and height as a regular slash.
    // Narrow the cross before positioning its stem and effects.
    [
      "const effectSpacing = lr.smuflMetrics.onNoteEffectPadding;\n\t\t\tlet effectY = lr.smuflMetrics.glyphHeights.get(this.symbol);",
      "if (this.compactSlash) this.width *= .78; const effectSpacing = lr.smuflMetrics.onNoteEffectPadding;\n\t\t\tlet effectY = lr.smuflMetrics.glyphHeights.get(this.symbol);",
    ],
    [
      "class SlashNoteHeadGlyph extends NoteHeadGlyphBase {",
      `class SlashNoteHeadGlyph extends NoteHeadGlyphBase {
        get compactSlash() {
          return this.beat.slashed && (this.beat.duration >= 4 || SlashNoteHeadGlyph.isMutedSlash(this.beat));
        }
        getStemX(metrics, direction) {
          return super.getStemX(metrics,direction) * (this.compactSlash ? .78 : 1);
        }
        static isMutedSlash(beat) {
          return beat.slashed && beat.notes.length > 0 && beat.notes.every(n => n.isDead);
        }`,
    ],
    [
      "super.paint(cx, cy, canvas);\n\t\t\t\tthis._paintEffects(cx, cy, canvas);",
      `if (this.compactSlash) {
          const muted = SlashNoteHeadGlyph.isMutedSlash(this.beat);
          const x = cx + this.x + this.offsetX - (this.center || this.centerOnStem ? this.width / 2 : 0);
          const y = cy + this.y + this.offsetY, h = this.height / 2;
          const previousWidth = canvas.lineWidth;
          try {
            canvas.lineWidth = (muted ? 1.2 : 1.65) * this.glyphScale;
            canvas.beginPath();
            if (muted) {
              canvas.moveTo(x, y - h);
              canvas.lineTo(x + this.width, y + h);
            }
            canvas.moveTo(x, y + h);
            canvas.lineTo(x + this.width, y - h);
            canvas.stroke();
          } finally { canvas.lineWidth = previousWidth; }
        } else super.paint(cx, cy, canvas);
        this._paintEffects(cx, cy, canvas);`,
    ],
    [
      "beat.voice.bar.staff.capo !== 0;",
      "(beat.voice.bar.staff.liveGPCapo ?? beat.voice.bar.staff.capo) !== 0;",
    ],
    [
      "Capo. fret ${beat.voice.bar.staff.capo}",
      "Capo. fret ${beat.voice.bar.staff.liveGPCapo ?? beat.voice.bar.staff.capo}",
    ],
    // Keep simile playback intact, but map its cursor to each displayed beat.
    [
      "if (playbackBar.id !== bar.id) this.tickLookup.addBeat(",
      "if (playbackBar.id !== bar.id && !bar.liveGPRepeatVoices) this.tickLookup.addBeat(",
    ],
    [
      "if (realBar === beat.voice.bar) this.tickLookup.addBeat(beat, beatStart, audioDuration);",
      `const targetBeat = realBar.liveGPRepeatVoices?.[beat.voice.index]?.beats[beat.index];
      if (targetBeat || realBar === beat.voice.bar) this.tickLookup.addBeat(targetBeat ?? beat, beatStart, audioDuration);`,
    ],
    // Collect actual score note timing before MIDI flattens string and voice data.
    // The score view can be filtered, but MIDI generation always sees all voices.
    [
      "generator.generate();\n\t\t\tthis._tickCache = generator.tickLookup;",
      "const finish = this.liveGPBegin?.(generator); try { generator.generate(); } finally { finish?.(); }\n\t\t\tthis._tickCache = generator.tickLookup;",
    ],
    [
      "const noteSoundDuration = Math.max(noteDuration.untilTieOrSlideEnd, noteDuration.letRingEnd);",
      "const noteSoundDuration = Math.max(noteDuration.untilTieOrSlideEnd, noteDuration.letRingEnd); if(this.liveGPNote && !this.liveGPNote(note,noteStart,noteSoundDuration,beatDuration-brushOffset)) return;",
    ],
    [
      "else presetIndex = this._getPresetIndex(c.bank & 2047, presetNumber);",
      "else presetIndex = this._getPresetIndex(c.bank & 16383, presetNumber);",
    ],
    // A simile is painted in the staff background. Some imports also
    // carry an explicit rest on the same beat. Keep its bounds, not its ink.
    [
      "this.voiceContainer.paint(cx + this.x, cy + this.y, canvas);",
      "if (!this.bar.simileMark || !this.bar.isRestOnly) this.voiceContainer.paint(cx + this.x, cy + this.y, canvas);",
    ],
    [
      "return StaffDisplayResolver.isPrimaryForElement(this.staff, this.resolveRestsDisplay());",
      "return this.bar.simileMark === 0;",
    ],
    [
      "get showTiedNotes() {\n\t\t\treturn this.staff.isCascadePrimary;",
      "get showTiedNotes() { return true;",
    ],
    // The two linked SF2 regions carry independent PCM and pan generators.
    [
      "else if ((shdr.sampleType & 1) !== 0)",
      "else if ((shdr.sampleType & 1) !== 0 || shdr.sampleType === 2 || shdr.sampleType === 4)",
    ],
    [
      "this._player.countInVolume = data.value;",
      "this._player.sequencer.liveGPCount = data.value === 2 ? 2 : 1; this._player.countInVolume = Math.min(1,data.value);",
    ],
    // Include events in the last partial buffer, but never the attack at B.
    [
      "this._currentState.synthData[this._currentState.eventIndex].time < this._currentState.currentTime && this._currentState.currentTime < endTime",
      "this._currentState.synthData[this._currentState.eventIndex].time < Math.min(this._currentState.currentTime, endTime)",
    ],
    [
      'Logger.debug("AlphaSynth", "Finished playback (main looping)");',
      'Logger.debug("AlphaSynth", "Finished playback (main looping)"); this.synthesizer.noteOffAll(true);',
    ],
    [
      "for (let i = 0; i < clickCount; i++) {",
      "if(this.liveGPCount===2) clickCount += timeSignatureNumerator; for (let i = 0; i < clickCount; i++) {",
    ],
  ]) {
    if (!engine.includes(match))
      throw Error("Check alphaTab integration: " + match);
    engine = engine.replace(match, replacement);
  }
  // LiveGP does not use the engine's popup print preview. Use the same-origin
  // classic worker directly, including on hosts where blob workers are blocked.
  engine = engine.replace(/print\(width, additionalSettings = null\) \{\n\s*const preview = window\.open[\s\S]*?\n\t\t\}/,
    'print() { throw new Error("Print preview unavailable"); }')
    .replace(/try \{\n\s*Logger.debug\("AlphaTab", "Creating Blob worker"\);[\s\S]*?return new Worker\(settings.core.scriptFile\);\n\s*\}/,
      'return new Worker(settings.core.scriptFile);');
  if (engine.includes("window.open(") || engine.includes("Creating Blob worker"))
    throw Error("Check alphaTab static host integration");
  // Keep original names for the UI and storage, use portable URLs for hosting.
  engine = patchTabRests(adaptNumbered(patchGpEmptyVoice(engine)));
  const engineUrl = hashed ? "engine/alphaTab-"+hash(engine)+".js" : "engine/alphaTab.js";
  notices[0] = notices[0].replace("engine/alphaTab.js",engineUrl);
  const licenseText = utf8Text(notices.join("\n\n"));
  const licenseUrl = hashed ? "LICENSE-"+hash(licenseText)+".txt" : "LICENSE.txt";
  const parts = new Map();
  function media(name, file, local, base) {
    if (!online) {
      resources.set(local, file);
      return { name, url: "./" + local.split("/").map(encodeURIComponent).join("/") };
    }
    const size = fs.statSync(file).size, chunk = 8 * 1024 * 1024;
    if (!size) throw Error("Empty asset: " + file);
    const urls = [];
    const digest = hash(fs.readFileSync(file));
    for (let offset = 0; offset < size; offset += chunk) {
      const url = base + "-" + digest + "-" + urls.length + ".bin";
      parts.set(url, { file, offset, length: Math.min(chunk, size - offset) });
      urls.push("./" + url);
    }
    return { name, url: urls[0], parts: urls, size, chunk };
  }
  const songAssets = songs.map((f,i) => media(f, dir + "/" + f, "songs/" + i + ".gp", "songs/" + i));
  const fontAssets = fonts.map(f => media(f, fontPath(f), "SoundFonts/" + f, "SoundFonts/GeneralUser-GS"));
  // Keep only the absolute fret positions used by LiveGP. Omit diagram
  // metadata, note names and redundant fingering labels from the client.
  const guitar = JSON.parse(fs.readFileSync("node_modules/@tombatossals/chords-db/lib/guitar.json","utf8"));
  const positions = Object.create(null);
  for (const [key, groups] of Object.entries(guitar.chords)) {
    const bySuffix = positions[key] = Object.create(null);
    for (const group of groups)
      bySuffix[group.suffix] ??= group.positions.map(p =>
        p.frets.map(fret => fret > 0 ? fret + p.baseFret - 1 : fret));
  }
  return {
    base: "./",
    publicDir: false,
    define: {
      __pwaEnabled__: JSON.stringify(pwa !== false),
      __notices__: JSON.stringify(notices),
      __engineUrl__: JSON.stringify("./"+engineUrl),
      __initialSong__: JSON.stringify(initialSong),
      __songs__: JSON.stringify(songAssets),
      __fonts__: JSON.stringify(fontAssets),
      __guitarPositions__: JSON.stringify(positions),
    },
    build: { outDir: out },
    plugins: [
      {
        name: "local-media",
        transformIndexHtml(html) {
          return html.replace(
            "<!-- engine -->",
            '<link rel="license" href="./'+licenseUrl+'"><link rel="preload" as="font" type="font/woff2" crossorigin href="./engine/font/Bravura.woff2"><script defer src="./'+engineUrl+'"></script>',
          );
        },
        configurePreviewServer(server) {
          if (online) return;
          // Vite does not recognize these binary extensions. Avoid running
          // gzip over entire local banks and GP archives on every switch.
          server.middlewares.use((req, _res, next) => {
            if (/^\/(?:SoundFonts\/[^/?]+\.sf[23]|songs\/[^/?]+\.gp)(?:\?|$)/i.test(req.url))
              req.headers["accept-encoding"] = "identity";
            next();
          });
        },
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url.split("?")[0] === "/LICENSE.txt") {
              res.setHeader("Content-Type", "text/plain; charset=utf-8");
              res.end(licenseText);
              return;
            }
            if (req.url.split("?")[0] === "/" + engineUrl) {
              res.setHeader("Content-Type", "application/javascript");
              res.end(engine);
              return;
            }
            const key = decodeURI(req.url.split("?")[0].slice(1));
            const part = parts.get(key);
            if (part) {
              res.setHeader("Content-Type", "application/octet-stream");
              fs.createReadStream(part.file, {
                start: part.offset, end: part.offset + part.length - 1,
              }).pipe(res);
              return;
            }
            const file = resources.get(key);
            if (!file) return next();
            res.setHeader(
              "Content-Type",
              req.url.startsWith("/licenses/") ? "text/plain; charset=utf-8" : file.endsWith(".js")
                ? "application/javascript"
                : "application/octet-stream",
            );
            const size = fs.statSync(file).size;
            res.setHeader("Content-Length", size);
            if (req.method === "HEAD") return res.end();
            const stream = fs.createReadStream(file, { highWaterMark: 256 * 1024 });
            res.on("close", () => stream.destroy());
            stream.on("error", err => res.destroy(err)).pipe(res);
          });
        },
        writeBundle() {
          for (const [url, {file, offset, length}] of parts) {
            const dest = path.join(out, url);
            fs.mkdirSync(path.dirname(dest), {recursive:true});
            const fd = fs.openSync(file, "r");
            try {
              const data = Buffer.alloc(length);
              if (fs.readSync(fd, data, 0, length, offset) !== length) throw Error(file);
              fs.writeFileSync(dest, data);
            } finally { fs.closeSync(fd); }
          }
          for (const [url, file] of resources) {
            const dest = out + "/" + url;
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            if (url.startsWith("licenses/")) fs.writeFileSync(dest, utf8Text(fs.readFileSync(file, "utf8")));
            else fs.copyFileSync(file, dest);
          }
          fs.writeFileSync(out + "/" + engineUrl, engine);
          fs.writeFileSync(out + "/" + licenseUrl, licenseText);
          if (pwa) writePwa(out);
        },
      },
    ],
  };
});


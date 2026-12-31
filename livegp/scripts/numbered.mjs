// LiveGP modifications to the alphaTab numbered staff only. Leave GP notes,
// playback voices, tablature and all other renderers untouched.
export function topNote(beat) {
  return beat.notes.reduce((best, note) => {
    if (!best || (best.isDead && !note.isDead)) return note;
    if (!!best.isDead !== !!note.isDead) return best;
    return note.realValue > best.realValue ? note : best;
  }, null);
}

// Relative major is always 1, minor tonic is 6. Octave dots describe the
// diatonic position, so e.g. lowering 1 chromatically never changes its octave.
export function numberedPitch(ks, value, spelling) {
  const degree = ((ks * 4) % 7 + 7) % 7;
  const natural = [0, 2, 4, 5, 7, 9, 11][spelling.degree];
  const octave = Math.round((value - spelling.accidentalOffset - natural - 60) / 12);
  const step = spelling.degree - degree;
  // GB/T 46845-2025 §6.2.7, pp. 23–24: B3 (also Bb3), C4 through A4.
  // Use the written letter even for Cb4 and C#4.
  const referenceOctave = degree === 6 ? -1 : 0;
  return { digit: String((step + 7) % 7 + 1), dots: octave + Math.floor(step / 7) - referenceOctave };
}
export function adaptNumbered(source) {
  // Only the staff-system layout sees the per-voice lines. Keep the original
  // track and beat IDs for playback, hit-testing and repeat visits.
  const layout = source.indexOf("createEmptyStaffSystem(index) {");
  const finish = source.indexOf("return system;", layout);
  if (layout < 0 || finish < 0) throw Error("Check alphaTab staff layout");
  const system = source.slice(layout, finish);
  if (!system.includes("track.staves[staffIndex]") || !source.includes("g.track.staves[s.modelStaff.index].bars"))
    throw Error("Check alphaTab staff lookup");
  source = (source.slice(0, layout) +
    system.replaceAll("track.staves", "(track.liveGPNumberedStaves ?? track.staves)") +
    source.slice(finish)).replaceAll("g.track.staves[s.modelStaff.index].bars", "s.modelStaff.bars");
  const begin = source.indexOf("var NumberedNoteHeadGlyph =");
  const end = source.indexOf("var NumberedBarRenderer =",begin);
  if(begin<0||end<0) throw Error("alphaTab numbered staff missing");
  const patch = (text,from,to) => {
    if(!text.includes(from)) throw Error("Check numbered staff: "+from);
    return text.replaceAll(from,to);
  };
  let section = source.slice(begin,end);
  // GB/T 46845-2025 §6.2.4.3: place low dots below all duration lines.
  // Move the dots during layout so their measured and painted bounds agree.
  section=patch(section,"this._octaveDotHeight = dotHeight;",
    `if (dotCount < 0 && !this._isGrace) this._octaveDotsY += this.renderer._calculateBarHeight(this._beat);
     this._octaveDotHeight = dotHeight;`);
  const factory=source.indexOf("var NumberedBarRendererFactory =",end);
  if(factory<0)throw Error("Check numbered renderer boundary");
  let renderer=patch(source.slice(end,factory),"const barStart = cy + this.y + this.calculateBeamY(h, beatLineX);",
    `const barStart = cy + this.y + this.getLineY(0) + this.resources.numberedNotationFont.size / 2 + this.beamSpacing;
     barSpacing = Math.abs(barSpacing);
     barSize = Math.abs(barSize);`);
  // The inherited staff calculation reserves downward stems and flags.
  // Numbered notation draws only duration lines below the digit.
  renderer=patch(renderer,"getFlagBottomY(beat, direction) {",`
    _computeBeamingBounds(h, out) {
      super._computeBeamingBounds(h, out);
      const base = this.getLineY(0) + this.resources.numberedNotationFont.size / 2;
      out.bottomY = base;
      for (const beat of h.beats) {
        const digit = this.voiceContainer.getBeatContainer(beat);
        out.bottomY = Math.max(out.bottomY, digit?.getBoundingBoxBottom() ?? base,
          base + (beat.graceType ? 0 : this._calculateBarHeight(beat)));
      }
    }
    emitHelperSkyline(h) {
      if (!h.beats.length) return;
      const bounds = this.scoreRenderer.layout.beamingBoundsScratch;
      this._computeBeamingBounds(h, bounds);
      const start = this.getBeatX(h.beats[0], 0);
      const end = this.getBeatX(h.beats[h.beats.length - 1], 4);
      if (bounds.topY < 0) this.insertSkylineTop(start, end, -bounds.topY);
      if (bounds.bottomY > this.height) this.insertSkylineBottom(start, end, bounds.bottomY - this.height);
    }
    getFlagBottomY(beat, direction) {`);
  section=patch(section,"this.container.beat.notes[0]","topNote(this.container.beat)");
  section=patch(section,"this._beat.notes[0]","topNote(this._beat)");
  section=patch(section,"createTies(n) {","createTies(n) { if(n !== topNote(n.beat)) return;");
  section=patch(section,"n.isTieOrigin && n.tieDestination.isVisible","n.isTieOrigin && n.tieDestination === topNote(n.tieDestination.beat) && n.tieDestination.isVisible");
  section=patch(section,"if (n.isTieDestination)","if (n.isTieDestination && n.tieOrigin && n.tieOrigin === topNote(n.tieOrigin.beat))");
  const a = section.indexOf("const kst = this.renderer.bar.keySignatureType;");
  const b = section.indexOf("octaveDots = Math.floor(noteValue / 12);",a);
  if(a<0||b<0) throw Error("Check numbered pitch");
  section=section.slice(0,a)+`
    const value = numberedValue(note);
    const spelling = numberedSpelling(note);
    const result = numberedPitch(ks, value, spelling);
    numberWithinOctave = result.digit;
    octaveDots = result.dots;`+section.slice(b+"octaveDots = Math.floor(noteValue / 12);".length);
  section=patch(section,"ModelUtils.resolveSpelling(this.renderer.bar.keySignature, note.displayValue, note.accidentalMode)","numberedSpelling(note)");
  const helpers = topNote.toString()+"\n"+numberedPitch.toString()+`
    function numberedValue(note) {
      return note.realValue + (note.beat.voice.bar.staff.liveGPShift || 0);
    }
    function numberedSpelling(note) {
      const bar = note.beat.voice.bar, ks = bar.keySignature, value = numberedValue(note);
      const chroma = ((value - 7 * ks) % 12 + 12) % 12;
      // Raised sixth and seventh of melodic/harmonic minor. Respect explicit GP spelling.
      if (bar.keySignatureType === 1 && note.accidentalMode === 0 && (chroma === 8 || chroma === 6)) {
        const degree = ((ks * 4 + (chroma === 8 ? 4 : 3)) % 7 + 7) % 7;
        return {degree, accidentalOffset: ModelUtils.getKeySignatureAccidentalOffset(ks, degree) + 1};
      }
      return ModelUtils.resolveSpelling(ks, value, note.accidentalMode);
    }
  `;
  return patch(source.slice(0,begin)+helpers+section+renderer+source.slice(factory),
    "new NumberedKeySignatureGlyph(0, 0, renderer.bar.keySignature, renderer.bar.keySignatureType)",
    "new NumberedKeySignatureGlyph(0, 0, renderer.bar.keySignature, 0)");
}


// Injected into the synthesizer worker. Retain at most one inactive bank.
// Count the original buffer and decoded PCM, including Vorbis output. A large
// bank can still play normally without keeping a second copy around.
export function keepPreviousBank(bank, budget) {
  if (!bank?.liveGPId || !budget) return;
  let size = bank.sampleData.buffer.byteLength;
  if (size > budget) return;
  for (const samples of bank._sampleCache.values()) {
    size += samples.buffer.byteLength;
    if (size > budget) return;
  }
  return bank;
}

export const soundFontPatches = [
  // A worker can already have a queued MIDI when "ready" arrives. Only a new
  // synth needs the score again. New scores still use loadMidiForScore normally.
  ['player.ready.on(() => {\n\t\t\t\tthis.loadMidiForScore();',
   'player.ready.on(() => { if (player.instance !== this.liveGPMidiPlayer) this.loadMidiForScore();'],
  ['player.loadMidiFile(midiFile);\n\t\t\tplayer.loadBackingTrack(score);',
   'player.loadMidiFile(midiFile); this.liveGPMidiPlayer = player.instance; player.loadBackingTrack(score);'],
  // LiveGP owns the mixer and already restores it on MIDI load. Do not reset
  // edited channel volumes to the authored values when a bank finishes loading.
  ['this._onPlayerReady();\n\t\t\t\tif (this.tracks)',
   'this._onPlayerReady(); if (!this.liveGPBegin && this.tracks)'],
  // Only transfer buffers explicitly surrendered by the app. Leave alphaTab's
  // normal API safe for callers retaining their input.
  ['cmd: "alphaSynth.loadSoundFontBytes",\n\t\t\t\tdata: Environment.prepareForPostMessage(data),\n\t\t\t\tappend\n\t\t\t});',
   'cmd: "alphaSynth.loadSoundFontBytes", data: Environment.prepareForPostMessage(data), append, liveGP: data.liveGP }, data.liveGP ? [data.buffer] : []);'],
  ['this._player.loadSoundFont(data.data, data.append);',
   'this._player.loadSoundFont(data.data, data.append, data.liveGP);'],
  ['loadSoundFont(data, append) {\n\t\t\tthis.pause();\n\t\t\tconst input = ByteBuffer.fromBuffer(data);',
   'loadSoundFont(data, append, liveGP) { this.pause(); const input = ByteBuffer.fromBuffer(data);'],
  ['const soundFont = new Hydra();\n\t\t\t\tsoundFont.load(input);\n\t\t\t\tif (!append) this.loadedSoundFonts = [];',
   `const previous = this.loadedSoundFonts[0];
    const cached = liveGP && liveGP.id === this.liveGPPrevious?.liveGPId && !data.length;
    const soundFont = cached ? this.liveGPPrevious : new Hydra();
    this.liveGPPrevious = undefined;
    if (!cached) soundFont.load(input);
    if (liveGP) {
      soundFont.liveGPId = liveGP.id;
      if (previous?.liveGPId !== liveGP.id)
        this.liveGPPrevious = (${keepPreviousBank.toString()})(previous, liveGP.budget);
    }
    if (!append) this.loadedSoundFonts = [];`],
  // SF3 decoding happens inside _checkReadyForPlayback, after the original
  // loaded event. A successful receipt must mean samples are actually usable.
  ['this.isSoundFontLoaded = true;\n\t\t\t\tthis.soundFontLoaded.trigger();',
   'this.isSoundFontLoaded = true; if (!liveGP) this.soundFontLoaded.trigger();'],
  ['this._checkReadyForPlayback();\n\t\t\t} catch (e) {\n\t\t\t\tLogger.error("AlphaSynth", `Could not load soundfont',
   'this._checkReadyForPlayback(); if (liveGP) this.soundFontLoaded.trigger(); } catch (e) { Logger.error("AlphaSynth", `Could not load soundfont'],
  ['this._main.postMessage({ cmd: "alphaSynth.soundFontLoaded" });',
   'this._main.postMessage({ cmd: "alphaSynth.soundFontLoaded", previous: this._player.liveGPPrevious?.liveGPId });'],
  ['case "alphaSynth.soundFontLoaded":',
   'case "alphaSynth.soundFontLoaded": this.liveGPPrevious = data.previous;'],
  // Hydra owns the transferred buffer, so it can reference the sample chunk.
  ['this.sampleData = new Uint8Array(chunk.size);\n\t\t\t\t\t\treadable.read(this.sampleData, 0, chunk.size);',
   `if (readable instanceof ByteBuffer && readable.position + chunk.size <= readable.length) {
      this.sampleData = readable.getBuffer().subarray(readable.position, readable.position + chunk.size);
      readable.position += chunk.size;
    } else {
      this.sampleData = new Uint8Array(chunk.size);
      readable.read(this.sampleData, 0, chunk.size);
    }`],
  ['const sampleBytes = this.sampleData.slice(startByte, endByte);',
   'const sampleBytes = this.sampleData.subarray(startByte, endByte);'],
];


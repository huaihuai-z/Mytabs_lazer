// LiveGP © 2026 bpbd — https://github.com/bpbdq/LiveGP — https://space.bilibili.com/5928152
// Adapted for Mytabs-lazer, see licenses/LiveGP.txt. Original code used with permission.
// Log intensity spectrogram, 256-sample Hann windows, mono display only.
// Playback uses the original file. Keep peak memory bounded on mobile.
export function analyzeAudio(channels: Float32Array[], duration: number) {
  const pcm = channels[0],
    length = pcm.length;
  const columns = Math.min(10000, Math.ceil(duration * 50)),
    peaks = new Float32Array(Math.min(180000, Math.ceil(duration * 300)));
  const pixels = new Uint8ClampedArray(columns * 128);
  const re = new Float32Array(256),
    im = new Float32Array(256);
  const window = Array.from(
    { length: 256 },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 255),
  );
  const rev = window.map((_, i) =>
    parseInt(i.toString(2).padStart(8, "0").split("").reverse().join(""), 2),
  );
  const cos = new Float64Array(128),
    sin = new Float64Array(128);
  for (let i = 0; i < 128; i++) {
    const angle = (-2 * Math.PI * i) / 256;
    cos[i] = Math.cos(angle);
    sin[i] = Math.sin(angle);
  }
  for (let ch = 0; ch < channels.length; ch++) {
    const data = channels[ch];
    for (let i = 0; i < length; i++) {
      const bin = Math.floor((i * peaks.length) / length);
      peaks[bin] = Math.max(peaks[bin], Math.abs(data[i]));
      if (ch > 0 && Math.abs(data[i]) > Math.abs(pcm[i])) pcm[i] = data[i];
    }
  }
  for (let x = 0; x < columns; x++) {
    const base = Math.floor(((x + 0.5) * length) / columns) - 128;
    for (let i = 0; i < 256; i++) {
      re[rev[i]] = (pcm[base + i] || 0) * window[i];
      im[i] = 0;
    }
    for (let size = 2; size <= 256; size *= 2) {
      for (let k = 0; k < size / 2; k++) {
        const index = k * (256 / size),
          c = cos[index],
          s = sin[index];
        for (let i = k; i < 256; i += size) {
          const j = i + size / 2,
            r = c * re[j] - s * im[j],
            q = c * im[j] + s * re[j];
          re[j] = re[i] - r;
          im[j] = im[i] - q;
          re[i] += r;
          im[i] += q;
        }
      }
    }
    for (let k = 0; k < 128; k++) {
      const a = Math.max(
        0,
        Math.min(1, (Math.log10(Math.hypot(re[k], im[k]) / 64 + 1e-5) + 4) / 4),
      );
      const i = (127 - k) * columns + x;
      // Store intensity as alpha so changing skins never reruns the FFT.
      pixels[i] = 255 * a;
    }
  }
  return { peaks, pixels, columns, duration };
}

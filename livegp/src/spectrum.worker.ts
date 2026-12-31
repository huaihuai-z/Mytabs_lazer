import { analyzeAudio } from "./spectrum";

self.onmessage = ({ data }) => {
  const result = analyzeAudio(data.channels, data.duration);
  self.postMessage(result, {
    transfer: [result.peaks.buffer, result.pixels.buffer],
  });
};


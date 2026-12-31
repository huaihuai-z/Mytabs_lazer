import * as A from "@coderline/alphatab";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Identical calibration pulses isolate routing from pitch changes.
export function fixture(dc = false) {
  const score = A.importer.ScoreLoader.loadAlphaTex(
    Array.from({length: 12}, (_, i) =>
      i === 5 ? "\\ts 3 4 :4 0.6 r r" :
      (i === 6 ? "\\ts 4 4 " : "") + ":4 0.6 r r r"
    ).join(" | ")
  );
  score.title = dc ? "跳转测试 · D.C. al Fine" : "跳转测试 · 反复与 D.S. al Coda";
  const bars = score.masterBars;
  const direction = (n, key) => bars[n-1].directions = new Set([A.model.Direction[key]]);
  if (dc) {
    direction(6, "TargetFine");
    direction(12, "JumpDaCapoAlFine");
  } else {
    bars[0].isRepeatStart = true;
    bars[2].alternateEndings = 1;
    bars[2].repeatCount = 2;
    bars[3].alternateEndings = 2;
    direction(5, "TargetSegno");
    direction(7, "JumpDaCoda");
    direction(10, "JumpDalSegnoAlCoda");
    direction(11, "TargetCoda");
  }
  return new A.exporter.Gp7Exporter().export(score);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const dc of [false,true])
    writeFileSync("用户资料/TestGP/LiveGP-"+(dc?"DC-Fine":"DS-Coda")+".gp",fixture(dc));


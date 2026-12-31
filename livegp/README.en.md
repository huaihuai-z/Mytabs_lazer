# LiveGP

[简体中文](README.md) · **English**

**Source version v1.1.0** · Try it online [Web app](https://livegp.new-corgi-1849.chatgpt.site/) / [Bilibili](https://www.bilibili.com/toy/livegp)

Read Guitar Pro scores in your browser and practice with a visual fretboard, drum kit, and timeline. Switch tracks, adjust playback speed, or loop a passage.

**LiveGP © 2026 bpbd** · [GitHub repository](https://github.com/bpbdq/LiveGP) · [Bilibili profile](https://space.bilibili.com/5928152)

## What's new in v1.1.0

- Standard notation respects manually set stem directions. Automatic stems adapt to pitch, beaming, and visible voices.
- Fixed overlapping rests, extra rests under repeat symbols, doubled lyrics at rendering boundaries, and stems crossing half-note fret numbers in TAB.
- Automatic 8va and 8vb lines can span short rests but stop at a full bar of silence. The score stays in place when chord labels appear or disappear.
- Faster startup and SoundFont switching. The web app reuses the cached built-in SoundFont across updates when its content is unchanged.

## Run locally

Use Node.js 22.12+ or 24. Run these commands from the project root.

```sh
npm ci
npm run dev
```

Open the local URL shown in the terminal. Import a GP file you have permission to use into the library, then import a SoundFont in Settings before playback. To build a local copy, run `npm run build`.

This repository excludes test scores, example scores, SoundFonts, platform SDK documentation, and prebuilt files. Some integration tests require the author's local scores and SoundFonts.

## License

The source is available for personal, noncommercial study, practice, and private modification. You may view and fork the repository under GitHub's Terms of Service. Keep the copyright notice, [full license](LICENSE.txt), author credit, and both links below. If your version has a user interface, display both links there as clickable links.

- GitHub repository <https://github.com/bpbdq/LiveGP>
- Bilibili profile <https://space.bilibili.com/5928152>

Contact bpbd on Bilibili for prior written permission before commercial use, redistribution, public deployment (including free mirrors and GitHub Pages), or offering a service based on LiveGP. Third-party code and assets retain their respective licenses, including alphaTab and its modifications covered by MPL 2.0.


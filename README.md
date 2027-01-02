# Mytabs Lazer

Read Guitar Pro tabs, write guitar parts and practise tricky passages on Windows x64. Your scores, drafts and practice settings stay on your computer.

[中文介绍](#中文介绍) · [Windows builds](https://github.com/huaihuai-z/Mytabs_lazer/actions/workflows/windows.yml) · [Releases](https://github.com/huaihuai-z/Mytabs_lazer/releases) · [What's new in 0.71.2](CHANGELOG.md)

## Follow the solo in the full score

![Soothsayer in full score view](docs/media/fast.webp)

<sub>Soothsayer · Follow the playhead through the sextuplets in bar 160. Use Ctrl + mouse wheel to zoom.<br>《Soothsayer》第 160 小节的六连音速弹。按住 Ctrl 滚动鼠标滚轮，放大查看指针落点。</sub>

## Practise the intro in LiveGP

![Soothsayer opening arpeggios in horizontal view](docs/media/intro.webp)

<sub>Soothsayer · Watch the opening arpeggios on the fretboard and preview the next chord on the right.<br>《Soothsayer》前奏分解和弦。横向跟谱时，指板实时显示落指位置，右下角预告下一和弦。</sub>

Switch between the full score and LiveGP scrolling view without losing your place. Ukulele GP scores preserve the four-string tuning in playback, the fretboard and chord preview. Create a blank ukulele score from the composition workspace. Open the [section navigator](docs/media/sections.webp) to jump to a passage, loop it or add a marker. Slow down playback, align local audio or select a drum part to see individual hits light up.

## From chords to a playable draft

[![Editing and playing a guitar part](docs/media/studio.webp)](docs/media/studio.webp)

<sub>Start with four chords, add a picking pattern and write a hammer-on, pull-off and slide. Listen before saving.<br>从四个和弦开始，加入分解伴奏、击弦、勾弦和滑音，保存前就能试听。</sub>

Select a note on the full score to edit its bar. Each grid cell spans half a beat. Press **Space** to play or pause, or **Delete** to clear a cell. The draft and saved score use the same synthesizer. Editing during playback briefly reloads the score.

## Tune your instrument

![Built-in tuner set to DADGAD](docs/media/tuner.png)

<sub>Choose a tuning, set each string's target pitch and see deviations in cents.<br>选择调弦方案，逐弦设定目标音高，实时查看音分偏差。</sub>

Open the tuner from the top bar or score view. It supports:

- 4-string ukuleles, 4–5 string basses and 6–8 string guitars. Ukulele presets include high G, low G, high/low A and baritone DGBE.
- Standard, Drop, Open and DADGAD tunings, as available for each instrument. Create and save custom tunings or load the current score's tuning.
- Built-in microphone or USB audio interface inputs, with input channel selection when available.
- Automatic string detection, manual string lock, reference tones and adjustable A4 calibration (420–460 Hz).

Pitch detection runs locally. Microphone audio is neither recorded nor uploaded.

## Organise your library

| [![Browsing tabs](docs/media/browse.webp)](docs/media/collection.png) | [![Adjusting difficulty](docs/media/rating.webp)](docs/media/import.png) |
| --- | --- |
| <sub>Browse by artist and difficulty.<br>按艺人和难度浏览曲库。</sub> | <sub>Compare reference songs and adjust the rating by 0.25★.<br>对照参考曲目，以 0.25★ 为单位微调难度。</sub> |

<sub>Playback demos · Buckethead’s <em>Soothsayer</em>, tab credited to BEADHANGERONE. Editor demo · <em>Violet Study</em>.<br>播放演示选自 Buckethead《Soothsayer》，原谱署名 BEADHANGERONE。创作演示使用《Violet Study》。</sub>

Import ordinary ZIP archives on the desktop by dropping or selecting a ZIP in the import page. Mytabs finds supported scores in nested folders, imports them individually, skips byte-identical duplicates and reports failed files without stopping the batch. Each ZIP can contain up to 1,000 scores (500 MB archive, 128 MB per expanded score).

## Install or build

- **Installer** · Open **Mytabs Lazer.exe**, choose the folder and tick the desktop shortcut if you want one. The local demo edition includes Buckethead’s *Soothsayer* on first launch. Existing libraries are left intact.
- **Upgrade & repair** · Install over your existing installer-managed directory, or check for official releases in Settings → Maintenance → Software update. The installer validates the download, retains a rollback copy of the old program and leaves the user profile intact. Run the library compatibility check to re-analyze selected older scores in place or recover missing sources.
- **Themes** · Choose Light (white/violet) or Dark (black/violet, default) in Settings → Skins. Both browse and score views follow the paired theme; import custom skins independently.
- **Portable build** · Download the Windows x64 ZIP from [Releases](https://github.com/huaihuai-z/Mytabs_lazer/releases/latest), extract it and start **Mytabs-lazer.exe**. Keep the resources and DLLs together. Public builds contain no personal scores. GitHub’s source ZIP requires a build.
- **From source** · On Windows x64 with PowerShell, Node.js 24.19.0 and Deno 2.9.7, run `./scripts/build.ps1`. See [installer packaging](installer/README.md). The app UI is primarily Simplified Chinese.

Close the app before backing up `%APPDATA%\Mytabs-lazer\data`. Older MyTabs libraries can be copied during first launch. Imported settings and audio alignment may need to be set again.

## 中文介绍

Mytabs Lazer 是 Windows x64 桌面吉他谱工具。可以在整张谱上写弹唱伴奏，跟随指板练习，或将本地音频与谱面同步。界面以简体中文为主，谱面和草稿保存在本机。

### 写谱与练习

- **弹唱工作台** · 点击六线谱上的音符定位小节，选择分解或扫弦伴奏，再逐格加入击弦、勾弦和滑音。每格半拍，空格播放或暂停，Delete 清空选中格。草稿与正式播放使用同一合成器，编辑后会短暂重新制谱。
- **滚动练习** · 全览下按住 Ctrl 滚动滚轮缩放。切换至 LiveGP 时保留位置。点击「章节」跳转或循环段落。原谱没有标记时，可输入起始小节手动添加。指板右侧预告下一和弦，切到鼓轨可查看击打高亮。
- **调音器** · 在顶栏或谱面内打开，支持 4 弦尤克里里、4、5 弦贝斯和 6、7、8 弦吉他（尤克里里含 High G、Low G、High/Low A、Baritone DGBE），提供标准、Drop、开放式及 DADGAD 等调弦预设（随乐器类型而异），可保存自定义方案或载入当前分谱的调弦。通过电脑内置麦克风或 USB 声卡收音，支持声道选择、自动识弦、手动锁弦、音分显示、参考音与 A4 基准音调整（420–460 Hz）。音高分析在本机完成，不录制、不上传。
- **尤克里里谱** · 导入四弦 GP 谱时保留原调弦，全览和 LiveGP 支持播放与和弦预告。创作工作台可新建空白尤克里里谱。尤克里里暂用通用难度估分，不套用吉他基准。
- **曲库** · 导入时参考同档曲目微调难度，或恢复自动评分。桌面导入页支持普通 ZIP 批量导入，递归识别 GP 等支持的谱面格式，跳过内容完全相同的谱面，单份失败不影响其他谱面。每包最多 1000 份、500 MB，单份展开后不超过 128 MB。

### 安装与数据

- **安装包** · 打开 **Mytabs Lazer.exe**，选择位置并按需勾选桌面快捷方式。本地演示版首次建库时带有 Buckethead 的《Soothsayer》，不会覆盖现有曲库。
- **升级与修复** · 支持在旧版安装目录覆盖升级；也可进入「设置 → 维护 → 软件更新」联网检查正式版本。下载校验后启动安装向导，保留旧程序备份和独立曲库。通过「曲库兼容性检查」筛选问题谱面，直接原位重新解析或选择原谱恢复。
- **主题** · 在「设置 → 皮肤」选择白紫色「亮」或默认黑紫色「暗」，同步浏览与谱面界面，并可独立导入自定义皮肤。
- **便携版** · 从 [Releases](https://github.com/huaihuai-z/Mytabs_lazer/releases/latest) 下载 Windows x64 ZIP，解压后双击 **Mytabs-lazer.exe**。请保留资源目录及 DLL。公开构建不含个人谱面。
- **源码构建** · 在 Windows x64 上安装 Node.js 24.19.0 和 Deno 2.9.7 后，用 PowerShell 执行 `./scripts/build.ps1`。详见[安装包说明](installer/README.md)。

退出软件后备份 `%APPDATA%\Mytabs-lazer\data`。首次启动时可复制旧版曲库，原目录保留。部分设置与音频对齐可能需要重新配置。

## Credits · 致谢

Based on [It's MyTabs](https://github.com/louislam/its-mytabs) by Louis Lam. Scrolling view uses [LiveGP](https://github.com/bpbdq/LiveGP) © 2026 bpbd ([author / 作者](https://space.bilibili.com/5928152)). Score rendering and synthesis use [alphaTab](https://github.com/CoderLine/alphaTab). See the separate [LiveGP terms](licenses/LiveGP.txt) and [third-party notices](THIRD_PARTY_NOTICES.md).

[License · 许可](LICENSE) · [Privacy · 隐私](docs/PRIVACY.md) · [Contributing · 贡献](CONTRIBUTING.md) · [Security · 安全](SECURITY.md) · [Changelog · 更新日志](CHANGELOG.md)

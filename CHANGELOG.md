# Changelog · 更新日志

## 0.71.1 — 2027-01-02

- Add ukulele tuning (high/low G, high/low A and baritone DGBE), automatic string identification and custom presets.
- Import, play and create four-string ukulele GP scores; use the correct tuning for the fretboard and upcoming chord diagrams. Ukulele scores use general difficulty estimates rather than the guitar benchmark.
- Improve desktop library caching and recoverability; add the recycle bin, editor undo/redo and data-directory access. Harden audio ranges, download integrity and player lifecycle.

### 中文

- 增加尤克里里调音：High G、Low G、High A、Low A、Baritone DGBE、自定义预设和自动识弦。
- 支持四弦尤克里里 GP 谱导入、播放和空白谱创作，保持原调弦与指板和弦图；不套用吉他难度基准。
- 优化曲库缓存、回收站、编辑器撤销重做和数据目录入口；修复音频 Range、下载校验及播放器生命周期问题。

## 0.71.0

- Write and audition guitar parts on the full score. Jump to a section or loop it in scrolling view.
- Simplify Windows setup and unify the app icon and navigation.
- Fix overlapping TAB rests, missing drum highlights and duplicate hits on tied notes.

### 中文

- 整谱编辑支持试听、分解和弦和击勾滑弦。滚动视图支持章节跳转和循环。
- 精简安装向导，统一图标和顶栏。
- 修复休止符遮挡品号、鼓组漏亮和延音重复触发。

## 0.70.0 — 2027-01-01

- Add LiveGP scrolling practice, upcoming chord diagrams and a guitar accompaniment editor.

### 中文

- 在谱面页点击「滚动浏览」进入 LiveGP。可切换声部、查看实时指板、设置 A–B 循环、调整速度或对齐本地音频。点「全览」保留位置，返回曲库时定位到刚才的谱面。
- 吉他与贝斯指板右侧预告下一个不同的和弦。图中从左到右为低音弦到高音弦，○ 表示空弦，× 表示不弹，左侧数字是起始品。到最后一个和弦时保留当前图。
- 优先采用原谱标记和指法。没有标记时尝试识别同时发声的音，单旋律无法可靠推断完整和声。借用其他声部的和声时，按当前调弦重新找指法，标为「参考」。
- 调音器支持 4、5 弦贝斯与 6、7、8 弦吉他，可选麦克风、声卡输入和自定义调弦。创作入口提供弹唱谱草稿、和弦选择和 GP 导出。
- 导入页提供难度基准说明、同档参考和手动调整。修复鼓组在仅 TAB 偏好下卡在「绘制乐谱」的问题，改进 UTF-8 编码的 GP3–5 中文标题及声部名称。

[完整更新说明](docs/RELEASE-v0.70.0.md)

## 0.68.1 — 2026-12-30

- Use the MyTabs icon palette for navigation, library actions, import and settings. Keep difficulty and notation colors independent.
- Use a single Pulse Violet theme for library and score, with local JSON skin import and export.
- Verify the Electron runtime, packaged app, extracted app and archive checksum before release.

## 0.68.0 — Unreleased

- Windows desktop score browser, local imports, single-part notation, mixed playback and preset vector zoom.
- Guitar benchmark calibration, reference tracks, manual adjustments and restore-to-auto controls.
- Natural playback with connected slides, hammer-ons, pull-offs and per-voice attenuation.
- Public build starts with an empty library and uses generated UI feedback. Removed machine-specific resources and URL import bridge.
- Added session-bound loopback access, isolated smoke tests and a Windows packaging workflow.

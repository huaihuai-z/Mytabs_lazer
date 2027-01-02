# Changelog · 更新日志

## 0.71.2 — 2027-01-02

- Upgrade an existing installer-managed Windows installation without replacing the user profile or library; validate the new package first and retain the previous program directory for rollback.
- Add a library compatibility scan and selected in-place reimport, preserving source files, favorites, manual ratings and attached audio; recover damaged or missing sources by selecting the original score.
- Check stable GitHub releases from Settings → Maintenance, download the installer and verify SHA-256 before launching the upgrade wizard.
- Add paired Light (white/violet) and Dark (black/violet, default) themes for library, score and rolling practice, with persistent selection and independent custom skins.

- Import ordinary ZIP archives containing nested Guitar Pro and other supported scores, with content deduplication, bounded extraction, per-score progress and partial-failure handling.
- Improve Guitar Pro 8 import: preserve Unicode metadata, recognize composer credits when Artist is absent, support nonstandard GPIF encodings and keep original downloads unchanged.
- Recover existing metadata individually or in bulk; use a backend compatibility model if LiveGP cannot decode the original score. Validate the bundled rolling player's soundfont on Windows builds.
- Fix GP5 empty voices with beat annotations and optional beam flags in LiveGP; recover reversible UTF-8 mojibake without replacing manually entered artist information.

### 中文

- Windows 安装向导支持覆盖升级，先校验新版再替换程序，保留曲库和个人设置，并留存旧程序目录供回退。
- 新增曲库兼容性检查、筛选和原位批量重新解析；保留原谱、收藏、手动难度及音频，损坏或缺失文件可重新选择原谱。
- 设置 → 维护中支持联网检查 GitHub 正式版，下载并校验 SHA-256 后启动安装向导。
- 增加「亮」白紫色和「暗」黑紫色（默认）配对主题，覆盖选谱、全览和滚动演奏，保留自定义皮肤导入。
- 桌面导入页支持普通 ZIP 批量导入，自动查找子文件夹中的谱面、内容去重、进度统计及错误隔离。
- 修复 GP8 导入的 Unicode 信息、作曲者识别和非标准 GPIF 编码，保留原始谱面。
- 支持单首和批量恢复谱面信息，为滚动演奏增加兼容解码回退，修复 Windows 构建音色库路径。
- 修复 GP5 含注释空声部的滚动读取错位，支持可逆 UTF-8 乱码恢复，不覆盖手动填写的作者。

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

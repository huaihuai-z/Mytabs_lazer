## MyTabs Pulse · Windows x64

把 Guitar Pro 谱面拖入本地曲库，按难度筛选，再选一个声部开始练习。

![六线谱播放与指针](https://raw.githubusercontent.com/huaihuai-z/Mytabs_lazer/v0.68.1/docs/media/play.webp)

| 选曲 | 微调难度 |
| --- | --- |
| ![曲库](https://raw.githubusercontent.com/huaihuai-z/Mytabs_lazer/v0.68.1/docs/media/browse.webp) | ![评级](https://raw.githubusercontent.com/huaihuai-z/Mytabs_lazer/v0.68.1/docs/media/rating.webp) |

[查看完整谱面截图](https://github.com/huaihuai-z/Mytabs_lazer/blob/v0.68.1/docs/media/score.png)

### 这一版可以体验什么

- 曲库和谱面统一使用「紫韵 · Pulse」，支持导出模板和导入自制皮肤。
- 按技法和难度找谱。对照同档参考曲，以 0.25★ 为单位调整评级，随时恢复自动值。
- 只看当前分谱，同时保留其他声部伴奏。按住 Ctrl 滚动鼠标，切换清晰的预设缩放比例。
- 在合成器中选择「自然」模式，体验滑音和连音的衔接，也可以切回原谱表现。

### 下载与启动

1. 下载 **MyTabs-Pulse-0.68.1-win-x64.zip**。如需校验，将 PowerShell 的 `Get-FileHash .\MyTabs-Pulse-0.68.1-win-x64.zip` 输出与同名 .sha256 文件比对。
2. 完整解压到可写目录，双击 **MyTabs-Pulse.exe**。无需安装 Node.js 或 Deno。
3. 首次打开曲库为空。演示使用指法练习和示例数据。推荐自行导入有权使用的 Buckethead《Soothsayer》谱面，试听长推弦与连奏，基准难度为 4.25★。

此便携包未签名。升级前请备份 `%APPDATA%\MyTabs Pulse\data`。部分旧 GP3 文件可能无法解析，自动难度仅供练习参考。

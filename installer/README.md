# Windows installer

Build the portable app with `./scripts/build.ps1` first. The public installer may start with an empty library. Use a fresh copy of the resulting directory. To build a one-score installer, supply your own local GP5 copy of *Soothsayer*. The seed command checks the title or adjacent Mytabs entry and writes a new library with one score. No recordings or user history are copied.

```powershell
$app = "out/Mytabs-lazer-0.71.2-win-x64"
node installer/seed.mjs $app "C:\Scores\Soothsayer.gp5"
./installer/build.ps1 -AppDirectory $app -OutputDirectory out/setup
```

Open **Mytabs Lazer.exe** to select a folder and toggle the desktop shortcut. A new profile copies the bundled collection. Existing profiles keep their own library. To test extraction without installing shortcuts, run the installer with `--verify` followed by a new directory.

To upgrade, close the running app and select the existing installer-managed folder. The installer first validates and stages the new version, then moves the old program to a sibling `.previous-…` folder. User data is not moved. Keep the previous folder until the new version is working; an unrelated nonempty folder is never overwritten. The desktop updater can preselect the existing installation via `--upgrade`.

## 中文说明

先执行 `./scripts/build.ps1`，用新生成的便携目录打包。公开安装包可使用空曲库。上面的示例需要你提供本地《Soothsayer》GP5 文件。脚本核对曲名或同目录的 Mytabs 条目，只写入一份谱面，不带录音或历史记录。

打开 **Mytabs Lazer.exe** 选择位置，按需勾选桌面快捷方式。首次建库时复制内置曲库，已有曲库保持不变。使用 `--verify` 加新目录可检查解压结果，不创建快捷方式。请仅分发有权分享的内容。

覆盖升级前请关闭旧版，选择原安装目录。新版解包校验后将旧程序移到同级 `.previous-…` 备份目录，用户数据目录不会迁移或清理。确认新版正常后再处理旧备份；非空且不是本安装向导管理的目录不会被覆盖。桌面联网更新会定位现有安装目录。

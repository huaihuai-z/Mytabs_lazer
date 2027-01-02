# Windows installer

Build the portable app with `./scripts/build.ps1` first. The public installer may start with an empty library. Use a fresh copy of the resulting directory. To build a one-score installer, supply your own local GP5 copy of *Soothsayer*. The seed command checks the title or adjacent Mytabs entry and writes a new library with one score. No recordings or user history are copied.

```powershell
$app = "out/Mytabs-lazer-0.71.1-win-x64"
node installer/seed.mjs $app "C:\Scores\Soothsayer.gp5"
./installer/build.ps1 -AppDirectory $app -OutputDirectory out/setup
```

Open **Mytabs Lazer.exe** to select a folder and toggle the desktop shortcut. A new profile copies the bundled collection. Existing profiles keep their own library. To test extraction without installing shortcuts, run the installer with `--verify` followed by a new directory.

## 中文说明

先执行 `./scripts/build.ps1`，用新生成的便携目录打包。公开安装包可使用空曲库。上面的示例需要你提供本地《Soothsayer》GP5 文件。脚本核对曲名或同目录的 Mytabs 条目，只写入一份谱面，不带录音或历史记录。

打开 **Mytabs Lazer.exe** 选择位置，按需勾选桌面快捷方式。首次建库时复制内置曲库，已有曲库保持不变。使用 `--verify` 加新目录可检查解压结果，不创建快捷方式。请仅分发有权分享的内容。

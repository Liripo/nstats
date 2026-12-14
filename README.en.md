# NStats

[简体中文](README.md) · **English**

NStats is a system monitor for the Windows taskbar and macOS menu bar. Open the overview to track CPU, memory, GPU, network traffic, and disk activity, and see which processes use the most CPU or memory.

[Download NStats](https://github.com/Liripo/nstats/releases) · [Build from source](#development)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/overview-dark-en.png">
  <img src="docs/overview-light-en.png" alt="NStats overview with sample CPU, memory, GPU, network, disk, and process data">
</picture>

## Installation

Download the installer from [GitHub Releases](https://github.com/Liripo/nstats/releases). Choose `-setup.exe` for Windows x64, `-arm64.dmg` for Apple silicon, or `-x64.dmg` for Intel Macs.

NStats follows your system language by default. Open [Settings → Language](docs/settings-en.png) to switch between English and Simplified Chinese. The change takes effect immediately.

## Taskbar and menu bar

![Windows taskbar showing upload and download speeds, CPU usage, and memory usage](docs/windows-taskbar-en.png)

Click the taskbar readings on Windows or the menu bar icon on macOS to open Quick View. Select a metric and click **Open NStats** to see its full history.

By default, NStats starts in the taskbar or menu bar when you sign in. To see the dashboard too, turn on **Open main window at login** in **Settings**. Opening NStats manually always shows the dashboard.

You can turn off **Launch at login** in **Settings**. If you disable NStats in your system settings, it stays off.

## Development

Install NSH 0.9.0 and stable Rust. On Windows, install MSVC and the Windows SDK. On macOS, install the Xcode Command Line Tools. Run `nsh run` from the project root.

Run `nsh check` to check types and `nsh test` to run the test suite. The [development guide](DEVELOPMENT.md) covers packaging and releases in Chinese.

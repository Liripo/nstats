# NStats

**简体中文** · [English](README.en.md)

NStats 是一款常驻 Windows 任务栏或 macOS 菜单栏的系统监视器。打开系统概览，就能查看 CPU、内存、GPU、网速和磁盘读写的变化，找出占用最高的进程。

[下载 NStats](https://github.com/Liripo/nstats/releases) · [观看 10 秒介绍（MP4）](docs/nstats-intro.mp4) · [从源码运行](DEVELOPMENT.md)

<a href="docs/nstats-intro.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/overview-dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/overview-light.png">
    <img src="docs/nstats-intro.webp" alt="NStats 3D 软件介绍，用示例数据演示任务栏速览、系统概览和按 CPU 或内存占用排序的进程列表">
  </picture>
</a>


## 任务栏与菜单栏

![Windows 任务栏上的上传速度、下载速度、CPU 和内存使用率](docs/windows-taskbar.png)

正式版默认在你登录系统时启动，只显示任务栏或菜单栏读数。要同时打开主界面，请在**设置**中开启**自启时打开主界面**。手动打开 NStats 时始终显示主界面。

你可以关闭**开机自启**。如果你在系统设置中禁用了启动项，NStats 也会保留这个选择。

## 开发

项目使用 NSH 和 Rust。配置好工具链后，在项目根目录运行 `nsh run`。环境准备、测试和打包步骤见[开发指南](DEVELOPMENT.md)。

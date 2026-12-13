# 开发 NStats

## 用 nsh run 启动 NStats

1. 安装 [NSH 0.9.0](https://github.com/longbridge/nsh/releases/tag/v0.9.0)。如果使用 mise 管理工具链，项目的 [.mise.toml](.mise.toml) 已固定版本。
2. 安装 [Rust 稳定版](https://rustup.rs/)。Windows 需要 MSVC 和 Windows SDK，macOS 需要 Xcode 命令行工具。在包含 [nsh.json](nsh.json) 的项目根目录打开终端。
3. 运行 `nsh --version`。确认输出以 `nsh 0.9.0` 开头。
4. 启动开发窗口。

   ```sh
   nsh run
   ```

首次运行时，NSH 会下载依赖并编译 [Rust 扩展](ext/nstats-native) 和桌面宿主，后续运行可复用编译缓存。在项目根目录执行下列命令。[Cargo 配置](.cargo/config.toml) 将 Rust 构建产物放在当前项目的 `target/`，NSH 输出位于 `.nsh/`，发行包位于 `dist/`。

应用从 [App.tsx](App.tsx) 启动，打开**系统概览**。点击 Windows 任务栏读数或 macOS 菜单栏图标可打开**速览**。

在进程页悬停时，Windows 通过 Rust 后台任务查询这一个进程的启动命令，macOS 使用系统的 `/bin/ps`。启动命令不写入历史记录。

保持终端运行。修改 [src/Dashboard.tsx](src/Dashboard.tsx) 并保存，NSH 会重新加载界面。要结束 `nsh run` 开发会话，在原终端按 `Ctrl+C`。

开发版和发布版关闭主窗口后都会继续在后台运行。在 Windows 上，任务栏读数可用时会隐藏独立的托盘图标，暂停采样或读数不可用时会恢复该图标。macOS 会保留菜单栏图标。右键点击读数或图标，可重新打开主界面、进入设置或退出 NStats。

如果终端位于项目的上一级目录，可以把项目目录传给 `nsh run`。例如，项目文件夹名为 `nstats` 时，运行 `nsh run ./nstats`。

### 调试开发窗口

在项目根目录按需选择命令。

| 目的 | 命令 |
| --- | --- |
| 在 Windows 上指定原生窗口 | `nsh run --target windows` |
| 在 macOS 上指定原生窗口 | `nsh run --target macos` |
| 启动窗口并保留当前应用的焦点 | `nsh run --background` |
| 检查窄窗口布局 | `nsh run --window-size 540x748` |
| 查看详细启动日志 | `nsh run --verbose` |
| 查看当前版本的全部参数 | `nsh run --help` |

## 检查并构建

在项目根目录执行以下命令。发布脚本测试使用 Node.js 24。

```sh
nsh check
nsh test
node --test tests/release.test.mjs
nsh build --release
```

`nsh check` 首次运行时会下载 TypeScript 编译器。`nsh test` 在无界面环境中测试采样调度、模块切换、任务栏设置和速览。`nsh build --release` 将应用资源写入 `.nsh/out/`。要生成可分发的安装包，请继续执行对应系统的打包步骤。

在 Windows 上保持任务栏可见，运行 `./tests/windows.ps1`，验证发布模式下点击任务栏读数、打开速览，以及关闭主窗口后从速览重新打开主界面。

## 生成安装包

### Windows x64

安装 Inno Setup 6。在 PowerShell 中运行 [Windows 打包脚本](release/windows.ps1)。

```powershell
./release/windows.ps1
```

Windows 用户通过 `dist/*-windows-x64-setup.exe` 安装。打包脚本还会生成供 NSH 更新器使用的 `*-windows-x64-update.zip`，归档根目录为 `NStats/`。

### macOS

在 Mac 上运行 [macOS 打包脚本](release/macos.sh)。默认按本机架构打包。

```sh
sh release/macos.sh
```

GitHub Actions 在 Apple 芯片上构建两个 macOS 版本。要在 Apple 芯片上打包 Intel 版，请安装对应的 Rust 目标并指定架构。

```sh
rustup target add x86_64-apple-darwin
sh release/macos.sh x86_64
```

脚本用 `lipo` 核对可执行文件架构，使用临时签名并验证磁盘映像。Apple 芯片版输出 `dist/*-macos-arm64.dmg`，Intel 版输出 `dist/*-macos-x64.dmg`。每个架构还会生成一个同名前缀的 `.tar.gz` 更新包，归档根目录为签名后的 `NStats.app/`。

## 推送版本标签并发布

推送版本标签会触发 [GitHub Actions 发布工作流](.github/workflows/release.yml)。版本校验通过后，Windows 和 macOS 各运行一次检查和测试，同时分别打包 Windows x64、macOS ARM64 和 macOS Intel 版。五项任务全部成功后，工作流才会发布。

1. 将 `nsh.json` 的 `version` 改为目标版本，例如 `0.2.0`。版本号不带 `v`。
2. 提交待发布的代码和版本变更。确认该提交包含发布工作流。
3. 运行 `git remote -v`，确认 `origin` 指向目标 GitHub 仓库。
4. 为该提交创建标签，再推送标签。以下命令发布 `0.2.0`。

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

5. 在 GitHub 的 **Actions** 页面查看 **Desktop release**。工作流通过 [native-shell/setup-nsh](https://github.com/native-shell/setup-nsh) 安装 NSH 0.9.0。
6. 在 **Releases** 页面核对 Windows 安装程序、两个 macOS 磁盘映像、三个平台更新包、`latest.json` 和 `SHA256SUMS.txt`。启用清单签名后还应有 `latest.json.sig`。

发布预发行版时，将 `version` 设为形如 `0.3.0-rc.1` 的版本号，推送对应的 `v0.3.0-rc.1` 标签。[版本检查脚本](release/version.mjs) 会拒绝与应用版本不符的标签。

如果上传失败，检查发布草稿并重跑工作流。要更新已公开的版本，请使用新的版本号和标签。

### 预热编译缓存

根据 [GitHub Actions 的缓存访问规则](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#restrictions-for-accessing-a-cache)，版本标签可以读取默认分支的缓存，无法读取其他标签的缓存。工作流按任务、平台和架构分开缓存 Rust 依赖及编译产物。

当 `main` 上的发布工作流、Cargo 配置、原生扩展依赖清单或锁文件变更时，GitHub 会自动运行测试和打包来预热缓存。也可以在 **Actions → Desktop release → Run workflow** 中选择 `main` 手动预热。预热不会上传安装包或创建 Release。缓存未命中时，推送标签仍可从头构建并发布。

## 验证应用内更新

发行版使用 [nsh.json](nsh.json) 的 `updater.github` 获取最新正式版的 `latest.json`。[发布脚本](release/assets.mjs) 和[客户端](src/updates.ts) 共用[各平台的安装包和更新包文件名](src/release-packages.ts)。发布脚本为每个平台写入固定到版本标签的下载地址、字节数和 SHA-256。更新器只会直接安装与本机架构和预期仓库地址匹配的更新包。Windows 还会[检查应用目录](ext/nstats-native/src/update_safety.rs)，新增打包文件时请同步检查允许列表。

默认配置依赖 GitHub 的发布权限和 HTTPS，不要求独立的清单签名。若要启用 Ed25519 签名，请在首次分发前完成以下配置。

1. 在仓库外的安全目录运行 `nsh keygen nstats`，保管好生成的密钥。
2. 将 `nstats.pub` 的 Base64 文本填入 `nsh.json` 的 `updater.publicKey`。将 `nstats.secret` 的内容保存为 GitHub Actions 密钥 `NSTATS_UPDATE_PRIVATE_KEY`，请勿提交私钥。
3. 先运行 `node --test tests/release.test.mjs`。工作流会检查密钥是否匹配，配置了公钥的客户端只接受该密钥签名的清单。

发行版默认在启动约 10 秒后检查更新，距上次检查不足一天时会等到满一天。只有 NSH 原生更新器可以自动下载安装。应用无写入权限或安装目录混有其他文件时，NStats 只提供浏览器下载。

`nsh run` 仅支持手动检查和浏览器下载。检查时先读取 [更新清单](https://github.com/Liripo/nstats/releases/latest/download/latest.json)。如果终端代理连接失败，Windows 会用系统网络设置重试。清单不可用时，NStats 再查询 GitHub Releases API。更换仓库时，请同步更新 `nsh.json` 中的下载路径和资源域名下的仓库 ID，以及 [Windows 备用清单地址](ext/nstats-native/src/update_safety.rs)。

运行 `nsh test tests/updates.test.ts` 可以在模拟环境中验证更新流程。端到端验证需要两次正式发布，先安装已包含更新器的旧版，再用新版测试立即重启和完全退出两条路径。

## 维护中英文界面

界面使用 NSH 的 `nsh/i18n`。新增文案时，在[简体中文](locales/zh.json)和[英文](locales/en.json)中添加相同的键，保留对应的 `%{name}` 参数。在组件渲染时调用 `t()`，让已打开的窗口能响应语言切换。菜单、按钮和辅助功能标签也使用同一套翻译。

运行 `nsh check` 检查翻译键和参数，运行 `nsh test tests/i18n.test.ts` 验证切换和设置恢复。运行 `node --test tests/release.test.mjs` 可检查两个语言包的键和占位符是否一致。

## 修改平台采样和界面

- [App.tsx](App.tsx) 管理窗口和托盘。[src/settings.ts](src/settings.ts) 负责设置的默认值、读写和旧版兼容。[src/monitor.ts](src/monitor.ts) 在设置加载后启动采样，处理暂停、恢复和窗口可见性变化。
- [src/sampling.ts](src/sampling.ts) 管理采样间隔和最近 5 分钟的历史数据。任务栏和主窗口共用 CPU、内存、网络和 GPU 读数，默认每秒更新。Windows 任务栏的 GPU 使用率默认隐藏，可在设置中打开。进程排行只在概览、进程、CPU 或内存页面可见时采集，包含 CPU 和内存速览。
- [src/readings.ts](src/readings.ts) 统一计算占用率、可用空间、历史均值和峰值。进程页会把缺少排序指标的进程放在末尾，概览和速览的排行会跳过这些进程。
- [src/windows.ts](src/windows.ts) 将到期的采样项交给 [Windows 采样线程](ext/nstats-native/src/metrics)。它直接调用 Win32 和系统性能计数器。首次启用时，速率类指标会在约 400 毫秒后补采一次，随后按配置的间隔采集。系统报告两种核心性能等级时，界面按等级分色。
- 在 Windows 项目根目录运行 `cargo test --release --manifest-path ext/nstats-native/Cargo.toml sampling_latency -- --ignored --nocapture`，可测量首轮采样和后续 25 轮采样的中位数与第 95 百分位耗时。计时包含原生线程通信和 JSON 编解码，不含界面绘制。
- 调整 macOS 采样时，查看 [src/macos.ts](src/macos.ts)。GPU 采样参考了 [sysmon](https://github.com/huacnlee/sysmon)。
- [src/Dashboard.tsx](src/Dashboard.tsx) 管理桌面导航，[src/Insights.tsx](src/Insights.tsx) 绘制概览和硬件详情。[src/Processes.tsx](src/Processes.tsx) 负责进程列表、暂停刷新和悬浮详情。[src/Glyph.tsx](src/Glyph.tsx) 绘制导航和按钮图标。
- [速览](src/Modules.tsx)和[图表](src/Charts.tsx)参考 [Stats](https://mac-stats.com/)，任务栏配色参考 [TrafficMonitor](https://github.com/zhongyang219/TrafficMonitor)。
- 更新 [shadcn-nsh](https://github.com/aningdev/shadcn-nsh) 组件时，核对 [nsh-ui.json](nsh-ui.json) 和[第三方许可](licenses/shadcn-nsh/)。打包脚本会将许可文件随应用分发。

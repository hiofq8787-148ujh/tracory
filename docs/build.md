# 构建与复核

源码包包含 Tauri 2 桌面应用、离线前端、图标、读写边界测试、构建与复核脚本。本版使用 Rust 1.101。打包脚本需要 Python 3.9 或更新，JSON Schema 测试使用 Python 3.12。前端使用本地静态文件，不需要启动开发服务器。默认 `publish = false`，没有远程发布步骤。构建产物应输出到项目源码之外或忽略的 `out/` 目录。

## 源码结构

| 路径 | 用途 |
| --- | --- |
| `native/src/main.rs`、`storage.rs` | 原生窗口、文件选择器、工作区锁、原子保存、临时测试工作区 |
| `native/src/providers.rs`、`local.rs`、`remote.rs` | 插件授权、本地适配器、HTTPS API |
| `ui/core.js`、`graph.js` | 数据约定、拓扑排序、路线范围和画布布局 |
| `ui/app.js`、`pages.js`、`inspect.js` | 应用入口、侧栏和详情 |
| `ui/plugins.js`、`bridge.js` | 插件管理、调度与原生命令 |
| `ui/exports.js`、`vendor/` | 本机导出、公式、图标和布局资源 |
| `scripts/` | 更新版本、构建图标、收集声明、打包和核对安装包 |
| `tests/`、`examples/` | 自动化测试和虚构示例 |

## 在 Mac 上构建

需要 macOS Command Line Tools、Rust、Python。请从仓库根目录执行命令，保留 LICENSE、examples 和 docs 目录。先安装两个 Rust 目标。首次构建允许 Cargo 下载锁定的依赖，缓存完整后可附加 `--offline`。若使用自定义 Cargo 目标目录，导出 `CARGO_TARGET_DIR` 的绝对路径，打包器会读取同一位置。

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
export MACOSX_DEPLOYMENT_TARGET=13.0
export CARGO_TARGET_AARCH64_APPLE_DARWIN_RUSTFLAGS="--remap-path-prefix=$HOME=/build"
export CARGO_TARGET_X86_64_APPLE_DARWIN_RUSTFLAGS="--remap-path-prefix=$HOME=/build"
cargo build --manifest-path native/Cargo.toml --locked --release --target aarch64-apple-darwin
cargo build --manifest-path native/Cargo.toml --locked --release --target x86_64-apple-darwin
python3 scripts/package.py mac
```

脚本通过 lipo 合成通用程序，用临时签名构建本地 DMG，然后核对签名和映像。发行正式签名版本时还需单独准备 Developer ID 签名和公证。本项目不存储这些凭据。公开测试版使用临时签名，未进行公证。

## 在 Windows x64 上构建

需要 Visual Studio C++ 构建工具、Windows SDK、Rust MSVC、Python、NSIS 3 Unicode、WebView2。可参考 [Tauri Windows 环境要求](https://v2.tauri.app/start/prerequisites/)。以下示例使用 PowerShell。将微软引导程序放在工作区之外，确保 `makensis` 可用。

```powershell
rustup target add x86_64-pc-windows-msvc
$env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS = "--remap-path-prefix=$env:USERPROFILE=/build"
cargo build --manifest-path native/Cargo.toml --locked --release --target x86_64-pc-windows-msvc
python scripts/package.py windows --windows-target x86_64-pc-windows-msvc --bootstrapper "$env:TEMP\MicrosoftEdgeWebview2Setup.exe"
```

本次公开测试版使用下述在 Mac 上交叉编译的 Windows 目标。上面的 MSVC 路径供 Windows 维护者使用，不表示本次已做 Windows 实机验收。

## 从 Mac 交叉构建 Windows 安装包

本次使用 Rust 的 `x86_64-pc-windows-gnullvm` 目标、LLVM-MinGW 20261215、NSIS 3.13 和 7-Zip。`LLVM_BIN` 指向包含交叉编译器的绝对路径，`WEBVIEW_BOOTSTRAPPER` 指向固定版本的微软引导程序。若 NSIS 位于独立目录，配置 `NSISDIR` 并传入 `--makensis`。

```sh
rustup target add x86_64-pc-windows-gnullvm
export PATH="$PATH:$LLVM_BIN"
export CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER="$LLVM_BIN/x86_64-w64-mingw32-clang"
export CC_x86_64_pc_windows_gnullvm="$CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER"
export AR_x86_64_pc_windows_gnullvm="$LLVM_BIN/llvm-ar"
export CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_RUSTFLAGS="--remap-path-prefix=$HOME=/build -C link-arg=-Wl,--no-insert-timestamp"
cargo build --manifest-path native/Cargo.toml --locked --release --target x86_64-pc-windows-gnullvm
python3 scripts/package.py windows --bootstrapper "$WEBVIEW_BOOTSTRAPPER"
python3 scripts/verify.py out/1.0.1 --seven 7zz
```

`scripts/package.py` 固定了 [Microsoft WebView2 引导程序](https://go.microsoft.com/fwlink/p/?LinkId=2124703) 和 [SDK 1.0.3800.47](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3800.47) 的 x64 加载器 SHA-256。本次引导程序也可从 [微软存档地址](https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/63f5c9e2-3ccf-47c3-88cc-36a62477a1c5/MicrosoftEdgeWebview2Setup.exe) 获取。如果微软更新了文件，请单独核对来源、签名和版本后再决定是否修改固定摘要。读取器与完整 WebView2 Runtime 分开。安装逻辑参见 [WebView2 分发说明](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)。

## 公开构建的目录处理

公开测试包用独立的构建目录。Rust 编译时将 Cargo 注册表路径映射到通用的 /cargo 前缀，将构建目录映射到 /build。上面的示例仅演示将个人主目录替换为 /build。自定义路径时应一起配置源码与依赖目录，完成后解包检查本地标识、个人路径和凭据。临时签名、磁盘映像和压缩时间可能使不同构建的二进制摘要不同。核对公开下载请使用[本次发布的摘要](SHA256SUMS.txt)。

## 复核

- 在源码根目录运行 `cargo test --manifest-path native/Cargo.toml --locked --release`。涉及 Git 的测试仅使用新建的临时仓库。默认跳过公开仓库联网测试。
- 需要明示联网时，单独运行 `cargo test --manifest-path native/Cargo.toml --locked --release public_github_smoke -- --ignored --nocapture`。只对公开教学仓库发起匿名读取。
- 使用 Node 24 运行 `node --test tests/core.test.mjs`。浏览器用例另需 Playwright 1.62 和 Chrome，依次运行 `node tests/browser.cjs`、`node tests/plugins.cjs`、`node tests/scale.cjs` 和 `node tests/zoom.cjs`。最后一项在浏览器导入四个示例，核对缩放层级、公式、分支切换、读数与大段文本下的边框溢出。测试采用本机夹具，不依靠个人授权。可用 `RR_SCREEN` 指定已存在的截图输出目录。
- `python3 tests/connector.py` 使用 Python 的 jsonschema 库检查 SDK 示例。运行应用和生成示例本身不需要此库。
- 桌面二进制支持 `--self-check`。只用临时工作区测试读写、公式、四种导出、虚构笔记和 JSON 连接器。成功退出码为 0。Mac 只读挂载检查已包含在 `scripts/verify.py`。Windows 维护者可对安装后的程序运行 `scripts/check-windows.ps1`。
- 版本更新运行 `python3 scripts/version.py X.Y.Z`，刷新 `native/Cargo.lock` 后重新编译。图标与静态依赖均已随源码提供。只有主动更新它们时才需要 `scripts/icons.cjs` 或 `scripts/assets.py`。

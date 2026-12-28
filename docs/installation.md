# 下载与安装

[返回主页](../README.md) · [图文教程](guide.md) · [全部文件](https://github.com/hiofq8787-148ujh/research-routes/releases/tag/v1.0.1-beta.1)

**公开测试版 1.0.1**。选择与你的电脑匹配的文件。只想试一试，先下载体积最小的离线演示。

| 使用环境 | 直接下载 | 本版已验证的范围 |
| --- | --- | --- |
| Windows 10 或 11，x64 | [Windows 安装程序 · EXE](https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-Windows-x64.exe) | 解包、程序架构、依赖与卸载器。未在 Windows 实机安装 |
| macOS 13 或更新，Apple 芯片及 Intel | [Mac 通用磁盘映像 · DMG](https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-macOS-universal.dmg) | Apple 芯片启动自检、两种架构检查。未在 Intel Mac 实机启动 |
| 只看演示或获取模板 | [离线演示与四套模板 · ZIP](https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-Trial.zip) | 浏览器本地打开、切换项目、缩放、公式显示及刷新还原 |

> 目前没有 Windows ARM 原生安装包。GitHub 自动列出的 **Source code** 是开发用源码。普通使用者只需要上表中的文件。

## 先核对下载文件

下载 [SHA256SUMS.txt](https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/SHA256SUMS.txt) 或打开[本版本的校验值](SHA256SUMS.txt)。在文件所在文件夹运行下方对应命令，把输出的 64 位十六进制字符串逐位与同名文件的值对照，大小写不限。

Windows PowerShell

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath ".\Research-Routes-1.0.1-Windows-x64.exe"
```

macOS 终端

```sh
shasum -a 256 Research-Routes-1.0.1-macOS-universal.dmg
```

也可替换文件名核对试用包。校验值只能帮助发现文件不一致。若结果不同，请停止安装，重新从本项目的 [GitHub 发布页](https://github.com/hiofq8787-148ujh/research-routes/releases/tag/v1.0.1-beta.1) 获取。遇到无法验证来源的系统提示，可以选用离线示例或[自行构建](build.md)，请保留系统安全保护。

## Windows

1. 在 **设置 → 系统 → 系统信息** 核对系统类型。使用 x64 电脑的用户下载 EXE。
2. 该安装包没有发行者签名。请确认来源、校验值及本机管理要求，系统拦截时不要关闭安全防护。
3. 按安装向导安装到当前用户目录。如缺少 WebView2，安装器会询问能否联网安装运行环境。拒绝后会退出，也可从 [Microsoft WebView2 官网](https://developer.microsoft.com/microsoft-edge/webview2/) 获取运行环境后重试。
4. 在开始菜单找到 **Research Routes**。第一次先点 **打开示例**，确认路线可缩放、右栏能切换，再导入自己的资料。

## macOS

1. 在 **关于本机** 查看系统版本。Apple 芯片和 Intel 使用同一个 DMG。
2. 打开磁盘映像，把 **Research Routes** 拖到 **应用程序** 文件夹，再推出磁盘映像。
3. 本版使用临时签名，尚无 Developer ID 签名和 Apple 公证。系统可能拒绝打开下载的副本。请按 [Apple 的下载应用安全说明](https://support.apple.com/zh-cn/102445) 判断。无法确认时先用离线演示。
4. 启动后可直接创建项目。使用本地 Git 来源需要安装 Git，使用其他功能时无需安装 Git。

## 离线演示

解压 ZIP 后打开 `Research-Routes.html`。顶部的五个按钮可以在不同详细程度之间切换。用左上角的项目菜单切换实验、证明、软件测试和空白课题。演示页关闭真实连接，刷新或关闭后不会保存编辑。不要在演示中填写真实凭据或敏感材料。

桌面版中打开 **总览 → 导入项目**，选择 `templates` 里的 JSON 即可长期使用。每份模板都会新建独立项目。[从头开始练习](guide.md)

## 卸载或换机

先在旧电脑逐个导出项目，确认在新电脑上能导入。若曾记住令牌，请在旧电脑的插件页断开对应连接。Windows 可在系统已安装的应用中卸载，Mac 可将应用移出应用程序文件夹。卸载不会同步删除项目、备份或共享运行环境。[查看数据目录和保留范围](privacy.md)

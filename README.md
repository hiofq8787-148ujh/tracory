<p align="center"><img src="docs/images/header.png" alt="研究路线 Research Routes · 从项目全图到每一条实验记录" width="100%"></p>

<p align="center"><strong>1.0.1 公开测试版</strong>　·　简体中文 / English　·　无需注册　·　<a href="README.en.md">English guide</a></p>

<p align="center">
  <a href="https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-Windows-x64.exe"><img src="docs/images/windows.png" width="29%" alt="下载 Windows 10 或 11 x64 安装包 .exe"></a>
  &nbsp;
  <a href="https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-macOS-universal.dmg"><img src="docs/images/macos.png" width="29%" alt="下载 macOS 13 及以上通用安装包 .dmg"></a>
  &nbsp;
  <a href="https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-Trial.zip"><img src="docs/images/trial.png" width="29%" alt="试用免安装演示和四套项目模板 .zip"></a>
</p>

<p align="center"><a href="docs/installation.md">安装和校验</a>　·　<a href="docs/guide.md">图文教程</a>　·　<a href="docs/gallery.md">界面图册</a>　·　<a href="https://github.com/hiofq8787-148ujh/research-routes/releases/tag/v1.0.1-beta.1">发布说明</a>　·　<a href="https://github.com/hiofq8787-148ujh/research-routes/issues/new/choose">反馈问题</a></p>

**上次做到哪一步了？这个结论用的是哪组数据？** 研究路线把实验、推导和结果放在一张可缩放的图里。选中一个步骤，右边就能看见它的前提、记录和下一步。项目保存在本机，断网也能编辑。

> **首次体验建议选离线试用。** 解压后用浏览器打开 `Research-Routes.html`，无需安装或登录。试用页刷新后还原。桌面版支持 Windows 10/11 x64 和 macOS 13 以上版本。Windows 安装包未签名，Mac 版未经 Apple 公证，系统可能拦截。请先看[安装与测试范围](docs/installation.md)。

[![项目总图。虚构的路温实验分为十五个步骤，选中温差计算后右侧显示六次读数。](docs/images/map.png)](docs/images/map.png)

<p align="center"><sub>实验模板 · 4 个方向，15 个步骤。图中数据为虚构教学读数。点击图片可看原图。</sub></p>

## 先看全图，再追一条结论

假设你想知道树荫下的路面比日照处凉多少。两组温度要按时刻一一配对，再做减法。选中 **计算每组温差**，沿实线往回看，就能找到测量和配对步骤。切到 **分支** 可以暂时隐藏无关工作，切回 **项目总图** 可以看同一项目各方向之间的联系。

| 想看什么 | 选哪个视图 |
| --- | --- |
| 这个结论依赖哪些步骤，后面还有哪些验证 | [分支](docs/images/branch.png) |
| 只看温差分析这一个方向 | [方向全图](docs/images/direction.png) |
| 连同采样、数据复核、结论限制一起看 | [项目总图](docs/images/map.png) |

实线表示前置关系，虚线表示引用。程序只画已记录的关系，不会按文件时间猜测因果。

## 放大卡片，直接核对读数

在左下角选一个倍率，或者用触控板缩放。先看标题和状态，放大后依次看到任务、成果、下一步和原始数据。下图展示同一张卡片在五档倍率下的变化。

[![从 72% 到 229% 的同一步骤。最大一档展示六个时刻的温差。](docs/images/zoom.png)](docs/images/zoom.png)

示例中六组温差的平均值是 **5.87 °C**。它只描述这 25 分钟。点右侧 **数据与证明**，可以查看[配对公式、完整读数和结论限制](docs/images/evidence.png)。卡片最多预览六行数据，更多内容保留在右栏。

## 把证明过程留在结论旁边

在数学模板里，选择 **证明最小值唯一**。画布上能看到关键等式，右栏按顺序写出变量定义、展开、消去交叉项和等号成立的条件。支持 LaTeX 公式，推导由你记录和核对。

[![数学证明模板。左侧显示最小值的关键等式，右侧列出推导的四个环节。](docs/images/proof.png)](docs/images/proof.png)

## 用自己的资料开始

1. 进入 **总览 → 新建项目**，写下研究问题。也可以在 **总览 → 导入项目** 里选择试用包中 `templates` 下的任意文件。
2. 点右上角 **＋** 添加步骤。填写方向、当前成果和下一步，选择这一步真正依赖的前置步骤。
3. 需要接入已有记录时，打开 **插件**，只启用要用的来源。在 **资料** 勾选记录，点 **加入路线**。
4. 用右上角 **…** 导出可继续编辑的项目文件，或选择 PNG、SVG、PDF、PowerPoint 做汇报。

| 模板 | 可以用它练习什么 |
| --- | --- |
| [实验对照](examples/templates/paired-experiment.json) · 15 步 | 从两组读数算出温差，核对观测范围 |
| [数学证明](examples/templates/least-squares-proof.json) · 9 步 | 逐行解释为什么均值使平方误差和最小 |
| [软件测试](examples/templates/desktop-review.json) · 12 步 | 对照已通过的检查和仍需实机验证的项目 |
| [空白课题](examples/templates/new-project.json) · 6 步 | 从研究问题开始，填写对照、结果和限制 |

**[下载四套模板和离线演示](https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-Trial.zip)**　·　[按图操作](docs/guide.md)　·　[查看全部界面](docs/gallery.md)

## 连接来源，保留本地编辑

| 可选来源 | 在路线里能看到什么 |
| --- | --- |
| GitHub / 本地 Git | 最近 100 次提交及其父提交 |
| Obsidian | 本地 Markdown 笔记预览和可以确认的双向链接 |
| Notion | 授权页面的首层内容，包括公式、标题和待办 |
| 自定义 JSON | 外部工具生成的结构化数据、前置关系、引用和推导 |

默认只读，打开应用后同步一次，之后每 30 分钟一次。可以调整间隔或关闭。手动改过的步骤会保留，关联资料可以继续更新。程序不会替你提交、推送代码或改写笔记。

**分享前请检查正文。** 项目和缓存以明文保存在本机。导出的项目不带令牌、连接设置或原始缓存，但你已经写进步骤的笔记、数据和推导会一起导出。

[接入教程](docs/connections.md) · [自定义插件](docs/plugins.md) · [数据与隐私](docs/privacy.md) · [备份与换机](docs/guide.md#backup)

## 公开测试

Apple 芯片 Mac 已完成桌面自检。Intel Mac 已核对目标架构，Windows 已解包检查主程序和依赖，两者尚待实机验证。欢迎提交[问题或建议](https://github.com/hiofq8787-148ujh/research-routes/issues/new/choose)，请用示例复现，避免粘贴个人笔记、访问令牌或私有仓库内容。

[测试记录](docs/testing.md) · [构建与复核](docs/build.md) · [更新日志](CHANGELOG.md) · [校验值](docs/SHA256SUMS.txt)

原创代码按 [Apache License 2.0](LICENSE) 发布。第三方组件与字体保留各自的许可，见 [NOTICE](NOTICE)。

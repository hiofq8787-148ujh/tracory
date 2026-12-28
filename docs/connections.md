# 把自己的资料接进来

应用的首次启动页和「插件」页都能添加来源。在没有项目的情况下，程序会先请你给项目命名。给来源选择一个方向，后续从该来源创建的步骤会放在该方向里。每个来源都有自己的开关。

## GitHub

1. 打开「插件 → GitHub」，输入 `owner/repository` 或仓库的 HTTPS 首页地址。分支留空时读取默认分支。要查看另一条分支，可单独增加连接。
2. 公开仓库允许不填令牌。私有仓库请在 GitHub 创建细粒度个人访问令牌，只选择要连接的仓库，将 Contents 设为 Read-only。组织仓库可能需要管理员批准。参见 [GitHub 令牌管理](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) 和 [列出提交所需权限](https://docs.github.com/en/rest/commits/commits#list-commits)。
3. 只在应用的密码输入框填写令牌。「记住令牌」默认不勾选。退出后，未记住的私有连接需要重新授权。
4. 看到频率限制时，保留现有连接，等服务恢复再点击「立即同步」。看见无权限时请核对仓库地址、所选仓库范围、令牌有效期以及组织审批状态。

这里的 GitHub 连接读取提交历史，不会克隆整个仓库。需要多个分支时分别添加。应用当前支持 github.com，不连接自建 GitHub Enterprise Server。

## 本地 Git

在「本地 Git」选择含 `.git` 的项目根目录。读取本机当前分支或分离 HEAD 的提交。若本地还没有 Git，先安装 [Git](https://git-scm.com/downloads)。Mac 支持系统 Git 和常见 Homebrew 位置，Windows 支持 Git for Windows 的程序目录和当前用户默认目录。分支切换或拉取更新继续由你在外部工具里完成。

## Obsidian

在「Obsidian」选择已经落盘的笔记库或子目录。优先读取近期修改的最多 500 篇 Markdown 文件。每篇不超过 1 MiB，单次扫描约 24 MiB 正文，目录深度不超过 32 层，最多查看 40,000 个条目。范围过大时优先选择专题子目录。附件、隐藏目录、符号链接和常见构建目录都会略过。

正文预览上限为 4,800 个字符。`[[名称]]`、`[[目录/名称|别名]]` 和标题锚点用于解析引用。同名笔记无法唯一确定时不强行连线。需要完整正文时，在资料详情点「在 Obsidian 打开」。请确保该文件夹已在 Obsidian 中作为库打开过。参见 [Obsidian URI](https://obsidian.md/help/uri)。

## Notion

1. 依 [Notion 的内部连接指南](https://developers.notion.com/docs/create-a-notion-integration) 创建本工作区的内部连接，授予读取内容权限。
2. 在目标页面菜单中添加这个连接。避免为了一个页面授权整个工作区。
3. 选择应用的 Notion 插件，输入页面链接或 32 位页面 ID，以及内部连接令牌。连接另一个页面时重新添加一个来源。
4. 应用逐页获取最多 400 个顶层区块，子页只展示标题和入口。不递归下载嵌套内容、附件或数据库记录。遇到无权限，先检查页面是否已经授权给该连接。参见 [Notion 页面读取](https://developers.notion.com/reference/retrieve-a-page) 和 [区块列表](https://developers.notion.com/reference/get-block-children)。

## 关闭、暂停与断开

- 「选择插件」决定哪些类型在本机可用。关闭某类插件会暂停它在本机所有项目中的后续读取。重新开启会恢复原来的同步设置。
- 某个连接的「暂停」只影响当前连接。点击「启用」可恢复。
- 「断开」移除该连接、其本地凭据和资料缓存。已添加到路线中的文字仍保留。需要让令牌彻底失效时，请在对应服务端撤销。
- 更新失败时，资料库会保留上一次可读的内容。最近一批里没有出现的记录不代表研究结果已经撤回，路线也不会因此自动删掉。

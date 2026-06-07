# 中文 man-page 翻译工具

这是一个本地 Web 工具，用来辅助制作中文版 man-page：扫描英文 man-pages 和中文 zh-manpage 仓库，默认列出“英文有、中文没有”的条目，在页面中生成译文、人工校对，然后写回中文仓库。使用者最后在 zh-manpage 仓库中手工提交 commit 和 PR。

## 项目结构

```text
.
├── src/zhman_tool/      # 后端、扫描、翻译、打包逻辑
├── web/                 # 本地 Web 页面，无需前端构建
├── repos/               # 外部 clone 的英文/中文仓库，已 gitignore
├── packages/            # 打包输出，已 gitignore
├── work/zh-md/          # 中文 Markdown 工作稿，已 gitignore
├── config.example.toml  # 配置模板
└── README.md
```

## 前置准备

在正常可写目录中先建立本工具的 git 仓库：

```bash
git init
git add .
git commit -m "Initial zh manpage translation tool"
```

当前工作环境里 `.git` 目录是只读占位目录，`git init` 会失败；在普通本地目录中执行即可。

复制配置文件：

```bash
cp config.example.toml config.toml
```

克隆英文和中文 man-page 仓库：

```bash
PYTHONPATH=src python -m zhman_tool clone
```

默认会克隆到：

```text
repos/man-pages
repos/manpages-zh
```

这两个目录已经在 `.gitignore` 中，不会提交到本工具仓库。

## 配置翻译 API

编辑 `config.toml`：

```toml
[translation]
provider = "openai_compatible"
base_url = "https://api.openai.com/v1"
api_key = "你的 API Key"
model = "gpt-4.1-mini"
```

也可以用环境变量覆盖：

```bash
export ZHMAN_TRANSLATION_PROVIDER=openai_compatible
export ZHMAN_TRANSLATION_BASE_URL=https://api.openai.com/v1
export ZHMAN_TRANSLATION_API_KEY=...
export ZHMAN_TRANSLATION_MODEL=gpt-4.1-mini
```

未配置 key 时会使用 `mock` 模式：页面仍可工作，但“翻译”只会生成保留英文原文的草稿，方便测试写回流程。

## 启动 Web 页面

```bash
PYTHONPATH=src python -m zhman_tool serve --host 127.0.0.1 --port 8765
```

打开：

```text
http://127.0.0.1:8765
```

页面工作流：

1. 左侧默认显示“英文有，中文缺失”的条目。
2. 选择条目后，工具会用 pandoc 将英文 roff/man 转为 Markdown 显示；已有中文 roff 也会转为 Markdown 作为校对稿。
3. 在英文 Markdown 区选中需要翻译的一段文字，点击“翻译”生成中文草稿。
4. 译文会插入到右侧中文 Markdown 校对区当前光标位置；继续人工校对和修改。
5. 点击“应用到 zh-manpage”，工具会先保存 Markdown 工作稿到 `work/zh-md/`，再用 pandoc 转回 man/roff，写入 `repos/manpages-zh` 对应 `man<section>/name.section` 文件。
6. 到 `repos/manpages-zh` 中检查 diff、运行该仓库自己的检查流程，然后手工提交 PR。

## 命令行

列出待翻译条目：

```bash
PYTHONPATH=src python -m zhman_tool list-missing
```

打包当前中文仓库工作树：

```bash
PYTHONPATH=src python -m zhman_tool package
```

输出文件位于 `packages/manpages-zh-work.tar.gz`。

## manpage 解析和写回规则

工具会递归扫描仓库中的 manpage 文件，识别 `name.1`、`name.3`、`name.5.gz` 等常见格式，按 `section/name` 建立中英文条目索引。页面编辑层使用 Markdown，转换依赖 pandoc：

```bash
pandoc -f man -t gfm --wrap=preserve
pandoc -f markdown -t man -s --wrap=preserve
```

写回 man/roff 时，如果 Markdown 顶部没有 Pandoc 标题元数据，工具会根据条目自动补上类似 `% OPEN(2)` 的标题，确保输出 `.TH` 不为空。

读取时支持 gzip 压缩文件；写入中文仓库时，如果原中文条目已存在就覆盖该文件，否则新建到：

```text
repos/manpages-zh/man<section>/name.section
```

例如 `open.2` 会写入：

```text
repos/manpages-zh/man2/open.2
```

## PR 提交流程

```bash
cd repos/manpages-zh
git status
git diff
git add man2/open.2
git commit -m "Translate open(2)"
git push origin your-branch
```

然后按 zh-manpage 项目的贡献流程手工创建 PR。

## GitHub Pages 静态查询站点

`github-pages-site` 分支包含一个 `docs/` 静态站点，可以部署为 GitHub Pages。它的定位是“查询和翻译辅助”：

- GitHub Actions 在部署时 clone 英文/中文 manpage 仓库。
- `scripts/build_pages_data.py` 用 pandoc 将 roff/man 转为 Markdown，并生成 `docs/data/` 静态 JSON。
- 浏览器端查询条目、渲染 Markdown、选择片段翻译。
- 默认翻译服务是 Google Translate，参考 Translate for Zotero 的 Google Translate(API) 方案，默认 endpoint 为 `https://translate.googleapis.com`。
- 翻译结果会缓存在当前浏览器 `localStorage`，相同服务、endpoint、目标语言和原文再次翻译时直接使用缓存。
- 翻译 API Key、Google Endpoint 和 DeepL Endpoint 只保存在当前浏览器 `localStorage`，不会提交到仓库。DeepL Endpoint 默认是 `https://api-free.deepl.com/v2/translate`，也可以手动改成官方 Pro 地址或自己的代理地址。

这个静态站点不能直接写回 zh-manpage 仓库，也不能安全内置公共翻译 API Key。需要写回、打包、提交 PR 时，仍使用本地工具流程。

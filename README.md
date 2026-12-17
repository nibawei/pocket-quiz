# 随身小测 · 网页版

## Purpose

React 19 + TypeScript + Vite 重构版。保留原单文件页面的界面与功能：支持导入 TXT / Markdown / Word(.docx) / PDF / JSON 题目，也可在首页点「输入文本」直接粘贴题目文本或 JSON 解析；题干、选项、答案与解析支持 LaTeX 公式（KaTeX，`$...$` / `$$...$$`）。选择题自动判分，错题可一键收入错题本并导出 JSON，答题进度与题库保存在浏览器 `localStorage`（沿用 `webQuizBank` / `webMistakes` / `webSubjects` / `webQuizProgress`）。错题练习可自由选择源错题、按槽位生成新题，并把首次答对所得分数通过本地 IndexedDB 事务累计到 100 分掌握；重答不计分。错题会由 AI 自动生成知识点标签，没有 AI 或识别失败时使用所在练习主题。核心功能无需账号、后端或联网；启用 AI 功能时需访问用户配置的 OpenAI 兼容接口，AI 设置页提供常见服务商预设，API Key 加密保存在本机浏览器。AI 配置与安全说明见 [docs/ai.md](docs/ai.md)。生产构建仍输出单个 HTML 文件。

## Run / Build Commands

需要 Node.js 与 pnpm。

```powershell
pnpm install
pnpm dev          # 开发服务器：http://localhost:5173
pnpm test         # 单元测试
pnpm typecheck    # TypeScript 检查
pnpm build        # 生产构建
pnpm preview      # 预览构建产物
```

也可直接静态托管构建目录，例如 `python -m http.server 8080 --directory dist`，然后访问 <http://localhost:8080/>。

已部署到 Cloudflare Pages：<https://ssxc.pages.dev>（项目 `ssxc`，生产分支 `main`）。更新发布需已登录 Wrangler：

```powershell
pnpm build
wrangler pages deploy dist --project-name ssxc --branch main
```

> Windows PowerShell 若提示禁止运行 `pnpm.ps1` 或 `wrangler.ps1`，对应命令改用 `pnpm.cmd` 或 `wrangler.cmd`。

## Web App / PWA

- 在 HTTPS 站点（或本机 `localhost`）打开后，可通过浏览器菜单「安装应用 / 添加到主屏幕」以独立窗口运行。
- `public/manifest.webmanifest` 声明应用名称、独立显示模式、主题色以及 192/512 普通与 maskable 图标。
- `public/sw.js` 会预缓存单文件应用外壳和图标；断网时仍可打开已加载版本，题库与错题继续保存在本机 `localStorage`。AI 请求始终直连用户配置的接口，不经过离线缓存。
- Service Worker 仅在正式构建中注册，避免开发服务器热更新被缓存；修改缓存清单或策略后需更新 `sw.js` 中的缓存版本。

## Output Locations

- `dist/index.html`：单文件生产构建，JS、CSS、JSZip、PDF.js、PDF Worker 与 KaTeX 公式字体均已内嵌；线上地址为 <https://ssxc.pages.dev>。
- `dist/manifest.webmanifest`、`dist/sw.js`、`dist/icons/`：Web App 安装清单、离线缓存脚本和图标资源。
- `src/`：React 组件、业务逻辑与从原页面迁移的样式。
- `tests/`：解析、判分、错题生成与存储的单元测试。

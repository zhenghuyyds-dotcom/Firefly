# Firefly Diary · 萤火日记本

20050621.xyz 的全站重构版：把原来的个人博客收拢成一本**只有站长能登录书写**的日记本。视觉上把 Brutalist Playful 的粗黑边、硬投影、酸性荧光色，与 Memphis 的撞色几何、波浪线和不规则拼贴放在同一张纸上。

## 界面预览

| 首页 | 日记本 |
| --- | --- |
| ![首页：Brutalist × Memphis 拼贴风](docs/screenshots/home.png) | ![公开日记本](docs/screenshots/diary-index.png) |

| 三栏编辑器与调色板 | 手机端编辑器 |
| --- | --- |
| ![编辑器：Markdown、调色板、实时预览](docs/screenshots/editor.png) | ![手机端编辑器](docs/screenshots/mobile-editor.png) |

## 现在能做什么

- **访客**：浏览首页与公开日记本，阅读单篇日记，查看关于页。
- **站长**：首次访问 `/setup` 初始化唯一账号；之后从 `/login` 或 `/studio` 登录。
- **账号设置**：登录后在「我的书桌 → 账号设置」或 `/studio/account` 修改站长账号名或密码；需验证当前密码，保存后其他设备会话全部失效。
- **写日记**：`/studio/new` 新建、`/studio/edit/:id` 编辑、删除；支持公开 / 私密。
- **Markdown**：GFM 标题、粗斜体、删除线、引用、列表、待办、表格、代码块、链接、分隔线，写的时候右侧实时排版。
- **调色板**：选中文字后改文字颜色；给文字换字体风格（无衬线 / 衬线 / 等宽 / 手写 / 展示）；用荧光笔给选区铺背景；给整张纸换底色。预设色票之外还能用系统调色器或输入 HEX。
- **已移除**：原 Firefly 的文章系统、搜索、评论、动态、音乐播放器、LQIP、友链、订阅、统计等所有非日记功能。

## 技术栈

- Astro 7（`output: "server"`）+ Svelte 5 岛（仅编辑器和表单交互）
- `@astrojs/cloudflare`，部署目标 Cloudflare Workers
- Cloudflare D1（SQLite）存账号、会话和日记
- `unified` / `remark` / `rehype` + `sanitize-html` 在服务端统一渲染 Markdown，编辑预览和公开页面共用同一套渲染器
- 无外部字体、无外部图片、无前端分析脚本

## 本地运行

要求 Node.js ≥ 22.23.4（本机验证版本 24.22.1）与 pnpm 11（`packageManager` 已固定为 pnpm@11.23.0）。

```bash
pnpm install
pnpm db:migrate:local   # 初始化本地 D1 表
pnpm dev                # http://localhost:4321
```

首次打开首页点「布置我的日记本」，或直接访问 `/setup` 创建站长账号。之后 `/login` 登录。

> 本地数据库文件位于 `.wrangler/state/`，不会提交。删除该目录可重置本地数据；之后重新执行迁移和 `/setup`。
>
> Windows 下如果 Wrangler 报 `EPERM ... xdg.config`，先把 `XDG_CONFIG_HOME` 指到一个可写目录再运行命令，例如 `$env:XDG_CONFIG_HOME = "$env:TEMP\firefly-xdg"`。这只是 Wrangler 的日志目录问题，不影响应用。

可选环境变量：

| 变量 | 说明 |
| --- | --- |
| `SETUP_CODE` | 设置后，首次初始化站长账号必须填写同一个初始化口令，避免部署后被人抢注。建议线上配置。 |

本地可写入 `.dev.vars`（已在 `.gitignore` 中）：

```dotenv
SETUP_CODE=换成一个只有你知道的口令
```

## 部署到 20050621.xyz

1. 在 Cloudflare 创建 D1 数据库：
   ```bash
   npx wrangler d1 create firefly-diary
   ```
2. 把输出的 `database_id` 填进 `wrangler.jsonc`。绑定名保持 `DB`；如果是连接到 GitHub 的 Workers Builds 自动部署，也可以不写 `database_id`，由 Wrangler 在首次部署时自动创建并绑定 D1。
3. 配置线上初始化口令（推荐）：
   ```bash
   npx wrangler secret put SETUP_CODE
   ```
4. 执行远端迁移并部署：
   ```bash
   pnpm db:migrate:remote
   pnpm deploy
   ```
5. 部署后访问 `https://20050621.xyz/setup` 创建唯一站长账号。初始化只允许成功一次。
6. 如果 apex 域名还在旧站点，请在 Cloudflare 里把自定义域或 DNS 指向新的 Worker；旧的 Firefly 静态产物不要再发布到同一域名。

> 重要：旧的 Firefly 文章内容不会被迁移，部署前请保留原目录备份。本仓库是独立目录中的新项目，未修改 `C:\Users\Administrator\Firefly`。

## 账号与安全

- 只有一个用户：`users.id = 1`，没有注册接口；`/api/auth/setup` 仅在尚无用户时可调用。
- 密码使用 Web Crypto PBKDF2-SHA256（100,000 次迭代 + 随机盐），只存哈希。
- 会话是随机 32 字节令牌，数据库只存其 SHA-256；Cookie 为 `HttpOnly`、`SameSite=Lax`，HTTPS 下自动加 `Secure`，30 天过期。
- 写操作（创建 / 更新 / 删除 / 预览）都要求登录，并校验同源 `Origin`。
- 修改账号或密码（`POST /api/auth/account`）需已登录并验证当前密码；成功后撤销所有旧会话并重新签发 Cookie，当前设备保持登录。
- 登录失败按 IP 限流（15 分钟 8 次）；响应不区分「用户不存在」和「密码错误」。
- Markdown 原文不会直接当 HTML 输出：先渲染，再经白名单清洗；脚本、事件属性、`javascript:` 链接和 `iframe` 等都会被移除。文字颜色、字体和背景规则只接受白名单内的标签、属性和严格格式的色值。
- 私密日记不出现在首页 / 列表，直接访问 `/diary/:id` 也返回 404；只有登录后的站长在书桌里能看到并编辑。
- 日记上限 100,000 字符，单次请求体上限 400 KB。

## 目录

```
src/
  components/    编辑器、登录/初始化表单、书桌、卡片
  layouts/       全站 HTML 骨架
  lib/           auth / db / entries / markdown / style-rules / palette / format
  pages/         SSR 页面与 API 路由
  styles/        全站样式与排版主题
migrations/      D1 表结构
public/          favicon、示例插画、robots.txt
scripts/         渲染自检
```

## 检查

```bash
pnpm type-check
pnpm check
pnpm test:render
pnpm build
```

`test:render` 会验证 Markdown 样式规则、高亮位置、字体/颜色叠加和 XSS 过滤。

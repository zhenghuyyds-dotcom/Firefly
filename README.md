# Happy Diary · 日记本

20050621.xyz 的全站重构版：把原来的个人博客收拢成一本**每个人都能注册账号书写、但每篇日记只有本人可见**的私人日记本。视觉上把 Brutalist Playful 的粗黑边、硬投影、酸性荧光色，与 Memphis 的撞色几何、波浪线和不规则拼贴放在同一张纸上。

## 界面预览

| 首页 | 编辑器与调色板 |
| --- | --- |
| ![首页：Brutalist × Memphis 拼贴风](docs/screenshots/home.png) | ![编辑器：Markdown、调色板、实时预览](docs/screenshots/editor.png) |

| 手机端编辑器 |
| --- |
| ![手机端编辑器](docs/screenshots/mobile-editor.png) |

## 现在能做什么

- **访客**：浏览首页（只能看到公开的介绍与自己的空列表）、查看关于页，或从 `/register` 注册自己的账号。没有公开日记列表，也访问不到任何别人的日记。
- **注册与登录**：首次部署用 `/setup` 创建第一个站长账号（只允许一次）；之后任何访客都可以在 `/register` 注册账号，从 `/login` 登录。
- **账号设置**：登录后在「我的书桌 → 账号设置」或 `/studio/account` 修改自己的账号名或密码；需验证当前密码，保存后其他设备会话全部失效。
- **写日记**：`/studio/new` 新建、`/studio/edit/:id` 编辑、删除；每个账号只能看到并管理自己的日记，所有日记都仅本人登录后可见，界面里不再有公开 / 私密切换。
- **单输入框编辑器**：一张可以直接打字、可切换纸张底色的日记纸；顶部可选填标题、日期、天气（都可不填）。选中文字弹出浮动工具栏：H1/H2/H3、加粗 / 斜体 / 下划线 / 删除线、字色、背景、字体（默认 / 衬线 / 等宽 / 手写 / 醒目）、引用 / 有序 / 无序列表、任务清单、清除格式。
- **自动保存**：停止输入约 1 秒后自动保存（新日记先写入第一段正文才会创建），顶部状态提示「保存中… / 有未保存的修改 / 已自动保存」，切到后台或断网恢复时会立即补存；`Ctrl/⌘ + S` 仍可立即保存。自动保存不会重写正文区域，光标和选区保持不动。
- **纸张与日记信息**：点「当前纸张」打开常用纸张色板（含燕麦、牛皮纸、抹茶、鼠尾草、藕粉、雾霾蓝等），也可用取色器自定义颜色；点「固定为新日记默认」会把当前颜色存到账号（`users.default_paper_color`），之后新建日记自动用它做纸张。更换纸张颜色后编辑区、页头页脚实时同步底色和文字对比度；标题、日期、天气随日记保存，日记本列表与编辑页同步展示。
- **任务清单与块排序**：选中文字后点「任务」转成待办项，直接在正文里点复选框勾选，回车新建，空任务再按回车退出清单；每个正文块左侧会显示 Notion 风格 ＋ / ⠿ 手柄，＋ 在下方插入新段，拖动 ⠿ 或点击后在菜单中选择上移 / 下移 / 删除；空段落按退格也会直接删掉让下一段移上来。
- **文件夹与 #标签搜索**：日记本顶部用彩色文件夹卡片替代统计卡，可新建、重命名、删除自定义文件夹，点卡片只看该文件夹里的日记；删除文件夹时里面的日记会移到「未分类」，不会丢失。编辑页的「文件夹」下拉框可选择日记归属。控制台搜索框支持搜索标题和正文里的 `#游戏` 这类标签，多个词需同时包含，英文不区分大小写，也可和文件夹筛选一起使用。
- **界面语言**：右上角按钮可在中文与 English 之间一键切换，选择保存在 `diary-locale` Cookie 中。中文界面站名为「快乐日记」，英文界面为「Happy Diary」；首页、关于、登录 / 注册 / 初始化、账号设置、我的日记、单输入框编辑器、移动端页头、日期、表单校验和接口错误提示均随语言统一切换，中文界面不再混排英文装饰，英文界面不显示中文界面文案。用户自己填写的账号名、日记标题与正文、文件夹和天气等原文保持不变。
- **已移除**：原 Firefly 的文章系统、搜索、评论、动态、音乐播放器、LQIP、友链、订阅、统计等所有非日记功能。
- **全站鼠标像素拖尾**：集成 React Bits 的 `PixelTrail`（WebGL2 像素拖尾，移动带玫红到珊瑚色渐变与重力下落，点击爆散），触屏设备和开启「减弱动态效果」的访客自动关闭。

## 技术栈

- Astro 7（`output: "server"`）+ Svelte 5 岛（编辑器和表单交互）+ React 19 岛（全站 `PixelTrail` 鼠标像素拖尾、`ElectricLogo` 品牌标识）
- `@astrojs/cloudflare`，部署目标 Cloudflare Workers
- Cloudflare D1（SQLite）存账号、会话、日记和文件夹
- `unified` / `remark` / `rehype` + `sanitize-html` 在服务端统一渲染 Markdown，编辑预览和保存后的渲染共用同一套渲染器
- 无外部字体、无外部图片、无前端分析脚本

## 本地运行

要求 Node.js ≥ 22.23.4（本机验证版本 24.22.1）与 pnpm 11（`packageManager` 已固定为 pnpm@11.23.0）。

```bash
pnpm install
pnpm db:migrate:local   # 初始化本地 D1 表
pnpm dev                # http://localhost:4321
```

首次打开首页点「布置我的日记本」，或直接访问 `/setup` 创建第一个账号；之后其他人可以直接访问 `/register` 注册自己的账号，再从 `/login` 登录。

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
4. 执行远端迁移并部署（`0002_multiuser.sql` 会把单用户库升级为多用户库并保留原有账号、会话、日记；`0006_private_only.sql` 会把历史公开日记统一收回为仅本人可见）：
   ```bash
   pnpm db:migrate:remote
   pnpm deploy
   ```
5. 首次部署后访问 `https://20050621.xyz/setup` 创建第一个站长账号。初始化只允许成功一次；之后访客从 `/register` 注册。
6. 如果 apex 域名还在旧站点，请在 Cloudflare 里把自定义域或 DNS 指向新的 Worker；旧的 Firefly 静态产物不要再发布到同一域名。

> 重要：旧的 Firefly 文章内容不会被迁移，部署前请保留原目录备份。本仓库是独立目录中的新项目，未修改 `C:\Users\Administrator\Firefly`。

## 账号与安全

- 支持多个用户：`/api/auth/register` 开放注册（同 IP 每小时最多 12 个账号，账号名不区分大小写唯一）；`/api/auth/setup` 仅在尚无用户时可调用。
- 新版本首次访问旧版单用户数据库时会自动升级 `users` 表，并在升级前备份、升级后恢复会话与日记；`migrations/0002_multiuser.sql` 也可通过 Wrangler 执行同一升级。
- 密码使用 Web Crypto PBKDF2-SHA256（100,000 次迭代 + 随机盐），只存哈希。
- 会话是随机 32 字节令牌，数据库只存其 SHA-256；Cookie 为 `HttpOnly`、`SameSite=Lax`，HTTPS 下自动加 `Secure`，30 天过期。
- 写操作（创建 / 更新 / 删除 / 预览）都要求登录，并校验同源 `Origin`；日记的编辑、删除和书桌列表都按当前 `user_id` 隔离，不能操作别人的日记。
- 修改账号或密码（`POST /api/auth/account`）需已登录并验证当前密码；成功后撤销所有旧会话并重新签发 Cookie，当前设备保持登录。
- 登录失败按 IP 限流（15 分钟 8 次）；响应不区分「用户不存在」和「密码错误」。
- Markdown 原文不会直接当 HTML 输出：先渲染，再经白名单清洗；脚本、事件属性、`javascript:` 链接和 `iframe` 等都会被移除。文字颜色、字体和背景规则只接受白名单内的标签、属性和严格格式的色值。
- 所有日记都只属于作者本人：首页与书桌只查询当前登录账号的条目，旧的公开路由 `/diary` 与 `/diary/:id` 已删除；其他账号访问 `/studio/edit/:id` 或调用 `/api/entries/:id` 一律返回 404。保存接口强制写入 `status='private'`，即使请求体伪造 `status: "published"` 也不会公开。
- 升级兼容：历史数据里遗留的 `status='published'` 行会在服务端首次访问时被幂等迁移为 `private`（同时删除旧的公开列表索引），`migrations/0006_private_only.sql` 也可手动执行同一操作；数据库保留旧列只是为了兼容既有表结构，应用代码不再读取其可见性语义。
- 日记上限 100,000 字符，单次请求体上限 400 KB。

## 目录

```
src/
  components/    编辑器、登录/初始化表单、书桌、卡片
  layouts/       全站 HTML 骨架
  lib/           auth / db / entries / markdown / style-rules / palette / format / i18n
  pages/         SSR 页面与 API 路由
  styles/        全站样式与排版主题
migrations/      D1 表结构
public/          favicon、示例插画、robots.txt
scripts/         渲染自检、双语字典与接口错误自检
```

## 检查

```bash
pnpm type-check
pnpm check
pnpm test:render
pnpm test:i18n
pnpm build
```

`test:render` 会验证 Markdown 样式规则、高亮位置、字体/颜色叠加、XSS 过滤，以及保存参数里伪造的 `status` 被忽略。
`test:i18n` 会校验中英文字典完整性、语言纯度和占位符，并验证语言 Cookie、日期格式以及全部接口错误提示的本地化映射。

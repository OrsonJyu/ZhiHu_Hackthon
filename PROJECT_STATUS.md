---
phase: 选题与报名
updated: 2026-12-06
next: demo.orsonjyu.space 现在跑的是 claude/project-thread-zzhzbd 的新首页（f0b38b5，上传文件最多 10 个），在线上看一眼首页、上传 10 个文件和 Notion；这个分支的代码要等 PR 12 合进来才和线上一致；12-05 10:00（美西 12-04 18:00）领 App ID / App Key 后接作者的知乎登录；接入知乎登录会话与凭证；参赛想法已于 12-04 发布，确认链接已填回报名页；在自己的 ChatGPT 里接上 flomo 或 Notion 的连接器，实测 agent 是否按选择一起读并回报 apps_read / apps_missing；请 Sam 合并 orsonjyu/demo-deploy；12-05 领知乎登录凭证联调；写产品说明计划书
---

# 项目现状

本文件只写现在的情况，直接改写，过去的版本看 Git 历史。

## 阶段

知乎 OAuth 登录的后端代码、配置模板和 Mock 测试已写好，等领到 App ID / App Key 和定下公网域名后联调，见 [ws-oauth](docs/workstreams/active/ws-oauth/README.md)。

仓库已经建好，赛事规则整理在 [HACKATHON](docs/HACKATHON.md)。选题在 [ws-topic-selection](docs/workstreams/active/ws-topic-selection/README.md) 里推进：有三个候选想法；竞品调研发现 S2 已有作品与 I1 重合，方向已定为面向创作者的 AI 创新（D002），具体功能、Demo 领域和赛道还没定。

关键时间：报名截止 12-04 23:59；作品提交 12-05 10:00 至 12-07 10:00；决赛 12-19 在深圳。

## 最近改动

- 12-06 把 claude/project-thread-zzhzbd 的新首页（f0b38b5，含上传文件最多 10 个）部署到 demo.orsonjyu.space（orsonjyu-demo，版本 79c2d75e）。用的是临时配置：域名和 Notion 回调用本站的，模型沿用 Gemini（gemini-3.5-flash-lite），没配知乎登录，首页不用登录就能进。之前的两栏对话版是版本 7fa0ff41。
- 12-05 把线上 zhihu.tanghao.space 还原成 Figma 可编辑图层：[知新 · 线上版还原 12-05](https://www.figma.com/design/ucx5pIlAuXDLJvMHDlf1EC)，9 屏按主线和分支排版，数据全部虚构。字体用 Inter 和 Noto Sans SC，Figma 里没有苹方和 SF Pro。
- 12-05 新增知新 demo 说明画板 [outcomes/zhixin-demo-guide](outcomes/zhixin-demo-guide/index.html)：这次的改动、名词和关系、用到的 secret（只列名字）和角色、怎么体验、怎么搭一份自己的。
- 12-05 对话页改成两栏：左边知识来源（Notion 可连，其余即将支持），右边对话；连上 Notion 后主按钮变成“按 Notion 和我的输入整理经验卡”，输入可不填，见 [prototype](prototype/README.md)。
- 按项目记忆规范 1.4.0 初始化仓库（`software` 模块）。
- 整理官网赛事简介，并存了一份官网内容快照。
- 选题 workstream 拆成索引、调研和方向三页；新增赛道一、三的 11 个发散方向和收敛建议。
- 整理创作者侧探索方向：新选题加受众版本、旧回答更新，两块打算串成一个流程，见 [creator-direction](docs/workstreams/active/ws-topic-selection/creator-direction.md)。
- 新增知乎 OAuth 登录后端（Node.js，无依赖）、`.env.example`、示例页和 26 个 Mock 测试；本地 Mock 模式走通全流程，未做真实联调。
- 文件库连接到 Google Drive 的 Zhihu Hackthon 文件夹，目前为空。
- 新增创作者方向的用户研究（[user-research](docs/workstreams/active/ws-topic-selection/user-research.md)，已按飞书终稿更新：从作者的工作经验出发做选题和旧回答更新）和知乎 CLI 接口实测（[zhihu-cli-test](docs/workstreams/active/ws-topic-selection/zhihu-cli-test.md)）。
- 新开 [ws-submission](docs/workstreams/active/ws-submission/README.md)：参赛配置清单、倒排时间线、测试方案、提交物和提交前检查表。已报名、已入群，还没建队；每日额度已提升到官网数字。
- 新增理想层选题的第一版网页原型 [prototype/index.html](prototype/index.html)：六步可点击，以 Claude / ChatGPT（含 Claude Code / Codex）为例；知乎问题和回答摘要是真实数据，作者经验是虚构的，还不调大模型。
- 11-30 重新设计原型界面：去掉步骤条和说明栏，不沿用知乎配色，改成"题、经验、写"三个地方的产品式界面，见 [prototype](prototype/README.md)。同日改用非衬线字体和卡片式排版，已部署到 zhihu.tanghao.space。
- 11-30 做了连接器第一版：远程 MCP 服务 `zhihu.tanghao.space/mcp`，作者自己的 AI 把经验卡、配好的题和写作角度发到网页，网页不再模拟回传。找题每次实时调知乎搜索（服务端要配 Access Secret，还没配），整理和配对由作者的 AI 做。Codex 桌面应用里已走通"整理经验、确认、发到网页"。见 [prototype](prototype/README.md) 的"连接器"一节。
- 12-01 实测网页里的"放进对话框"按钮（批注接口）：要点三下，达不到"点了就执行"。改做插件的对话旁面板小试验：连接器多一个插件用的地址，仓库根目录 `plugin/` 放插件本体和本机安装脚本。真实应用里待实测。见 [prototype](prototype/README.md) 的"插件的对话旁面板"一节。
- 12-01 插件在真实应用里跑通（Codex 对话）：面板自动开在对话旁，ChatGPT 经插件写入经验和题。Work 对话用不到本机插件。按"侧边栏就是网页、网页和对话联动"的要求，面板内容改成整份网页，页面上要对 AI 说的话点"发送"直接进对话。同日在真实应用里验证：点"发送"直接进对话，ChatGPT 接着干活，写作角度回到服务器。
- 12-01 给原型网页加了自带工具（WebMCP）：在 ChatGPT 桌面应用的内置浏览器里打开时，Work 和 Codex 不用加连接器就能调用同一套工具。只用模拟的浏览器接口测过，真实应用里待实测。见 [prototype](prototype/README.md) 的"网页自带工具"一节。
- 12-01 晚到 12-02：想让一套本机插件同时管 Work 和 Codex，试了远程地址和本机转发两种写法，Work 都接不上；查证网页自带工具目前只有 ChatGPT 桌面应用支持。接法主路线定回网页 + 远程 MCP 连接器（D003）。
- 12-02 主路线在 Work 里实测通过：用户在 ChatGPT 账号里加自定义连接器（个人套餐），Work 对话两次都把经验和题写到了网页。网页在应用里也给出连接器地址，ChatGPT 的入口文字改成 Plugins 页，已部署。
- 12-02 同一个账号连接器在 Codex 对话里也实测通过。试过让 AI 等作者在网页上选完经验再找题，实测后当天撤掉，仍是发完经验接着找题（原因见 [prototype](prototype/README.md)）。产品名统一叫「知新」。
- 12-02 按用户的 Figma 草稿和反馈重新设计网页（第三版，视觉风格不变）：只接 ChatGPT；顶栏和页面宽度固定，经验、题、写三页都是“左边选、右边看细节”；选 AI、连接、对 AI 说并进经验页；新增“自己写一句”的兜底入口，网页直接搜知乎。还没部署。见 [prototype](prototype/README.md) 的“第三版流程和布局”。
- 12-03 兜底层：给不常用 agent、或常收藏很少写的作者，在知乎个人页收藏旁开「点子箱」入口，接入外部记录（flomo、Notion、粘贴）和知乎的收藏、想法、回答，挑出“我做过的”、问三句成经验，再对题。整理规则和流程沿用知新。内容稿见 [fallback-flow](docs/workstreams/active/ws-topic-selection/fallback-flow.md)。同日做成假交互页 `prototype/fallback.html`，带可开关的讲解层，部署到 demo.orsonjyu.space/fallback.html。
- 12-05 按 D005 和 D006 实现知新网页对话入口和服务端。模型经 OpenAI 兼容的 Chat Completions 调用，工具在 Worker 内执行。Notion OAuth、知乎用户数据读取、会话队列和限额通过 Mock 验证。浏览器已用假模型跑通提交、状态更新和返回结果。见 [ws-zhixin-agent](docs/workstreams/active/ws-zhixin-agent/README.md)。
- 12-04 按 D004 改版：落地页“知新 / 知识而常新 / 连接你的 AI，开始探索”；五步改为连接 AI → 知识来源 → 回顾对话 → 匹配选题 → 撰写回答；新增知识来源页（flomo、Notion、飞书文档、Google Drive、GitHub），选择存到服务端，agent 回顾时一起读并回报；去掉“自己写一句”和热榜。分工：后端、测试和图标 Codex，文案 Antigravity，前端 Claude（Fable）。

## 当前决定

- 选题方向：面向创作者（答主、发帖者）的 AI 创新。
- 接法：主路线是网页 + 远程 MCP 连接器（D003）；只用一个主 agent，外部知识来源由它自己的连接器读（D004）。插件面板和网页自带工具是可选的加强。
- 知新 agent：服务端自己跑 agent 做兜底，第二期打通作者的 AI；这一版只接 Notion（D005）；模型走 OpenAI 兼容接口，可用 Gemini 或开源模型（D006）。

完整记录在 [DECISIONS](docs/DECISIONS.md)。

## 验证

校验脚本通过；`npm test` 通过（Mock，不代表线上联调通过）。

## 限制

知新对话第一期还需真实模型 Key、Notion 公开集成注册，以及知乎凭证和作者登录服务对接。

知新 agent 读不懂 Notion 里的图片，只看到图片说明和链接；第一期不做，见 [ws-zhixin-agent](docs/workstreams/active/ws-zhixin-agent/README.md) 的“限制”。

## 下一步

- 建队并把队友拉进来（单人参赛也要建队），见 [ws-submission](docs/workstreams/active/ws-submission/README.md)。
- 线上 Worker 配 `ZHIHU_ACCESS_SECRET`（本机已配，找题跑通），按 zhihu skill 的 `references/hackathon-oauth.md` 接作者的知乎登录。
- 12-05 建项目后领 OAuth 凭证，用公网 HTTPS 回调实际联调，见 [ws-oauth](docs/workstreams/active/ws-oauth/README.md)。
- 评审原型；给服务端配上知乎凭证，实测实时找题和接口参数；在 Claude 桌面应用里实测自定义连接器和预填对话链接；给 Claude Code / Codex 做读本机对话记录的技能。
- 在创作者方向下选定功能、Demo 领域和赛道；然后写产品说明计划书。

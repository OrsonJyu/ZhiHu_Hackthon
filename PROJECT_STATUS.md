---
phase: 入围决赛，备战中
updated: 2026-12-14
next: owner 在正式站试回答页改版的两条路（知新、自己的 AI）；owner 和队友看决赛离线演示第三版（outcomes/finals-deck），队友按自己的内容改 src/data.js 和逐字稿；北京 12-16 12:00 前交决赛逐字稿和演示素材（在线版和离线版）；12-18 起冻结只排练，12-19 深圳决赛
---

# 项目现状

本文件只写现在的情况，直接改写，过去的版本看 Git 历史。

## 阶段

**2026-12-07（北京时间）已提交作品**，在 10:00 截止前完成。作品名「知新」，赛道「AI × 知识与探索」。

- 体验：https://zhihu.tanghao.space
- 演示视频：https://zhihu.tanghao.space/video
- 产品说明计划书：https://www.zhihu.com/hackathon/project/90206?activity_code=zhihu_hackathon_2026_p3
- 代码仓库：https://github.com/OrsonJyu/ZhiHu_Hackthon （12-07 改为公开）

赛事规则见 [HACKATHON](docs/HACKATHON.md)，提交清单见 [ws-submission](docs/workstreams/active/ws-submission/README.md)。

关键时间（北京时间）：初审 12-07 至 12-11，前 15 名进决赛；12-11 通知；决赛 12-19 在深圳，12:00 前签到（美西 12-18 20:00、美东 12-18 23:00）。用户在海外远程参加，现场由队友去。

## 最近改动

- 12-14 决赛离线演示（[finals-deck](outcomes/finals-deck/README.md)）：一个不联网的 HTML，讲解页和产品演示按顺序排在一条时间线上，从头到尾只按 `→`。演示画面左边是模拟的 ChatGPT 窗口，右边直接是 main 上的真网页和服务端逻辑（不画浏览器的地址栏）；讲解页每页一句大字加一块放着产品元素的场景，知乎接口和作者自己的 AI 换成预设内容（虚构的产品经理陈墨，主例子是注册从 7 步砍到 3 步）。图片胶囊只在这份演示里有，线上还没做。附逐字稿，按段目标时长合计 4:48。无头浏览器里整条走通；还没在现场的电脑和投影上试过，时长没有真人排练过。
- 12-14 回答页的胶囊和几轮实测后的修正合进 main（PR 67，D045）：取细节带回的表格、网址和出处原文做成胶囊，跟在它配的那条细节后面，点开预览、放入后原地成为正文、能退回（图片胶囊没做）；留评论请 AI 补细节时带上整页已写的正文；底栏的状态写在最前面的按钮上；行首删除键并到上一段；提问卡显示「已有回答讲过」「你的不同」；经历是知新整理的，点「开始」才取细节；交回的细节写成“你”的服务端换成“我”。合并前完整审查过一遍，修了 5 处。两条路都还没用真实模型验证胶囊规则。过程见 [ws-zhixin-agent](docs/workstreams/active/ws-zhixin-agent/README.md) 的开发日志。
- 12-13 回答页改成整页文档，加“@AI 评论补细节”（D043）：服务端部分 PR 68 已合进 main；网页部分 PR 69 到 72 也已合进 main。
- 12-12 官方公布入围 15 强，12-19 在深圳线下决赛。
- 12-07 上线开发者监控（D042，PR #66）：正式站按小时累计用量，`monitor.orsonjyu.space` 面板每半小时取一次，网页上不露出。
- 12-07 提交作品：Demo、演示视频、计划书和代码仓库链接都已填进提交表。
- 12-07 仓库改为公开。公开前扫过全部提交和分支，没有发现密钥，`.env`、`.dev.vars` 从未进过 Git。
- 12-07 根 README 改写成给评委看的项目介绍；计划书链接改成知乎项目页，Node 版本和 `package.json` 对齐。
- 12-07 演示视频放进网站（`/video`），作品封面、计划书六张配图、评委体验素材（[judge-sample](outcomes/judge-sample/README.md)）做好。
- 提交前的完整过程记录见 Git 历史和 [docs/workstreams/](docs/workstreams/)。

## 当前决定

- 选题方向：面向创作者（答主、发帖者）的 AI 创新。
- 接法：主路线是网页 + 远程 MCP 连接器（D003）；只用一个主 agent，外部知识来源由它自己的连接器读（D004）。插件面板和网页自带工具是可选的加强。
- 首页和域名：首页是“三个经历来源加列表”；接了自己的 AI 就由它整理并读 Notion 和文件，没接才用服务端 agent；提交用 zhihu.tanghao.space（D007）。
- 知新 agent：服务端自己跑 agent 做兜底，第二期打通作者的 AI；应用由知新直接接的有 Notion（D005）、Google Drive（走 Drive MCP，D029）、GitHub（GitHub App 授权，D030）、飞书文档（企业自建应用，D031）和 flomo（走 flomo 的 MCP，动态注册授权，D035）；模型走 OpenAI 兼容接口，可用 Gemini 或开源模型（D006）；zhihu.tanghao.space 上用 OpenAI 的模型，走 Responses 接口（D008）。
- 代码和部署：main 就是线上版本，合进 main 自动部署到 zhihu.tanghao.space（D021）；没合进 main 的分支发到测试站 test.zhihu.tanghao.space（D022）。
- 经历、提问、细节：先归主题再取经历，三个问题定收不收；经历和提问只加不换；配提问按 契合度 → 近期有人关注 → 角度没人讲 → 累计关注 → 回答少 排，侧重面分给不同经历，不猜由服务端把关；取细节从作者的经历出发（D029）。

完整记录在 [DECISIONS](docs/DECISIONS.md)。

## 验证

校验脚本通过；`npm test` 176 项通过（12-14）；按 README 的步骤本地 `wrangler dev` 能打开首页。

## 限制

自动部署用的 Cloudflare Token 2027-03-06 到期，到期前要在 Cloudflare 新建一个，请队友换掉仓库 Secret `CLOUDFLARE_API_TOKEN`。

知新 agent 读不懂 Notion 里的图片，只看到图片说明和链接；第一期不做，见 [ws-zhixin-agent](docs/workstreams/active/ws-zhixin-agent/README.md) 的“限制”。

## 下一步

- **初审期（12-07 至 12-11）**：Demo 保持在线，只修故障、不改功能；每天看一眼开发者监控面板 https://monitor.orsonjyu.space （token 和估算花费、知新 x/30、知乎主/备额度），见 [monitor](monitor/README.md)。
- **12-11 入围通知**：入围就提交最终项目名和成员真实姓名。
- **决赛准备（12-12 至 12-18）**：5 分钟实操 Demo 加 3 分钟问答；备一段录屏兜底；排练两遍以上。
- **人气奖（12-05 至 12-19）**：活动广场的点赞、使用和评论都算。
- 还开着的 PR：#30、#31、#45，评审期不合并，决赛后再处理。

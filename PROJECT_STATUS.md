---
phase: 选题与报名
updated: 2026-12-06
next: D038（WorkBuddy 找经历、取细节的规则，分支 `claude/project-thread-ocd51u`，叠在 D037 的分支上）和 D037 一起实测：在 Mac 上装 WorkBuddy 并登录，建一个分组关联一个放着自己笔记或文档的文件夹，按“我的 AI”里给的 JSON 加知新连接器，在这个分组里说“用知新看看我最近的经历，能回答知乎上的哪些提问”，看经历的出处是不是“本机文件：…”，记下弹了几次确认、扣了多少积分、用了多久；D037（自己的 AI 一次只连一个，分支 `claude/project-thread-m91yys`，只在测试站）等用户实测：在“我的 AI”里从 ChatGPT · Codex 换成 WorkBuddy，看 WorkBuddy 能不能连上、ChatGPT 是不是被拒绝、旧经历由 WorkBuddy 取细节行不行；用户说合并才合进 main。之后：D036（自己的 AI 经连接器读网页上接的 Google Drive、GitHub、飞书文档、flomo）在测试站用真实授权跑一遍：接好应用和自己的 AI，说“用知新看看我最近的经历”，看经历里有没有这三个应用的出处，没问题再合进 main；上传 PDF 和“清空”已上正式站（PR 43，版本 e103eb5f）：在正式站传一个真 PDF，看能不能读出文字、知新能不能用上，再点一次“清空”；flomo（D035）已上正式站（PR 42，版本 a82c356b），不用配 Secret：用有 PRO 或 MAX 会员的 flomo 账号在正式站点 flomo 的“连接”，授权后让知新读一次，看经历里有没有“flomo：日期”的出处；连不上或搜不到时看 Worker 日志里 `memo_search` 报什么，工具名和参数取自第三方项目，可能要改；飞书文档（D031）已上正式站（PR 38，版本 29a29c6c）：用你自己的飞书账号在正式站点飞书文档的“连接”，让知新读一次，看经历里有没有“飞书文档：标题”的出处；飞书应用要已发布版本、开通 `docx:document:readonly`、`search:docs:read`、`space:document:retrieve`，重定向 URL 登记两个站；外部账号连不上是预期（只有本团队能授权）；GitHub 连接合成一步（D032）已上正式站（PR 39，版本 9dc2afc8，App 里已勾 “Request user authorization (OAuth) during installation”）：用真实 GitHub 账号点“连接”，在安装页选仓库、装好，看能不能直接回到知新并开始读，经历里有没有“GitHub：仓库/路径”的出处；12-07 和 Sam 讨论要不要申请 Google 的受限权限审核和安全评估（见“下一步”的待办）；在测试站用真实素材跑一次知新，看 Worker 日志里是不是先用 Gemini、出错时有没有 `model service failed, trying next`；没问题就合并 PR 29，正式站自动发布时存进两个 Key（D025、D026）；Eric 先在 OpenAI 平台单开项目、设 20 美元硬上限，再用这个项目建 Key；确认 Gemini 用哪个模型（现在写的是 gemini-3.5-flash-lite）；D024 已上正式站（PR 25，版本 8ae52d63）：拿同一份材料分别让正式站的知新和 Codex 经连接器整理，比经历和配的提问；不够好就看 Worker 日志里有没有 MaxTurnsExceededError；在线上看一眼 12-06 自动部署的版本（上传文件最多 10 个、Figma 第四五轮 D019、D020）；以后改动都从 main 开分支、开 PR，合进 main 自动上线，不再在 Mac mini 上部署正式站；给测试站配 ZHIHU_ACCESS_SECRET、MODEL_API_KEY、ZHIHU_OAUTH_APP_ID、ZHIHU_OAUTH_APP_KEY（要测 Notion 再配 Notion 两个并在集成里加测试站回调），Mac mini 上的克隆切到 main；部署后在 ChatGPT 桌面应用内置浏览器里看磨砂、平滑圆角和渐变文字、真实整理时进度那一行；用有回答的账号看 /api/guess 的 how 和 probe.themes、首次算要多久；在真实 ChatGPT 里重新整理一次，看新规则写出来的要点够不够通俗、9–10 月的旅行规划能不能出来、提问卡上的最高赞同有没有数；用有回答和收藏的真实账号看猜你想答、“老回答”筛选和取细节的 recent_changes；Notion 要有一个回调在 zhihu.tanghao.space 的公开集成并配两个 Secret；准备给评委的实名测试账号；写产品说明计划书；D033（收集、配提问、取细节的新规则）合进 main 后：用真实的 ChatGPT、Codex 各跑一遍“整理经历、配提问、取细节”，看经历是不是更全、提问有没有人看、细节挖得够不够；看“近期有回答”“高赞”两种筛选在真实知乎接口上认不认；队友用同一份素材、同三个模型再跑一遍服务端，对比改之前的五行表；飞书文档（D031）已上正式站（PR 38，版本 29a29c6c）：用你自己的飞书账号在正式站点飞书文档的“连接”，让知新读一次，看经历里有没有“飞书文档：标题”的出处；飞书应用要已发布版本、开通 `docx:document:readonly`、`search:docs:read`、`space:document:retrieve`，重定向 URL 登记两个站；外部账号连不上是预期（只有本团队能授权）；GitHub 连接合成一步（D032）已上正式站（PR 39，版本 9dc2afc8，App 里已勾 “Request user authorization (OAuth) during installation”）：用真实 GitHub 账号点“连接”，在安装页选仓库、装好，看能不能直接回到知新并开始读，经历里有没有“GitHub：仓库/路径”的出处；12-07 和 Sam 讨论要不要申请 Google 的受限权限审核和安全评估（见“下一步”的待办）；在测试站用真实素材跑一次知新，看 Worker 日志里是不是先用 Gemini、出错时有没有 `model service failed, trying next`；没问题就合并 PR 29，正式站自动发布时存进两个 Key（D025、D026）；Eric 先在 OpenAI 平台单开项目、设 20 美元硬上限，再用这个项目建 Key；确认 Gemini 用哪个模型（现在写的是 gemini-3.5-flash-lite）；D024 已上正式站（PR 25，版本 8ae52d63）：拿同一份材料分别让正式站的知新和 Codex 经连接器整理，比经历和配的提问；不够好就看 Worker 日志里有没有 MaxTurnsExceededError；在线上看一眼 12-06 自动部署的版本（上传文件最多 10 个、Figma 第四五轮 D019、D020）；以后改动都从 main 开分支、开 PR，合进 main 自动上线，不再在 Mac mini 上部署正式站；给测试站配 ZHIHU_ACCESS_SECRET、MODEL_API_KEY、ZHIHU_OAUTH_APP_ID、ZHIHU_OAUTH_APP_KEY（要测 Notion 再配 Notion 两个并在集成里加测试站回调），Mac mini 上的克隆切到 main；部署后在 ChatGPT 桌面应用内置浏览器里看磨砂、平滑圆角和渐变文字、真实整理时进度那一行；用有回答的账号看 /api/guess 的 how 和 probe.themes、首次算要多久；在真实 ChatGPT 里重新整理一次，看新规则写出来的要点够不够通俗、9–10 月的旅行规划能不能出来、提问卡上的最高赞同有没有数；用有回答和收藏的真实账号看猜你想答、“老回答”筛选和取细节的 recent_changes；Notion 要有一个回调在 zhihu.tanghao.space 的公开集成并配两个 Secret；准备给评委的实名测试账号；写产品说明计划书 另外：取细节对齐已上正式站（PR 49，版本 443ad55a）：在正式站接上 Google Drive、GitHub 或飞书文档，对一个出处来自这些应用的提问点“取细节”，看细节是不是比以前多、Worker 日志里有没有报错；上传 Word 和 PPT 已上正式站（PR 48，版本 1f21835b）：在正式站传一个 Word 存的 .docx（带表格）和一个 PowerPoint 存的 .pptx，看取出的文字、知新能不能用上；D036（自己的 AI 经连接器读网页上接的 Google Drive、GitHub、飞书文档、flomo）在测试站用真实授权跑一遍：接好应用和自己的 AI，说“用知新看看我最近的经历”，看经历里有没有这三个应用的出处，没问题再合进 main；上传 PDF 和“清空”已上正式站（PR 43，版本 e103eb5f）：在正式站传一个真 PDF，看能不能读出文字、知新能不能用上，再点一次“清空”；flomo（D035）已上正式站（PR 42，版本 a82c356b），不用配 Secret：用有 PRO 或 MAX 会员的 flomo 账号在正式站点 flomo 的“连接”，授权后让知新读一次，看经历里有没有“flomo：日期”的出处；连不上或搜不到时看 Worker 日志里 `memo_search` 报什么，工具名和参数取自第三方项目，可能要改；飞书文档（D031）已上正式站（PR 38，版本 29a29c6c）：用你自己的飞书账号在正式站点飞书文档的“连接”，让知新读一次，看经历里有没有“飞书文档：标题”的出处；飞书应用要已发布版本、开通 `docx:document:readonly`、`search:docs:read`、`space:document:retrieve`，重定向 URL 登记两个站；外部账号连不上是预期（只有本团队能授权）；GitHub 连接合成一步（D032）已上正式站（PR 39，版本 9dc2afc8，App 里已勾 “Request user authorization (OAuth) during installation”）：用真实 GitHub 账号点“连接”，在安装页选仓库、装好，看能不能直接回到知新并开始读，经历里有没有“GitHub：仓库/路径”的出处；12-07 和 Sam 讨论要不要申请 Google 的受限权限审核和安全评估（见“下一步”的待办）；在测试站用真实素材跑一次知新，看 Worker 日志里是不是先用 Gemini、出错时有没有 `model service failed, trying next`；没问题就合并 PR 29，正式站自动发布时存进两个 Key（D025、D026）；Eric 先在 OpenAI 平台单开项目、设 20 美元硬上限，再用这个项目建 Key；确认 Gemini 用哪个模型（现在写的是 gemini-3.5-flash-lite）；D024 已上正式站（PR 25，版本 8ae52d63）：拿同一份材料分别让正式站的知新和 Codex 经连接器整理，比经历和配的提问；不够好就看 Worker 日志里有没有 MaxTurnsExceededError；在线上看一眼 12-06 自动部署的版本（上传文件最多 10 个、Figma 第四五轮 D019、D020）；以后改动都从 main 开分支、开 PR，合进 main 自动上线，不再在 Mac mini 上部署正式站；给测试站配 ZHIHU_ACCESS_SECRET、MODEL_API_KEY、ZHIHU_OAUTH_APP_ID、ZHIHU_OAUTH_APP_KEY（要测 Notion 再配 Notion 两个并在集成里加测试站回调），Mac mini 上的克隆切到 main；部署后在 ChatGPT 桌面应用内置浏览器里看磨砂、平滑圆角和渐变文字、真实整理时进度那一行；用有回答的账号看 /api/guess 的 how 和 probe.themes、首次算要多久；在真实 ChatGPT 里重新整理一次，看新规则写出来的要点够不够通俗、9–10 月的旅行规划能不能出来、提问卡上的最高赞同有没有数；用有回答和收藏的真实账号看猜你想答、“老回答”筛选和取细节的 recent_changes；Notion 要有一个回调在 zhihu.tanghao.space 的公开集成并配两个 Secret；准备给评委的实名测试账号；写产品说明计划书；D033（收集、配提问、取细节的新规则）合进 main 后：用真实的 ChatGPT、Codex 各跑一遍“整理经历、配提问、取细节”，看经历是不是更全、提问有没有人看、细节挖得够不够；看“近期有回答”“高赞”两种筛选在真实知乎接口上认不认；队友用同一份素材、同三个模型再跑一遍服务端，对比改之前的五行表；飞书文档（D031）已上正式站（PR 38，版本 29a29c6c）：用你自己的飞书账号在正式站点飞书文档的“连接”，让知新读一次，看经历里有没有“飞书文档：标题”的出处；飞书应用要已发布版本、开通 `docx:document:readonly`、`search:docs:read`、`space:document:retrieve`，重定向 URL 登记两个站；外部账号连不上是预期（只有本团队能授权）；GitHub 连接合成一步（D032）已上正式站（PR 39，版本 9dc2afc8，App 里已勾 “Request user authorization (OAuth) during installation”）：用真实 GitHub 账号点“连接”，在安装页选仓库、装好，看能不能直接回到知新并开始读，经历里有没有“GitHub：仓库/路径”的出处；12-07 和 Sam 讨论要不要申请 Google 的受限权限审核和安全评估（见“下一步”的待办）；在测试站用真实素材跑一次知新，看 Worker 日志里是不是先用 Gemini、出错时有没有 `model service failed, trying next`；没问题就合并 PR 29，正式站自动发布时存进两个 Key（D025、D026）；Eric 先在 OpenAI 平台单开项目、设 20 美元硬上限，再用这个项目建 Key；确认 Gemini 用哪个模型（现在写的是 gemini-3.5-flash-lite）；D024 已上正式站（PR 25，版本 8ae52d63）：拿同一份材料分别让正式站的知新和 Codex 经连接器整理，比经历和配的提问；不够好就看 Worker 日志里有没有 MaxTurnsExceededError；在线上看一眼 12-06 自动部署的版本（上传文件最多 10 个、Figma 第四五轮 D019、D020）；以后改动都从 main 开分支、开 PR，合进 main 自动上线，不再在 Mac mini 上部署正式站；给测试站配 ZHIHU_ACCESS_SECRET、MODEL_API_KEY、ZHIHU_OAUTH_APP_ID、ZHIHU_OAUTH_APP_KEY（要测 Notion 再配 Notion 两个并在集成里加测试站回调），Mac mini 上的克隆切到 main；部署后在 ChatGPT 桌面应用内置浏览器里看磨砂、平滑圆角和渐变文字、真实整理时进度那一行；用有回答的账号看 /api/guess 的 how 和 probe.themes、首次算要多久；在真实 ChatGPT 里重新整理一次，看新规则写出来的要点够不够通俗、9–10 月的旅行规划能不能出来、提问卡上的最高赞同有没有数；用有回答和收藏的真实账号看猜你想答、“老回答”筛选和取细节的 recent_changes；Notion 要有一个回调在 zhihu.tanghao.space 的公开集成并配两个 Secret；准备给评委的实名测试账号；写产品说明计划书
---

# 项目现状

本文件只写现在的情况，直接改写，过去的版本看 Git 历史。

## 阶段

知乎登录已接进网页的 Cloudflare Worker，12-05 部署到 zhihu.tanghao.space，用真实知乎账号登录成功，见 [ws-oauth](docs/workstreams/active/ws-oauth/README.md)。同日按用户的 Figma 草稿把首页改成“三个经历来源加列表”，队友的服务端 agent 和 Notion 接入并进这个框架，提交域名定为 zhihu.tanghao.space（D007），当天部署上线（版本 be2cfca8），热榜和登录入口正常。服务端 agent 的模型改用 OpenAI（D008），同日部署（版本 1a9d8d35），线上用一份编的测试文件实跑通过：30 秒出 3 条经历、配上 3 道知乎题。

仓库已经建好，赛事规则整理在 [HACKATHON](docs/HACKATHON.md)。选题在 [ws-topic-selection](docs/workstreams/active/ws-topic-selection/README.md) 里推进：有三个候选想法；竞品调研发现 S2 已有作品与 I1 重合，方向已定为面向创作者的 AI 创新（D002），具体功能、Demo 领域和赛道还没定。

关键时间：报名截止 12-04 23:59；作品提交 12-05 10:00 至 12-07 10:00；决赛 12-19 在深圳。

## 最近改动

- 12-06 WorkBuddy 找经历、取细节的规则（D038，分支 `claude/project-thread-ocd51u`，叠在 D037 的分支上，没合并）：规则多一类“能读用户电脑上关联给你的文件夹”；空的记忆跳过，主要读作者关联给它的文件夹，也读它自己接的腾讯文档和 ima，邮箱和别的 AI 的记录不读；出处写“本机文件：相对路径”，取细节按路径读整份。`npm test` 133 项通过，没用真的 WorkBuddy 跑过。“我的 AI”里 WorkBuddy 的接法按用户 WorkBuddy 5.12.3 的截图改成三步：「连接器」→「自定义连接器」→「添加 MCP」、贴 JSON 保存、在 zhixin 下点「信任」。用户 12-06 实测连上后觉得经历太碎（同一个项目被切成五六条、交满 24 条），规则改成一条经历切多大按材料分、不按工具分（几个 AI 和知新服务端共用）：有对话或任务记录的照旧一次决定一条；只有文件、笔记、文档的按项目归、先读总览类文件拼出来龙去脉，一个项目先交一条、最多两条，别的技术点留进出处和线索词，写回答时再挖；两样都有以对话为主线、文件只补数字和结果。知新服务端读的全是资料，也按第二种走。12-06 用户第二次实测后又改：AI 交经历可带 replaces 说取代了已有的哪几条，重复的按已有的优先级留（选过或取过细节的、配上提问的旧经历留着，其余换成新的、出处并过来）；取细节每部分从 3–6 条改成 2–4 条；WorkBuddy 的任务没关联文件夹（工作区是空的）时，先列桌面和文稿里最近半年改过的文件夹、一次问用户读哪几个，点头再读（系统会弹确认），不用换到分组里；经历列表同主题的挨在一起（不加主题标题）；重新整理时旧经历留着变淡、左边标题换成这一轮的进度，按最后一次动静算：经历还没交来等 15 分钟（WorkBuddy 先读本机文件好几分钟），交来以后 5 分钟没动静就算这一轮做完。
- 12-06 自己的 AI 一次只连一个（D037，分支 `claude/project-thread-m91yys`，只发测试站，没合并）：“我的 AI”里在 ChatGPT · Codex 和 WorkBuddy 之间选一个，换一个就断开原来的；每个 AI 一个连接器地址，服务端只认网页上选的那个；旧 AI 整理的经历由现在的 AI 取细节，不再要求回原对话。WorkBuddy 的接法界面已按用户截图核对，连上以后能不能用还没测。
- 12-06 flomo（D035）在正式站实测通过：用户用有会员的 flomo 账号连上，没接自己的 AI，让知新整理一次，进度那行显示“读了……flomo 笔记”。说明动态注册加 PKCE 的授权、`memo_search` 的名字和参数（取自第三方项目）都对。进度要 PR 50（服务端记 `read`）加 PR 51（网页按 `log` 重画）才看得到。
- 12-06 修知新整理时进度那行不更新（PR 51，同日上正式站，版本 eb8415ea）：网页只在 `sig()` 变了才重画，`sig()` 里没有 `log`，PR 50 记下的“读了”到了网页也不重画。`sig()` 加上 `log`。
- 12-06 知新自己读资料也记进进度（PR 50，同日上正式站，版本 e41f3bcf）：读到 Notion、Google Drive、GitHub、飞书文档、flomo、上传文件的内容时记一步 `read`，网页那行字从“知新正在读……”变成“知新读了Notion 2 页、flomo 笔记，正在整理经历”。起因是用户连上 flomo 后看不出知新读没读到。网页没改。
- 12-06 取细节时知新读 Google Drive、GitHub、飞书文档改成读 2 万字，和作者自己的 AI 带 `full` 时一样（PR 49，用户要求直接上正式站，同日合进 main，GitHub Actions 发布，版本 443ad55a，线上首页 200；还没在线上跑过取细节）；整理经历时不变，用户为了费用决定只对齐取细节。`WRITE_RULES` 里写成连接器工具名的那句改成两边都适用。加一项测试，`npm test` 132 项通过。见 [ws-zhixin-agent](docs/workstreams/active/ws-zhixin-agent/README.md) 开发日志。
- 12-06 上传文件支持 Word（.docx）和 PPT（.pptx）（PR 48，用户要求直接上正式站，同日合进 main，GitHub Actions 发布，版本 1f21835b；线上首页 200，页面里有 `.docx`、`.pptx` 和 JSZip 的地址，cdnjs 上的 JSZip 能取到）：和 PDF 一样在网页里取文字，每个 20MB 以内，服务端照旧只收文字、只留前 3 万字，知新和作者自己的 AI 读的仍是同一份。两种都用 JSZip（cdnjs 3.10.2，用到时才载入）解开取文字：Word 一段一行、表格一行拼成一行；PPT 每页前面标“第几页”。老的 `.doc`、`.ppt` 不收。`npm test` 131 项通过；取文字的代码在无头 Chrome 里用手写的 Word、PPT 测过，还没在线上传过 Word、PowerPoint 存出来的真文件。之前比过 MarkItDown：它处理 PDF 不如现在的 pdf.js，又跑不进 Worker，所以没用。
- 12-06 上传文件支持 PDF，面板加“清空”（分支 `OrsonJyu/pdf-upload-and-clear`）：PDF 在网页里用 pdf.js（cdnjs，用到时才载入）取文字层，服务端照旧只收文字、只留前 3 万字，PDF 每个 20MB 以内；扫描版取不到文字，提示作者。传了文件后面板右下角有“清空”，点了问一句再删掉全部文件。本机用 Chrome 生成的中文 PDF 测过取文字，用 `wrangler dev` 走过传文件、清空、取消。12-06 合进 main（PR 43），GitHub Actions 发到正式站，版本 e103eb5f；线上首页 200，页面里有 `.pdf` 和“清空”，`clear` 接口正常。cdnjs 那一步只用 curl 确认能取到，还没在线上传过真 PDF。
- 12-06 常用应用接上 flomo（D035，PR 42，同日上正式站，版本 a82c356b；线上首页有 flomo 那一行，点“连接”返回 flomo 授权页地址）：经 flomo 官方的远程 MCP 读笔记，知新多一个 `flomo_search` 工具（调 `memo_search`，每轮最多 3 次），只调只读的工具。授权用 MCP 标准的动态注册加 PKCE，每次点“连接”先在 flomo 注册一个公开客户端，不用建应用、不用存 Secret。网页上那一行写“需要 flomo 会员”（MCP 只给 PRO、MAX 会员）；图标用 flomo 官方的绿色图形（取自 flomo 网页版，没有开源授权，只用来标明是 flomo）。`npm test` 用假的 flomo 走完授权、搜索、过期和断开；真 flomo 只试过动态注册（201，试完删掉了），还没用会员账号走过授权和搜索。
- 12-06 经历收集、配提问、取细节三段按新方案改（D033，分支 `claude/project-thread-m91yys`）：先归主题再取经历、三个问题定收不收；网页上的经历和提问只加不换；出处多记类型、编号、线索词；每个提问带服务端算的“有没有人看”，没读过回答不收“缺什么”，答过的提问去掉；一个提问的几个侧重面分给不同经历；取细节从经历出发分部分，列出可以附上的东西；规则分通用层和按能力层，方便之后接别的 AI。12-06 上午并上 main 的新来源（Google Drive、GitHub、飞书），从头复查后又修了 6 处，服务端的盘点规则改成按已连接的来源逐个列；用户补充后加了“在几件事里反复出现的做法单独算一条”，再整理时已有经历的清单多带一条要点。用户在测试站用 ChatGPT Work 和 Codex 实测后又改了四处：没配到提问的经历不再一直占着前排（只在交来 5 分钟内等提问）；“最多 12 条”写明是一次交的数，上限放到 24 条，超过时按有没有配到提问、进展、新旧决定留哪些；取细节后重写那句高亮。读了测试站上两轮的真实数据后又改三处：只当侧重面用到、名下没有提问的经历排到有提问的后面；交来的经历全出自同一个月时提醒 AI 把别的月份也列一遍（Codex 那轮从开始到交经历只用了 83 秒，5 条都出自 11 月）；提问卡上“提问者想知道什么”改成必填。同一个浏览器换知乎账号登录时给新账号一个全新的会话（D034）。第二轮实测后修了三处界面问题：左边一列下滑后点一条不再跳回最上面；后交的经历提问还没到时显示“还在找提问”；取细节的按钮只复制、不弹“打开 ChatGPT”；`npm test` 126 项通过。PR 35 先不合并，发到测试站跑；真实的 AI 和知乎接口上还没跑。见 [prototype](prototype/README.md) 的“收集、配提问、取细节的新规则”一节。
- 12-06 Google Drive 那一行的小字改成“仅100位，后续支持开放”（没过 Google 审核前最多 100 个用户），飞书文档仍是“仅演示账号，即将支持开放”。打算把 Google 授权页从测试发布成正式版（未审核），让人自己授权、不用逐个加测试用户；隐私政策草稿在分支 `claude/privacy-policy`（597303b），用户说先不细化，所以还没上线，授权页也还没发布。
- 12-06 常用应用里飞书文档和 Google Drive 的小字统一成“仅演示账号，即将支持开放”：飞书只有本企业成员能授权（D031），Google Drive 只有测试用户能授权（D029）。面板从 620px 加宽到 700px，小字排一行。
- 12-06 Google Drive（D029）在正式站实测通过：用户用测试用户 ohsingjyu@gmail.com 连上 Google Drive，知新读到了 Drive 里的文件。按用户说的删掉文件选择器留下的东西：Worker 上的 `GOOGLE_API_KEY`、`GOOGLE_APP_ID`（正式站和测试站），Google Cloud 里的 API Key“知新网页 Picker”和 OAuth 客户端“知新网页”（30 天内能在“已删除凭证”里恢复）。Google Drive API 留着，Drive MCP 要用它。
- 12-06 GitHub 的“连接”合成一步（D032，分支 `claude/github-one-step`）：点“连接”先到 GitHub App 的安装页选仓库，装完 GitHub 接着授权、回到知新；这个浏览器连上过的以后直接授权。12-06 合进 main，发到正式站（PR 39，版本 9dc2afc8），线上第一次连接给安装页地址、连过的给授权地址；还没用真实账号走完。
- 12-06 常用应用接上飞书文档（D031，PR 38）：照 Notion 和 GitHub 的做法，用飞书企业自建应用授权，知新用两个 function tool 列文档（根目录最近编辑的，或按主题词搜）、读正文，不接飞书的 MCP。只有本团队成员能连，网页上那一行标着“仅演示，即将支持开放”；令牌 2 小时过期，过期请作者重连；知识库里的文档读不到。只用假的飞书测过。仓库 Secret 已有 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`，随发布存进 Worker。12-06 合并 PR 38（eafe967），GitHub Actions 发到正式站，版本 29a29c6c；线上首页 200，飞书那一行显示小字，点“连接”拿到的授权地址指向 `open.feishu.cn`、回调是正式站的。还没用真实飞书账号连过。
- 12-06 常用应用接上 GitHub（D030，PR 36）：照 Notion 的做法，用 GitHub App 授权，知新用两个 function tool 列仓库、读目录和文件，不接 GitHub 的 MCP。Notion 的授权、回调和断开改成 Notion、GitHub 共用一套。GitHub App `zhixin-zhihu` 已建（@OrsonJyu 名下），两个站的 Secret 已存。12-06 合进 main，由 GitHub Actions 发到正式站（版本 2d5c0c0a），线上点“连接”能拿到 GitHub 的授权地址；没用真的 GitHub 账号走过。步骤见 [prototype](prototype/README.md) 的“GitHub”一节。
- 12-06 Google Drive 改成完全走 MCP（D029，分支 `claude/gdrive-mcp`），取代上午的文件选择器（D028）：网页点“连接”走 Google 授权，服务端只存刷新令牌；知新 agent 经 Google 官方的 Drive MCP 服务器搜作者的云盘、读文件（Google 文档、PDF、Word 等）。Google Cloud 里启用了 Drive MCP API，加了受限权限 `drive.readonly`，新建了勾“AI 赋能的智能体”的 OAuth 客户端，ID 和密钥已存进正式站和测试站。本机用测试用户走完真实授权，直接调 Drive MCP 的列文件、搜文件、读文件都成功；还没让知新 agent 在线上真的用一次。
- 12-06 Google Cloud 配好了：项目 `zhixin-516818`（Google 账号 ohsingjyu@gmail.com，没绑付费账号），启用 Drive API 和 Picker API；授权页“知新”，外部用户，只要 `drive.file`；Web OAuth 客户端放行正式站、测试站和 `http://localhost:8787`；API Key 只放行这三个站和 `docs.google.com`，只能调 Drive 和 Picker。三个值已用 `wrangler secret put` 存进 `zhihu-demo` 和 `zhihu-demo-test`。授权页还在“测试”状态，测试用户只有 ohsingjyu@gmail.com（用户自己加的），名单外的账号授权不了；发布成正式版要先在品牌页填首页和隐私政策链接。用户要求直接发到正式站，PR 33 合进 main。
- 12-06 用户的 Cloudflare 账号（zhu.kecheng@outlook.com）接受了队友的邀请，在部署两个站的账户 Tanghao.yu.hi@gmail.com's Account（`14d2661a68811026cc841a6ab1bc5307`）里是 Workers Admin。用户本机重新 `wrangler login` 后能读到 `zhihu-demo` 和 `zhihu-demo-test` 的 Secret，可以直接 `wrangler secret put`，不用再只靠 D026 的仓库 Secret。本机 Wrangler 现在有两个账户，命令前要加 `CLOUDFLARE_ACCOUNT_ID=14d2661a68811026cc841a6ab1bc5307`。
- 12-06 常用应用接上 Google Drive（D028，分支 `claude/gdrive-picker`）：用 Google 的文件选择器挑 Google 文档或 `.md`、`.txt`，网页读出文字后走上传文件，只要 `drive.file` 权限，服务端不存 Google 的令牌。Google 那边的三个值还没配，没走过真实的选择器；本机点过按钮、载入脚本和弹授权窗口。步骤见 [prototype](prototype/README.md) 的“Google Drive”一节。
- 12-06 知新服务端 agent 按 Gemini → OpenAI-Eric → OpenAI 的顺序试模型服务，前一家报错才换下一家（D025，分支 `claude/agent-harness-tuning`）。新的两个 Key 还没配，配上前线上照旧只用 OpenAI。这两个 Key 可以存成 GitHub 仓库 Secret，Deploy 发布时存进 Worker（D026）。用户 12-06 存好了这两个仓库 Secret；同日从本分支（cff79e5）用 Actions 发到测试站（版本 fa5b230f），两个 Key 随发布存进去了，首页 200，`/api/zhihu/me` 回 `configured: true`。正式站还没有。
- 12-06 提交 12-03 写的创作者工作流调研 [creator-workflow-research.md](docs/workstreams/active/ws-topic-selection/creator-workflow-research.md)，在 [ws-topic-selection](docs/workstreams/active/ws-topic-selection/README.md) 里加了链接。
- 12-06 按 D024 调服务端 agent 的 harness（PR 25，12-06 由 GitHub Actions 发到正式站，版本 8ae52d63）：输出上限 16000（推理强度 medium 见 D023）、最多 25 轮、一轮 8 分钟、每次搜 8 句 3 个主题词、单写“先盘点再挑”的规则、工具报错告诉模型怎么办、模型请求重试 2 次。见 [ws-zhixin-agent](docs/workstreams/active/ws-zhixin-agent/README.md) 开发日志。
- 12-06 知新服务端 agent 的推理强度从 low 改成 medium，正式站和测试站一样（D023）；猜你想答不变。同晚测试站配好知乎和模型的 Secret，用真实知乎账号在测试站登录成功（借正式站回调转交）。
- 12-06 第一次从 GitHub Actions 部署：main（e164f66）发到 zhihu.tanghao.space（版本 50aa7707），线上已是上传文件最多 10 个的新版，知乎登录正常；测试站也发了一次（zhihu-demo-test，版本 8a6251d9），HTTPS 正常，还没配 Secret。仓库的两个 Cloudflare Secret 由队友在 12-06 配好（Token 90 天，到 2027-03-06）。
- 12-06 加测试站 test.zhihu.tanghao.space（D022）：没合进 main 的分支用本机 `wrangler deploy --env test` 或 Actions 手动运行发过去，和正式站分开。知乎只能登记一个回调，测试站的登录借正式站的回调转过来。见 [prototype](prototype/README.md) 的“测试站”。
- 12-06 代码以 main 为准（D021）：线上用的 PR 12 合进 main，队友的 zhixin 分支（PR 21）也一起并入；新增 `.github/workflows/deploy.yml`，main 上 `prototype/` 有改动就由 GitHub Actions 发布到 zhihu.tanghao.space，PR 只打包检查。Worker 里的密钥不动。见 [prototype](prototype/README.md) 的“部署”一节。
- 12-06 上传文件最多 10 个（原来 5 个）：网页一次最多选 10 个，服务端最多存 10 个；知新 agent 每轮最多读 10 个文件，作者自己的 AI 读接入资料的提示改成最多 10 项。
- 12-06 把 claude/project-thread-zzhzbd 的新首页（f0b38b5，含上传文件最多 10 个）部署到 demo.orsonjyu.space（orsonjyu-demo，版本 79c2d75e）。用的是临时配置：域名和 Notion 回调用本站的，模型沿用 Gemini（gemini-3.5-flash-lite），没配知乎登录，首页不用登录就能进。之前的两栏对话版是版本 7fa0ff41。
- 12-05 把线上 zhihu.tanghao.space 还原成 Figma 可编辑图层：[知新 · 线上版还原 12-05](https://www.figma.com/design/ucx5pIlAuXDLJvMHDlf1EC)，9 屏按主线和分支排版，数据全部虚构。字体用 Inter 和 Noto Sans SC，Figma 里没有苹方和 SF Pro。
- 12-05 夜 Figma 第五轮 7 条评论（D020）：回答页细节一条一点、每段能折起和忽略、能自己加一段、小标题就是文章小标题；提问卡去掉“最近回答”；“你的不同”改成渐变边框。润色先不做。
- 12-05 夜 Figma 第四轮 4 条评论（D019）：找提问的面板变窄；“你的不同”拆成几个渐变色文字的格子；回答页不再列读者评论。
- 12-05 夜 Figma 第三轮 8 条评论（D018）：进度改成图标加一句话、渐变文字调亮、“你的不同”用渐变底气泡、取细节说明精简、每个方面要 3 到 6 条细节。
- 12-05 夜按用户在 Figma 上的 42 条评论改界面（D015）：顶栏常驻、页签滚动后收进顶栏；来源入口去描边、面板盖在列表上、点外面关；整理、找提问、取细节时显示读了什么、用了多久（服务端新记一份步骤 `log`）；经历卡带来源、时间、状态；取细节做成可跳过的说明块；写的地方不再是输入框；欢迎页按“温故而知新”重做。同一晚又按 16 条评论调了时间位置、分割线、“我的那一句”的样式（最后改成渐变色文字）、断开的二次确认和回答页的写法。见 [prototype](prototype/README.md) 最后一节。
- 12-05 夜猜你想答改用模型匹配（D017）：服务端调两次 gpt-6-luna（medium），先归纳主题和问法去搜，再给提问打相关度和理由，按“相关性 > 有人在看 > 还有位置”排；出错退回关键词。两段说明在 `prototype/worker/guide.js`。
- 12-05 夜按用户意见改猜你想答（D016）：知乎用户数据每类最多 10 条；列表最多 20 个，按自己的数据凑不够才用热榜补在后面；回答找到的排在收藏找到的前面；网页显示服务端算出的具体理由，页签一直叫“猜你想答”。D014 的 4 类接口已在 12-05 20:05 上线。
- 12-05 夜按用户决定再接 4 类知乎接口（D014）：知乎搜索可按“老回答”“讨论多”筛；作者回答带点赞、评论、收藏数，按点赞排；公开收藏夹；取细节时用全网搜索提醒最近半年的变化。作者自己的 AI 也读得到他的知乎数据（网页取快照时绑定登录）。都按文档写，没实测。见 [prototype](prototype/README.md) 最后一节。
- 12-05 夜按用户第四轮反馈改（D013）：我的经历页两栏各有名字；进入回答和返回只平移页签以下；经历改成 1 到 3 个要点；提问卡上换成一排数（回答总数、读过的回答里几个讲了亲身做法、最高赞同、最近回答）；来源面板不占满一行；“放入输入框”并进“用我的经历找提问”下面的面板。同时把“经历不限工作”（D012）并进了这个分支。见 [prototype](prototype/README.md) 最后一节。
- 12-05 晚核查经历收集的规则，用户决定经历不限工作（D012）：工作和生活都算，只看是不是亲身经历、有没有分享价值；ChatGPT 改成逐月、按类别分几次回想；作者让 AI 做的文档和网页算作者的做法；同一件事最多 2 条；生活经历另外脱敏。只改了 `prototype/worker/guide.js` 的规则文字。
- 12-05 晚按用户第三轮反馈改（D011）：断开自己的 AI 和应用放在首页入口里，头像面板只留身份、清空、退出；换上各家最新的官方图标；进入回答和返回改成整页平移；经历写“为什么值得讲、能拿走什么”；回答页左边改成“已有回答讲了什么、不必再写、你的不同”，右边等细节取回来再按内容分方面。见 [prototype](prototype/README.md) 最后一节。
- 12-05 傍晚第二轮反馈那一版已由用户部署，线上页面和分支一致。部署后核对发现断开 Notion 回 500（`dropNotion` 没进线上放行名单），已修并加测试，等用户再部署一次。
- 12-05 傍晚按用户第二轮反馈改（D010）：必须登录知乎才能进首页，退出回欢迎页；列表固定叫“猜你想答”；可以断开 Notion；去掉示例数据；头像面板改成“我是谁、知新能读到什么、退出”；顶栏不垫底色。见 [prototype](prototype/README.md) 最后一节。九条反馈那一版已由用户部署。
- 12-05 下午按用户九条反馈改网页和规则（D009）：知乎上的问题一律叫“提问”；回答不换页，左边提问、右边经历拆成五个部分；光晕改成一朵混色的云；整理经历、挑提问、取细节的规则和字段重写；“继续回答”可以回原对话。见 [prototype](prototype/README.md) 最后一节。还没部署。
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

- 12-05 网页接上可选的知乎登录：欢迎页“用知乎登录 / 暂不登录”，登录后顶栏显示头像和昵称，设置面板里退出；授权和 Token 都在服务端（Worker 加一个 Durable Object），浏览器只拿 HttpOnly Cookie。没配凭证时网页和以前一样。同日部署并用真实账号联调通过（中途修了 Workers 里调用 `fetch` 的写法）。见 [prototype](prototype/README.md) 的“知乎登录”一节。
- 12-05 新首页写进 `prototype/index.html`：只剩首页和写两页；三个来源（我的 AI、常用应用、上传文件）；列表按状态在知乎热榜、猜你想答、我的经历之间换；光晕改成三团分开、跟着交互走。服务端加了上传文件、猜你想答（`/api/guess`）和连接器的两个读资料工具，登录凭证在调 agent 时绑到会话上。部署配置改到 zhihu.tanghao.space。见 [prototype](prototype/README.md) 的“首页”一节。

## 当前决定

- 选题方向：面向创作者（答主、发帖者）的 AI 创新。
- 接法：主路线是网页 + 远程 MCP 连接器（D003）；只用一个主 agent，外部知识来源由它自己的连接器读（D004）。插件面板和网页自带工具是可选的加强。
- 首页和域名：首页是“三个经历来源加列表”；接了自己的 AI 就由它整理并读 Notion 和文件，没接才用服务端 agent；提交用 zhihu.tanghao.space（D007）。
- 知新 agent：服务端自己跑 agent 做兜底，第二期打通作者的 AI；应用由知新直接接的有 Notion（D005）、Google Drive（走 Drive MCP，D029）、GitHub（GitHub App 授权，D030）、飞书文档（企业自建应用，D031）和 flomo（走 flomo 的 MCP，动态注册授权，D035）；模型走 OpenAI 兼容接口，可用 Gemini 或开源模型（D006）；zhihu.tanghao.space 上用 OpenAI 的模型，走 Responses 接口（D008）。
- 代码和部署：main 就是线上版本，合进 main 自动部署到 zhihu.tanghao.space（D021）；没合进 main 的分支发到测试站 test.zhihu.tanghao.space（D022）。
- 经历、提问、细节：先归主题再取经历，三个问题定收不收；经历和提问只加不换；配提问按 契合度 → 近期有人关注 → 角度没人讲 → 累计关注 → 回答少 排，侧重面分给不同经历，不猜由服务端把关；取细节从作者的经历出发（D029）。

完整记录在 [DECISIONS](docs/DECISIONS.md)。

## 验证

校验脚本通过；`npm test` 通过（Mock，不代表线上联调通过）。

## 限制

自动部署用的 Cloudflare Token 2027-03-06 到期，到期前要在 Cloudflare 新建一个，请队友换掉仓库 Secret `CLOUDFLARE_API_TOKEN`。

zhihu.tanghao.space 上还没配 Notion 的两个 Secret，Notion 要有一个回调在这个域名的公开集成。用登录凭证读知乎用户数据、线上的 Notion 授权和服务端 agent 都还没在这个域名上测过。

知新 agent 读不懂 Notion 里的图片，只看到图片说明和链接；第一期不做，见 [ws-zhixin-agent](docs/workstreams/active/ws-zhixin-agent/README.md) 的“限制”。

## 下一步

- **待办，12-07 和 Sam 讨论要不要做**：让所有 Google 账号都能用 Google Drive（D029）。要申请 Google 的受限权限审核，几周起步，赶不上 12-07 提交和 12-19 决赛：① 在 zhihu.tanghao.space 加首页和隐私政策页（写明 Drive 内容会交给模型服务整理、24 小时后删除）；② 队友在 `tanghao.space` 的 DNS 里加 Google Search Console 给的 TXT 记录，证明域名归我们；③ 在 Google Auth Platform 的品牌页填首页、隐私政策地址和授权域名；④ 写 `drive.readonly` 的用途说明；⑤ 录一段授权和使用的演示视频，传 YouTube 设为不公开；⑥ 通过后还要找 Google 认可的机构做安全评估（CASA），每年一次，一般收费。不申请的话一直是测试模式：最多 100 个测试用户，授权 7 天过期。
- 建队并把队友拉进来（单人参赛也要建队），见 [ws-submission](docs/workstreams/active/ws-submission/README.md)。
- 在 zhihu.tanghao.space 配 Notion 的两个 Secret（存进去就生效，不用重新部署），步骤见 [prototype](prototype/README.md) 的“部署”。
- 用真实登录看 `/api/guess` 的 `probe`，实测创作列表、关注、收藏；线上测 Notion 授权、服务端 agent 和“用我的经历答”。
- 准备给评委的知乎测试账号（绑手机号、实名），补测拒绝授权和 Token 过期，见 [ws-oauth](docs/workstreams/active/ws-oauth/README.md)。
- 评审原型；给服务端配上知乎凭证，实测实时找题和接口参数；在 Claude 桌面应用里实测自定义连接器和预填对话链接；给 Claude Code / Codex 做读本机对话记录的技能。
- 在创作者方向下选定功能、Demo 领域和赛道；然后写产品说明计划书。

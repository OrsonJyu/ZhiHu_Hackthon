# 决定记录

本文件只追加。决定被取代时保留原条目，并在状态里标注"被 D0xx 取代"。

| ID | 日期 | 状态 | 内容、影响与来源 |
| --- | --- | --- | --- |
| D001 | 2026-11-22 | 已确认 | 仓库按项目记忆规范组织。 |
| D002 | 2026-11-22 | 已确认 | 选题方向定为**面向创作者（答主、发帖者）的 AI 创新**。读者端想法（I1 知识地图、D2、D4、D5、D9）不再作为主体。具体做哪些功能、Demo 领域和赛道还没定。来源：用户在选题讨论中确认，见 [ws-topic-selection](workstreams/active/ws-topic-selection/README.md)。 |
| D003 | 2026-12-02 | 已确认 | 作者的 AI 和 Demo 之间的接法，主路线定为**网页 + 远程 MCP 连接器**。理由：这是各家 AI 工具支持最广的接法；12-01 实测，本机安装的插件只在 Codex 对话里能用，Work 对话接不上它的连接器；12-02 查证，网页自带工具（WebMCP）目前只有 ChatGPT 桌面应用能调用。插件的对话旁面板和网页自带工具留在仓库里作为可选的加强，不在主路线上。来源：用户 12-02 在讨论中确认，实测记录见 [prototype/README.md](../prototype/README.md)。 |
| D004 | 2026-12-04 | 已确认；“兜底层不再推进”“知乎自己的数据不作为来源”两条被 D005 取代 | 全程只用作者自己的**一个主 agent**（ChatGPT · Codex）。网页首页先“连接你的 AI”，第二步选平时沉淀知识的应用（flomo、Notion、飞书文档、Google Drive、GitHub）。网页不直接接这些应用：由作者的 agent 用它自己已接入的连接器去读，网页只把选择存到服务端，agent 调 `start_topic_search` 时规则里实时拼上说明，agent 用 `apps_read`、`apps_missing` 回报。知乎自己的数据不作为来源选项，“用知乎登录”放在角落。去掉首页的“自己写一句”和热榜；12-03 的兜底层点子箱方向不再推进。来源：用户 12-04 和队友讨论后确认，实现见 [prototype/README.md](../prototype/README.md) 的“知识来源”一节。 |
| D005 | 2026-12-05 | 已确认；“用 OpenAI 模型”被 D006 取代 | 知新在服务端自己跑一个 agent（OpenAI Agents SDK，用 OpenAI 模型和我们的 API Key），分两期。**第一期做兜底**：作者在网页上直接和知新对话，知新 agent 读作者授权的 Notion 和作者在知乎上的数据，整理经验卡、匹配选题，后面复用现有的经验、选题、写作页。**第二期打通作者的 AI**：连接器加一个取卡工具（暂名 `get_zhixin_cards`），Codex 等调它取知新已整理好的经验卡和知乎数据，再按原流程合并、匹配，两个 agent 不直接对话。**知识来源这一版只接 Notion**，由知新拿作者的授权直接读；flomo、飞书文档、Google Drive、GitHub 仍按 D004 由作者的 agent 读。知乎数据分用途：作者自己的回答可作经验来源，也用来避开已答过的题；收藏、关注只代表兴趣，只用于匹配。费用设上限：每个会话同时只跑一次、限制最大轮数、每日总次数有上限；不替作者发布内容。取代 D004 里“兜底层不再推进”“知乎自己的数据不作为来源选项”两条，D004 其余不变。来源：用户 12-05 确认，讨论见 [ws-zhixin-agent](workstreams/active/ws-zhixin-agent/README.md)。 |
| D006 | 2026-12-05 | 已确认 | 知新 agent 的模型不限 OpenAI，可以用 Gemini 或开源模型。模型统一走 **OpenAI 兼容的 Chat Completions 接口**（Agents SDK 的 `OpenAIChatCompletionsModel`），接口地址、模型名、Key 三项配置，换家只改配置。工具不用 `hostedMcpTool` 回连我们自己的 `/mcp`，改成 Worker 里的 function tool，直接读写会话数据，复用现有的校验和规则文字。理由：用户手上是 Gemini 的 Key，也可能换开源模型；`hostedMcpTool` 只有 OpenAI 自家模型能用；function tool 不依赖公网回连，本机能测，测试能换成假的。D005 其余不变。来源：用户 12-05 确认，见 [ws-zhixin-agent](workstreams/active/ws-zhixin-agent/README.md)。 |
| D007 | 2026-12-05 | 已确认 | 首页改成用户 Figma 草稿的框架：一行**三个经历来源**（我的 AI、常用应用、上传文件）加下面的列表，队友做的服务端 agent 和 Notion 接入并进这个框架，不再有单独的对话页。作者接了自己的 AI 时由它整理，网页上授权的 Notion 和上传的文件通过连接器交给它；没接时才用服务端 agent。最终提交用 **zhihu.tanghao.space**，知乎登录和 Notion 的回调都登记在这个域名。光晕要自然、不连成一片、跟着交互有视觉焦点、保持模糊。D004 里“网页不直接接这些应用”不再适用于 Notion。来源：用户 12-05 在项目讨论中确认，实现见 [prototype](../prototype/README.md) 的“首页”一节。 |

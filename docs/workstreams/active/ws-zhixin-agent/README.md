---
id: ws-zhixin-agent
type: workstream
status: active
aliases: [知新 agent, 兜底层, Agents SDK, agent sdk, 知新打通 Codex, orsonjyu/zhixin-to-codex, fallback agent]
related: [D004, D005, D006, D007, D008, D029, D030, D032, ws-topic-selection, ws-oauth]
---

# 知新 Agent：用 Agents SDK 做兜底，并和作者的 Codex 打通

更新：2026-12-06。分支：`orsonjyu/zhixin-to-codex`（从 `orsonjyu/demo-deploy` 的 ce4a95c 分出）。

## 目标

试一下“agent + API”的实际情况：知新在服务端自己跑一个 agent（OpenAI Agents SDK），可行的话做成两种用法。

- **兜底**：作者没有常用的 AI 时，网页上接入的应用数据直接交给知新 agent；知新同时读作者在知乎上的回答，作者在网页上直接和知新对话。
- **打通**：作者接了自己的 AI（比如 Codex）时，知新 agent 先根据接入的应用整理经验卡发给 Codex；Codex 把最近的对话和这些经验卡合并（和现在的 skill 流程一样），再结合知新发来的作者知乎回答、收藏、关注去匹配题，后面的路径和原来一样。

这个方向重新打开了 [D004](../../../DECISIONS.md) 里“兜底层不再推进”“知乎自己的数据不作为来源”两条。用户 12-05 确认，记为 [D005](../../../DECISIONS.md)。

## 用户的设想（2026-12-05）

用户原话要点：

1. 用户点上面的 MCP（知识来源）时，接入的数据进知新 agent；知新也读用户自己在知乎上的回答；直接对话就是兜底层。
2. 用户选了接入自己的 AI（比如 Codex），就让 Codex 和知新 agent 打通：知新根据接入的数据整理经验卡发给 Codex，Codex 整理最近的对话记录并和知新的经验卡合并，再加上知新发来的知乎回答、收藏、关注，匹配相关问题，后续流程不变。

## 讨论结论（12-05 确认，见 D005）

方向可行，两种模式能说清楚。动手前定下的四点：

1. **应用授权从作者的 AI 搬到知新。** 现在是作者的 agent 用它自己的连接器读 Notion 等应用，网页只存选择（D004）。新设想里知新 agent 直接读，就要替每个作者拿每个应用的授权并负责保管。
   - Notion 有官方远程 MCP，最顺；
   - GitHub、Google Drive、飞书要各自注册应用、走授权；
   - flomo 能否接入未核实。

   这一版只接 Notion。
2. **“打通”不需要两个 agent 互相对话。** 连接器加一个工具（暂名 `get_zhixin_cards`），Codex 调它取知新 agent 已整理好的经验卡和知乎数据，再按原流程合并、匹配。知新 agent 一次要跑一两分钟，作者选好来源后就提前跑，Codex 来取时直接返回。
3. **知乎数据分用途。**
   - 自己的回答：可作经验来源，也用来避开已答过的题，以后“补进旧回答”也要用；
   - 收藏、关注：只代表兴趣，不算经验，只用于匹配。

   开放接口只给标题和摘要，拿不到全文（见 `prototype/worker/zhihu.js`）；要用 12-05 领到的知乎登录凭证。
4. **费用。** 原来知新不调模型；现在两种模式都用我们的 API Key 跑知新 agent，要设上限。

## 分期

- **第一期（本分支）**：知新 agent 跑起来，接知乎数据和 Notion，网页上直接对话，跑通兜底。
- **第二期**：连接器加 `get_zhixin_cards`，打通 Codex。

## 实现要点（第一期草案）

- **配置**：`prototype/wrangler.jsonc` 加 `"compatibility_flags": ["nodejs_compat"]`（Agents SDK JS 版对 Workers 的支持是实验性的）。`prototype/` 新建 `package.json`，装 `@openai/agents`、`zod`。模型接口地址 `MODEL_BASE_URL` 和模型名 `MODEL_NAME` 放 `vars`，`MODEL_API_KEY` 用 `npx wrangler secret put`，不进 Git（D006）。
- **Agent**：新建 `prototype/worker/agent.js`。指令沿用 `GUIDE`，“回顾对话”改成“根据素材整理经验”。模型用 `OpenAIChatCompletionsModel` 接任意 OpenAI 兼容接口，关掉 SDK 的 tracing。工具是 Worker 里的 function tool，直接读写 `SessionStore`，复用 `store.js` 的校验和 `guide.js` 的规则文字，经验卡、选题、写作页全部复用（D006，原先的 `hostedMcpTool` 方案作废）。
- **运行位置**：放在 `Session` Durable Object 里跑（一次一两分钟，普通请求撑不住）。新增 `POST /api/s/<token>/agent`，立刻返回，进度靠网页已有的轮询。
- **防滥用**：每个会话同时只跑一次；限制最大轮数；设每日总次数上限。不替作者发布内容。
- **测试**：把 agent 运行换成假的，测新路由状态；再用 `npx wrangler dev` 和真实 Key 跑一次。
- **先验证**：用 Gemini 或开源模型在 Workers 里跑一个带 function tool 的最小例子。

## Agents SDK 能否接别的 API

- **调别的接口当工具**：可以。function tool 能把任意 HTTP 接口包成工具，知乎开放接口就这样接。
- **换别家模型**：可以。兼容 OpenAI 格式的模型改接口地址即可；Claude 等其他家通过 `@openai/agents-extensions` 的 AI SDK 适配器接入。
- **限制**：`hostedMcpTool` 只在用 OpenAI 自家模型时可用。D006 定为不用它，工具全部是 function tool，Gemini 和开源模型走 Chat Completions。

参考：[OpenAI Agents SDK JS · MCP](https://openai.github.io/openai-agents-js/guides/mcp)、[hostedMcpTool](https://openai.github.io/openai-agents-js/openai/agents/functions/hostedmcptool/)、[README（Workers 实验性，需 nodejs_compat）](https://cdn.jsdelivr.net/gh/openai/openai-agents-js@main/README.md)。

## 限制

- **Notion 里的图片读不懂。** `prototype/worker/notion.js` 把页面读成 Markdown，图片只剩 `![说明](链接)`；Chat Completions 的工具结果也只能是文字。所以模型只看到图片说明和链接，看不到截图、图表、白板照片的内容。用户 12-05 决定第一期不做。以后要做：Worker 下载图片（Notion 的图片链接一小时后失效），作为图片消息交给能看图的模型，或先单独调一次模型把图转成文字说明；费用和耗时都会增加。

## 分工

第 2–7 步（后端、网页、测试）交给 Codex，12-05 已派出；Claude 做第 1 步、写决定、验收。

## 第一期任务

按顺序做，前一步不通就停下来回报。

1. **最小例子**：Agents SDK 在 Workers 里用 OpenAI 兼容接口接 Gemini 或开源模型，调一个 function tool。12-05 用户用真实 Gemini Key 跑通，见开发日志。
2. **配置**：按上面“实现要点”加 `nodejs_compat`、`prototype/package.json`、`OPENAI_API_KEY` 和模型名。
3. **Notion 授权**：知新注册 Notion 公开集成，作者在网页上点“连接 Notion”走 OAuth，令牌存在本会话的 `Session` 里，24 小时随会话清掉，不进日志。读取用 function tool 包 Notion REST API（搜索最近编辑的页面、读页面正文），只读。这样不绑定 `hostedMcpTool`，测试时能换成假的。Notion 官方远程 MCP 要另走一套 MCP 授权，第一期不用。
4. **知乎数据**：用 12-05 领到的知乎登录凭证，在 Worker 里取作者的回答、收藏、关注（只有标题和摘要），用 function tool 交给 agent。接口和字段参照 `server/zhihu/user-data.js`。
5. **Agent 和路由**：`prototype/worker/agent.js`、`POST /api/s/<token>/agent`、防滥用，同“实现要点”。
6. **网页**：对话框、“连接 Notion”、运行状态；经验、选题、写作页不改。
7. **测试和验收**：假 agent、假 Notion、假知乎跑通新路由；再用真实 Key、一个测试用 Notion 工作区和测试知乎账号跑一次全程。演示数据不用真实用户数据。

素材交给 agent 的约定：Notion 页面和知乎回答进经验时，出处（`sources[].ref`）写“Notion：页面标题”“知乎回答：问题标题”；经验卡的 `apps_read` 写 `Notion`、`知乎`，`tool` 写 `知新`，网页沿用现在的“已读取”一行。

## 开发日志

- 2026-12-05：建分支 `orsonjyu/zhixin-to-codex`，记录用户设想和讨论结论；未改代码。
- 2026-12-05：用户确认四点，只接 Notion，追加 D005，开始第一期。
- 2026-12-05：第一期第 1 步本机验证（scratchpad 里的临时项目，不进仓库）：`@openai/agents@0.23.1` 加 `nodejs_compat`，`wrangler deploy --dry-run` 打包通过，gzip 后 930 KiB（Workers 免费版上限 3 MB）；`wrangler dev` 里用假 Key 跑带 `hostedMcpTool` 的 agent，请求发到了 OpenAI，返回 `401 Incorrect API key provided`，说明 SDK 在 workerd 里能启动、能组请求。真实 Key 和 OpenAI 回连我们连接器这一段还没验证；回连要用公网地址，本机 `wrangler dev` 不行，要先部署。
- 2026-12-05：第 2–7 步派给 Codex。用户手上是 Gemini 的 Key，也可能换开源模型，定 D006：模型走 OpenAI 兼容的 Chat Completions，工具改成 function tool，不用 `hostedMcpTool`；已通知 Codex。最小例子改成 Gemini 加一个 function tool，用假 Key 在 `wrangler dev` 里跑，请求到了 Gemini，返回 `400 Please pass a valid API key`。等用户用真实 Key 跑。
- 2026-12-05：第 1 步跑通。用户用自己的 Gemini Key 在本机 `wrangler dev` 跑最小例子：`gemini-2.5-flash` 已对新用户下线（404），改用 `gemini-3.5-flash-lite` 后，模型按指令调用了 function tool，参数合法，返回 `{"tool_got":["将周报改为异步文档以减少会议","使用Notion数据库管理需求"],"output":"我已经为您记录下了这两条宝贵的经验。"}`。已告诉 Codex 默认模型名用 `gemini-3.5-flash-lite`。
- 2026-12-05：完成第一期第 2–7 步的实现及模拟验收。采用 D006 的 Chat Completions 和 Worker 函数工具，默认 Gemini。网页新增「直接和知新对话」、Notion 授权和运行状态。`npm test` 通过 51 项，Wrangler dry-run 体积为 5,894.04 KiB（gzip 1,030.57 KiB）。用本地 workerd 和假模型验证了 202 排队、写入经验卡、第 10 轮后停止及网页轮询。真实模型的整套原型验收、Notion 公开集成注册、知乎凭证和与作者登录服务的绑定待完成。
- 2026-12-05：Codex 完成第 2–7 步（87406ba、3b3d534），Claude 验收：`npm test` 51 项通过，仓库里没有密钥，Notion 令牌只存在服务端、网页只拿到是否已连接。Notion 图片读不懂，用户决定第一期不做，写进“限制”。
- 2026-12-05：用户在本机 `wrangler dev` 用真实 Gemini Key（`gemini-3.5-flash-lite`）走网页「直接和知新对话」，输入虚构经历，经验卡出现在经验页。未配知乎凭证，找题没测；Notion 要部署后测。
- 2026-12-05：本机 `wrangler dev` 配上知乎 Access Secret 后跑完“说经历、经验卡、找题、配题”：`gemini-3.5-flash-lite` 把一段虚构的周报经历整理成 1 条经验，实时找到 4 道候选题，配上 1 道（“在职场怎样优化工作流程、减少拖延?”），回复“题已经在网页上了”。链路通了；但只配上 1 道题，经验也合成了一条，模型偏弱，配题质量要在完整验收时再看，必要时换更强的模型。
- 2026-12-05：注册 Notion OAuth 连接（Developer connections → OAuth，回调 `https://demo.orsonjyu.space/api/notion/callback`），线上配好 `MODEL_API_KEY`、`NOTION_CLIENT_ID`、`NOTION_CLIENT_SECRET`、`ZHIHU_ACCESS_SECRET`。用户确认后从本分支 4df51f5 部署到 demo.orsonjyu.space（版本 f3fc77db）。冒烟检查：首页 200、连接器 7 个工具、页面有“直接和知新对话”“连接 Notion”，`/api/s/<token>/notion` 返回带正确 client_id 和回调的 Notion 授权地址。浏览器里的 Notion 授权和回顾还没测。
- 2026-12-05：线上 Notion 授权一直回 `notion-error`。加日志后 `wrangler tail` 看到 `Invalid redirect value. Use "follow" or "manual"`：`notion.js` 的 `fetch` 用了 `redirect: "error"`，Node 支持、Workers 默认不支持，所以 `npm test` 抓不到。改成 `"manual"`（同样不跟随跳转，3xx 按失败处理），换令牌失败时日志记状态码和错误码（d40a39d、e9180f0）。重新部署后用户在浏览器里连接 Notion 成功。教训：改 Worker 代码后，部署前用 `wrangler dev` 走一遍真实请求。
- 2026-12-05：线上第一次回顾 Notion 时，`gemini-3.5-flash-lite` 没调 Notion 工具，说“Notion 没有开启”，还编了一条出处为“知新对话 2026-03-29”的 AI 编程经验（作者只发了一句指令）。修复（9536e3a）：指令里写明本次已连接的来源；`submit_experience_card` 前在服务端核对，每条经验至少要有一个出处是本次实际读到的 Notion 页面、知乎回答，或作者 40 字以上的自述，否则退回给模型。重新部署后用户再测：读到 Notion 页面 Book Database，整理出“使用 Notion 建立个人书库与阅读管理系统”，出处“Notion · 12 月 4 日”，配上 3 道题，经验页顶上显示“已读取：知新对话 · Notion”。第一期兜底在线上跑通（知乎登录除外）。
- 2026-12-05：Fable 按用户要求把对话页改成两栏（左边知识来源，Notion 可连接、其余标“即将支持”；右边对话，连上 Notion 后主按钮改为“按 Notion 和我的输入整理经验卡”，输入可不填），e95e48d。用户确认后部署（版本 7fa0ff41）。
- 2026-12-05：Fable 按 D007 把 agent 和 Notion 接入并进新首页（分支 claude/project-thread-zzhzbd，未部署）：对话页去掉，Notion 授权回来或文件传完且没接自己的 AI 时网页自动发起；agent 多两个工具读上传的文件；连接器多 `list_connected_sources`、`read_connected_source`，作者自己的 AI 也能读 Notion 和文件；调 agent 时把知乎登录凭证绑到会话。`wrangler.jsonc` 改到 zhihu.tanghao.space，Notion 回调要在集成里改登记。`npm test` 76 项通过；本机没配模型 Key，agent 实跑和 Notion 授权没测。
- 2026-12-05：新首页部署到 zhihu.tanghao.space（版本 be2cfca8，用户在 Mac mini 终端里跑的部署）。用户要用 OpenAI 的 API（D008）：`runAgent` 按 `MODEL_API` 选 Responses 或 Chat Completions，推理强度和输出上限也改成配置；运行失败时往日志写一行状态码和报错。用假的模型服务测过两种接法的请求格式，没用真实 OpenAI Key 跑过。
- 2026-12-05：用户配好 OpenAI 的 `MODEL_API_KEY` 并部署（版本 1a9d8d35，`gpt-6.2-sol`，Responses 接口，推理强度 low）。线上用临时会话实跑两次，日志都没有报错。第一次的测试文件开头写着“示例，虚构”，agent 13 秒读完后拒绝把它当亲历，没出经历卡。第二次去掉这几个字，30 秒出 3 条经历（出处都是上传的文件），从 19 道候选题里配上 3 道。Notion 还没配。
- 2026-12-05：Fable 按用户九条反馈改（D009，分支 claude/project-thread-zzhzbd，未部署）。规则：整理经历分两遍、挑提问先过门槛再排序、取细节按五个部分；`submit_topic_matches` 多 `about`、`fit`，`submit_writing_details` 多 `part`、`details`，`submit_experience_card` 多可选的 `thread_id`。网页：回答不换页，选了提问且经历是知新整理的就自动跑一次取细节（`kind: "writing"`）。`npm test` 78 项通过；新规则没在真实模型上跑过。
- 2026-12-05：Fable 按用户第三轮反馈改（D011，分支 claude/project-thread-zzhzbd）。规则：经历卡多 `worth`、`points`，要求大白话、不交代经过；`submit_topic_matches` 和 `submit_writing_details` 多 `covered`、`avoid`、`angle`；取细节时不再按五个固定部分，由 AI 定 2 到 5 个方面；`get_writing_task` 多给 `existing_answers`。连接器可以在网页上断开和重新连接（断开后工具调用一律被拒绝）。上一版部署后发现断开 Notion 回 500（方法没进线上放行名单），已修并加了对名单的测试。新规则还没在真实 ChatGPT 里跑过。
- 2026-12-05：Fable 按用户第四轮反馈改（D013，分支 claude/project-thread-zzhzbd，并入了 D012）。规则：经历卡的 `points` 改成 1 到 3 条必填（第一条说为什么值得讲），`worth` 从工具定义里去掉，服务端仍收旧卡。`find_zhihu_questions` 的结果多带 `top_votes`（搜到的回答里最高的赞同数）和 `last_answer`（最近一条回答的月份），配好的提问带 `votes`、`last` 给网页。本机没有知乎凭证，这两项按 CLI 实测记下的字段名（`VoteUpCount`、`CreateTime`）写，线上取不到就不显示，部署后要看一眼。
- 2026-12-06：用户觉得服务端 agent 单独筛选素材的效果远不如 Codex 经连接器跑。Claude 读代码对比两条路：服务端推理强度 low、最多 10 轮（完整流程串着走不止 10 轮，超了 SDK 抛 MaxTurnsExceeded，网页只显示“这一轮没有完成”）、每次只搜 3 句、规则缺了“先盘点再挑”那一节、工具出错只回“工具暂时不可用”、模型请求不重试；Codex 还读得到本机几个月的对话，服务端读不到。按 D024 改（分支 `claude/agent-harness-tuning`；推理强度 medium 另一个会话已按 D023 合进 main）：配置、轮数和时限、搜索上限、`MATERIAL_PICK`、报错和重试；运行失败时日志记错误类型。`npm test` 106 项通过（新加 1 项测搜索上限和报错）；没用真实模型跑过。同日用 GitHub Actions 发到测试站（PR 25，版本 cfb2d2b9），首页 200；测试站 `/api/zhihu/me` 回 `configured: false`，Secret 还没配，登录不了、agent 也跑不了。
- 2026-12-06：用户说自己用正式站、Sam 用测试站，要直接上正式站（D024）。把 main 合进分支：推理强度两边都是 medium，输出上限按 D024 用 16000；合并 PR 25（51a5ad8）后由 GitHub Actions 发到正式站（版本 8ae52d63），首页 200、知乎登录已配置。还没用真实素材跑过新的 agent。
- 2026-12-06：用户要知新先用 Gemini，再用 OpenAI-Eric，最后用原来的 OpenAI（D025，分支 `claude/agent-harness-tuning`）。`runAgent` 按 `MODEL2` → `MODEL3` → `MODEL` 试，只在 openai 包抛 `APIError` 时换下一家。超时取消也抛 `APIError`（`APIUserAbortError`），所以另外判断 `signal.aborted`，不让它换家。没选 SDK 里每轮换模型的做法：Gemini 3 要求历史里的函数调用带 thought signature，半路换家，历史格式容易对不上。用户问 OpenAI-Eric 能不能设 20 美元上限：建议在 OpenAI 平台上给 Eric 单开一个项目，在 Limits 里设 20 美元并打开 Enforce a hard limit，再用这个项目建 `MODEL3_API_KEY`。用完后接口返回 429 `project_spend_limit_exceeded`，代码会换到 OpenAI。代码里不记账。OpenAI 文档说上限不是即时生效，可能略超。`npm test` 107 项通过（新加 1 项测换家顺序、跳过没配的、超时不换）；Gemini 和 Eric 的 Key 还没配，没用真实模型跑过。
- 2026-12-06：用户手边 Mac 上的 Wrangler 登录的是用户自己的 Cloudflare 账户，那里没有 `zhihu-demo`，存不了 Secret。按 D026，Deploy 发布时把仓库 Secret 里的 `MODEL2_API_KEY`、`MODEL3_API_KEY` 用 `--secrets-file` 随代码一起存进 Worker。用 `jq` 只把配了的写成 JSON（JSON 不会展开 `$`），发布完删掉文件，步骤摘要里只写名字。本机 `wrangler deploy --dry-run --secrets-file` 用空文件和带一个 Key 的文件都能通过，坏文件会报错；还没在 GitHub Actions 上实际跑过。
- 2026-12-06：用户把两个 Key 存进 GitHub 仓库 Secret 后，从本分支（cff79e5）手动运行 Deploy，目标选 test（[run 47551421433](https://github.com/OrsonJyu/ZhiHu_Hackthon/actions/runs/47551421433)），各步都成功。Wrangler 的输出里列出了 `MODEL2_API_KEY`、`MODEL3_API_KEY`，值显示为 `(hidden)`，版本 fa5b230f。测试站首页 200，`/api/zhihu/me` 回 `configured: true`。没跑知新，Gemini 和 Eric 的 Key 能不能真正调通还没验证。
- 2026-12-06：用户问还能接哪些第三方应用。Claude 比较了 Google Drive、GitHub、飞书文档、flomo：读整个云盘要 Google 安全审核，国内打不开 Google 授权页；建议用文件选择器加 `drive.file`。用户说先考虑没接自己的 AI 的情况，人在美国，海外要做（D028）。实现（分支 `claude/gdrive-picker`）：网页用 Google Identity Services 拿令牌、Picker 挑文件，Google 文档导出成 Markdown，交给原来的 `upload()`；服务端只加 `GET /api/google`；三个值和 D026 一样能随发布存进 Worker。`npm test` 108 项通过（新加 1 项）；本机 `wrangler dev` 里点过：没配时提示尚未配置，配假值时脚本载入、授权窗口弹出（`invalid_client`），关窗不报错。没用真的 Google 凭证走过选择器和读文件。
- 2026-12-06：用户问 Google Drive 是不是只能读 md、有没有 MCP。查到 Google 官方的 Drive MCP 服务器，能自己搜、读 PDF 和 Word，但要受限权限 `drive.readonly`。用户选“完全 MCP”（D029），审核相关的事记为待办，12-07 和 Sam 讨论。实现（分支 `claude/gdrive-mcp`）：新增 `worker/gdrive.js`（授权、换令牌、作废、调 MCP 的 `tools/call`，JSON 和 SSE 两种回包都认），会话里只存刷新令牌，agent 加三个 Drive 工具，网页 Google Drive 那格改成“连接”和“断开”，删掉文件选择器。Google Cloud：启用 Drive MCP API，加 `drive.readonly`，新建勾“AI 赋能的智能体”的 OAuth 客户端（Google 要求），回调登记三处。本机 `wrangler dev` 要加 `--local-upstream localhost:8787`，否则请求地址变成正式域名、回调对不上。用户用测试用户在本机走完授权后，Claude 用存下的刷新令牌直接调 Drive MCP：列 8 个文件、搜文件、错误语法回报错、读 HTML（3.8 万字）和 Word（6.6 万字）都成功。`npm test` 108 项通过（把文件选择器那项换成 Drive MCP 那项）。还没让知新 agent 在线上真的用一次。
- 2026-12-06：PR 37 合进 main（1da55d7）后由 GitHub Actions 发到正式站，用户用测试用户连上 Google Drive，知新读到了 Drive 里的文件。用户说旧的不用了：删掉两个 Worker 上的 `GOOGLE_API_KEY`、`GOOGLE_APP_ID`，Google Cloud 里的 API Key 和“知新网页”客户端。删客户端时在“凭证”页删了两次都没生效（删除请求还在跑时刷新了页面），改在 Google Auth Platform 的“客户端”页删、等对话框自己关掉才成。
- 2026-12-06：用户问怎么把 GitHub 的 MCP 加到知新。Claude 看了 Agents SDK：Worker 里的 `MCPServerStreamableHttp` 是在我们这边连 MCP，Gemini 也能用，和 D006 不让用的 `hostedMcpTool` 不同；但 MCP 的工具不经过 `agentTools()` 里的 `define()`，40 次上限、出处核对、`apps_read`、报错处理都管不到。建议照 Notion 自己接 GitHub 接口，授权用 GitHub App（Contents 只读），不用要 `repo` 权限的 OAuth App。用户选这条路，要求先写决定（D030；用户说 D027，main 上 D027–D029 已被占用）。查 GitHub 文档：用户令牌 8 小时过期；App 只能读装了它的账号；能登记 10 个回调；作废令牌用 `DELETE /applications/{client_id}/token` 加 Basic 认证；安装地址带 `state` 时，装完后的 OAuth 回调会不会带回来，文档没写，所以“连接”走普通授权地址，没装 App 时由知新在对话里给安装地址。实现（分支 `claude/github-source`）：新加 `worker/github.js`；`store.js` 的 `beginNotion` 等四个方法改成 `beginAuth(app, …)` 等，Notion 存储的键不变；`app.js` 的授权、回调、断开改成按应用走同一段；网页上 GitHub 和 Notion 一样有“连接”和“断开”。GitHub 仓库 Secret 的名字不能用 `GITHUB_` 开头，所以 `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET` 不走 D026 那条路，用 `wrangler secret put`。`npm test` 109 项通过（新加 1 项：授权、只读列出的仓库、带 `..` 的路径不发请求、过期提示、出处核对、断开时作废）；本机 `wrangler deploy --dry-run` 能打包；`wrangler dev` 里没配时点连接提示尚未配置、别的站发来的被拒；在 Orca 的浏览器里把快照改成已连接，看过入口、已连接和断开。没建 GitHub App，没用真的 GitHub 走过。
- 2026-12-06：用户按说明建好 GitHub App `zhixin-zhihu`（在 @OrsonJyu 名下）。新界面把 Callback URL 叫 Redirect URI，每个地址多一个“Allow wildcard matching”，不勾。建好后 GitHub 提示先生成 private key 才能安装 App；我们只用作者授权的令牌，用不到它，生成后不进仓库、不存进 Worker。`GITHUB_APP_SLUG` 填成 `zhixin-zhihu`，README 的步骤跟着改。
- 2026-12-06：用户第一次在仓库根目录运行 `wrangler secret put`，没有配置文件，报 `Required Worker name missing`。进到 `prototype` 再运行时，Claude 给的命令漏了 `CLOUDFLARE_ACCOUNT_ID`（PROJECT_STATUS 写过本机有两个账户），Wrangler 用了 `node_modules/.cache/wrangler/wrangler-account.json` 缓存的用户自己的账户，那里没有 `zhihu-demo`，问要不要新建，用户答 yes：在用户自己的账户里新建了一个空的 `zhihu-demo`，`GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET` 存进了它。用 `wrangler secret list` 核对：部署两个站的账户里两个站都还没有 GitHub 的 Secret；测试站没动。删了这个工作区里的账户缓存，README 的步骤补上先 `export CLOUDFLARE_ACCOUNT_ID`。
- 2026-12-06：用户重新指定账户存好 Secret，`wrangler secret list` 核对正式站和测试站都有 `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`。用户同意后，删掉了用户自己账户里误建的空 `zhihu-demo`（删前核对只有这两个 Secret、两个自动生成的版本，没有代码；删后正式站的 14 个 Secret 都在）。发测试站被本机的权限规则拦下，用户改成直接发正式站。合并前 main 多了 PR 37（Google Drive 完全走 MCP），也用了 D029，所以 GitHub 这条改成 D030。PR 37 的 Google 授权照 Notion 复制了一套（`beginGoogle` 等，令牌键是 `googleRefreshToken`，回到网页时带 `gdrive-ok`），合并时没动它，只把它用的 `NOTION_STATE_MS` 换成 `AUTH_STATE_MS`；网页上三家用一张表 `AUTHED`（图标 id → 服务端接口名）。PR 37 是在 function tool 里转调 Drive MCP，所以 D030 不接 MCP 的理由改成：用 SDK 的 `mcpServers` 时工具不经过 `agentTools()`，在 function tool 里转调也行，但 GitHub 只要两个 REST 接口，直接调更简单。
- 2026-12-06：PR 36 的检查（check、test、Build check）都通过后合进 main（93dc3a5），Deploy 发到正式站，版本 2d5c0c0a。线上首页 200；新建一个会话点 GitHub 的“连接”，返回 `github.com/login/oauth/authorize`，Client ID 是 `zhixin-zhihu` 的，回调是正式站的。还没用真实 GitHub 账号装 App、授权、让知新读。
- 2026-12-06：用户问飞书文档能不能用 MCP 加进来。Claude 先以为是给本机 Claude Code 装，介绍了官方的 lark-openapi-mcp（`@larksuiteoapi/lark-mcp` 0.5.1，只能本机 stdio 跑）；用户说是给知新装，问是不是照 Notion 走。Claude 读了 Notion 和 GitHub（PR 36）的接法，答是：Worker 里跑不了 stdio 的 MCP，照 GitHub 那套通用授权接。提醒两点：飞书自建应用只有本企业成员能授权（评委连不上），用户令牌 2 小时过期。用户接受，开始在飞书开放平台建应用（发来的“回调配置”“对外共享”两页都不用配）。实现（分支 `claude/feishu-source`，从 `claude/github-source` 拉出，要等 PR 36 合了再合）：`worker/feishu.js` 照 lark-mcp 的授权和换令牌地址写，列文档用云空间根目录清单和飞书搜索，读正文用 `raw_content`；`AUTH_APPS` 加 `feishu`，知新多 `feishu_docs`、`feishu_read_doc` 两个工具；Deploy 随发布存 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`。接口字段和权限名对照飞书开放平台文档核对。`npm test` 110 项全过，`wrangler deploy --dry-run` 打包通过（D031）。
- 2026-12-06：用户要上正式站。PR 36 和 PR 37 已先合进 main（GitHub 改成 D030），飞书顺延成 D031。把 main 合进 `claude/feishu-source`：冲突的文件都用 main 的版本，再把飞书的改动重新加上（`AUTHED` 在 main 上改成了“图标 id → 接口名”，加 `feishu: "feishu"`）。网页上飞书那一行加小字“仅演示，即将支持开放”，因为自建应用只有本团队能授权。`npm test` 110 项全过。
- 2026-12-06：PR 38 的检查（check、test、Build check）都通过后合进 main（eafe967），Deploy 发到正式站，版本 29a29c6c，`FEISHU_APP_ID`、`FEISHU_APP_SECRET` 随发布存进 Worker。线上首页 200，页面里有“仅演示，即将支持开放”；用一个临时令牌请求 `/api/s/<令牌>/feishu`，回的授权地址是 `open.feishu.cn/open-apis/authen/v1/authorize`，`redirect_uri` 是正式站的回调，说明两个 Secret 和回调都配上了。还没用真实飞书账号走完授权。
- 2026-12-06：用户问能不能不用另外安装 App，像 Notion 那样。Claude 说明 Notion 授权页上也要勾页面，GitHub App 的安装就是勾仓库，给了三个办法：合成一步、换 OAuth App（没有只读私有仓库的权限）、只读公开仓库。用户选合成一步（D032，分支 `claude/github-one-step`，从 main 的 eafe967 分出；main 上 D031 已是飞书）。实现：`github.js` 的 `authorize(state, installed)` 没连过时给安装页地址（带 `state`），连过时给授权地址；`app.js` 的回调在 Cookie 对得上、却没带 `state` 时，不换令牌，303 到带着 Cookie 里 `state` 的授权地址；网页在 `github-ok` 回来时往 localStorage 记 `zhixin_github_installed`，以后点“连接”带 `installed: true`。飞书、Notion 的授权不受影响（它们的客户端没有 `oauth`，没带 `state` 照旧报授权已失效）。`npm test` 110 项通过（GitHub 那一项改成先装再授权，测了跳转、没有 Cookie 不跳、不带 state 的授权码不换令牌、连过的直接授权）。还没真点：GitHub 装完回来带不带 `state`、老用户落到设置页的情况。
- 2026-12-06：用户在 GitHub App 设置里勾上 “Request user authorization (OAuth) during installation”，要求合并发正式站。PR 39 的检查都通过后合进 main（ae4b8b7），Deploy 发到正式站，版本 9dc2afc8。线上新建会话点“连接”返回 `github.com/apps/zhixin-zhihu/installations/new`（带 `state`），带 `installed: true` 时返回授权地址。还没用真实账号走完安装、授权和读取。
- 2026-12-06：Fable 按 D033 改经历收集、配提问、取细节三段（分支 `claude/project-thread-m91yys`）。先和用户逐段谈定方案，再一次改完：规则文字重写成通用层和按能力层；经历和提问只加不换；出处多记类型、编号、线索词；每个提问带服务端算的“有没有人看”；没读过回答不收“缺什么”、答过的提问去掉，由 `store.js` 把关；侧重面分给不同经历；取细节交回几条经历和可以附上的东西；搜索多“近期有回答”“高赞”两种筛选和热榜；服务端 agent 一轮 30 轮往返、48 次工具、找 4 次、读 5 个提问的回答、10 分钟。`npm test` 117 项通过，`wrangler deploy --dry-run` 打包通过，本机用假数据在浏览器里看过列表和回答页。没实测的：两种新筛选在真实知乎接口上认不认（不认时代码退回不筛选）；真实的 ChatGPT、Codex 按新规则跑一遍；队友那张三模型对比表的前后对比。
- 2026-12-06：用户发来队友在 main 上的又一次测试（接了 Notion、Google Drive、GitHub、飞书，只出 2 条经历，都来自同一个项目，说法被改糊），要求对比并从头复查 PR 35，先不合并、发到测试站。把 main（D029–D032）并进分支，本分支的决定顺延成 D033。对照那次测试的四个原因：术语规则和“凑不出 3 条先交”本分支已改；“同一项目最多 2 条”已换成每个主题 1 到 3 条；盘点规则没列新来源这一条本分支原来也没改，这次补上（按“本次已连接”逐个列）；总预算改成按来源数加。复查另外修了：服务端 agent 同一轮分两次交经历时后一次会顶掉前一次（改成同一家模型里接着加）；AI 不交新经历直接交提问时网页会卡在“正在整理”五分钟；用链接点名的提问读过回答也被当成没读过；推荐或热榜取不到会让整次找提问失败；“问题发现”每天 100 次的额度一轮可能用掉 18 次（加了一次配对里的上限）；新筛选知乎不认时只认 10001 一个错误码。`npm test` 120 项通过。
- 2026-12-06：用户问 PR 35 再整理一次时怎么去重，又提出有些做法在好几件事、好几个主题里反复出现，合起来才值得写。Fable 对着代码核对：规则里“一条经历不是好几件事的合集”“感想要落到一件具体的事上”会把这类挡掉，每个主题各判断一次也没有跨主题看的一步。用户要求修改：`guide.js` 的“怎么取”加“反复出现的做法单独算一条”（两件以上的事、可以跨主题、标题写做法本身、出处每件事各一个、点不出两件具体的事不交），两条路的第一节各加第 4 步“横着再看一遍”；再整理时交给 AI 的已有经历清单每条多带第一条要点，并写明同一件事换了标题也不要重交。只改规则文字和这张清单，存储和网页没动；`npm test` 122 项通过，推到 PR 35 并重发测试站。真实的 AI 上还没跑：ChatGPT 按相关性回想，自己发现跨对话的共性可能偏弱。
- 2026-12-06：用户在测试站用 ChatGPT Work 整理出 7 条经历，接着用 Codex 又加了 5 条，反馈四点。一、没配到提问的经历排在前面：`notes()` 里“最新一批的提问还没到就先不往后排”只比时间先后，AI 交完提问又交或改写经历时，那几条会一直占着前排；改成只认“交来之后没有新提问到、并且不到 5 分钟”的，到点重排一次。二、用户问什么时候从头整理、有没有上限：不会自动从头来，只有点“清空经历和提问”或会话满 24 小时；上限原来是 16 条，超过时只看有没有配到提问和新旧。改成 24 条，以前的按“作者用过的提问 > 配到提问 > 有结果 > 做到一半 > 还在摸索 > 新旧”留。三、Codex 只加了 5 条：7 加 5 正好 12，规则里写的是“一共最多 12 条”，很可能被它读成连网页上已有的一起算；改成“这一次最多交 12 条，网页上已有的不算”。Codex 具体盘点了什么还要看它交的主题清单，等用户选浏览器后读。四、取回细节后高亮句没变：配提问时那句只看过一条经历的摘要，`submit_writing_details` 加 `why_you`，取回后重写，网页优先用它。本机预览核对了排序和高亮；`npm test` 124 项通过。
- 2026-12-06：用户同意后，Fable 经 Claude in Chrome 读了测试站那次会话的快照（只读）。查到三件事，上一条里的两个推断要改：一、排在前面的“没有提问”的经历（旅行流水按交易当天汇率算）其实被“朋友一起旅行 AA 怎么算”这个提问当侧重面用到了，排序把侧重面也算成配到，但网页只在最对得上的那条经历下摆提问，所以看起来没有提问却排最前；不是上一条说的时间先后问题（那一处仍是漏洞，改动保留）。改成三档：名下有提问的、只当侧重面用到的、没配到的。二、Codex 那轮 04:00:38 开始，04:02:01 就交了 5 条经历，只用 83 秒，出处是 4 个 11 月的 Codex 会话，新归出的主题 4 个；Work 那轮 7 条出自 8 月到 11 月。主要原因是盘点太浅，不是上限。加一处核对：一轮里第一次交的经历 3 条以上且出处全在同一个月，回复里提醒把别的月份各列一遍，只提醒一次，不拦。三、Codex 配的 8 个提问都没填 about，5 个没读回答所以没有“缺什么”，提问卡只剩题目和数字；about 改成必填。另外看到 Codex 自己给上一轮的旧经历也配了提问。`npm test` 125 项通过。
- 2026-12-06：用户问接入的 AI 和应用会不会绑到别人那里。Fable 核对：会话按浏览器本地的 20 位随机会话号存，一个会话号一个 Durable Object，不按知乎账号；不同浏览器之间不会串，应用授权有一次性校验；满 24 小时整格清掉。查到一处会串：退出登录不换会话号也不清数据，同一浏览器换账号登录能看到上一个人的经历和接好的应用，连接器读到的知乎数据也还是上一个人的。用户选了修（D034）：`/api/zhihu/me` 多返回账号的短指纹 `key`，`index.html` 的 `loadMe` 发现指纹变了就换成全新的会话；`store.js` 的会话记下第一次绑上的知乎账号（`meta.owner`），别的账号绑不上。本机用假登录验证：甲的经历乙看不到。会话号泄露的影响也告诉了用户（能读经历、经连接器读 Notion 页面和上传文件、知乎回答摘要；拿不到各应用的原始令牌）。`npm test` 126 项通过。
- 2026-12-06：用户第二轮实测（Codex 再整理一次，经历到 16 条，没有重复；排序和高亮句都对了）后提了三处界面问题。一、经历多时在左边一列下滑，点靠下的一条，列表跳回最上面：左列 `.side` 是自己滚的容器，`render` 整块换 `innerHTML` 后 `scrollTop` 归零，轮询引起的重画也一样。改成按屏记下左列滚到了哪、换完放回去，进出回答页的平移也带上；选另一条经历时只有右栏开头滚出去超过 160 像素才回到开头。二、Codex 还在找提问时，新经历右边显示的是“这件事暂时没有对得上的提问”：原来的“还在找提问”只认“一个提问都没有”，只加不换以后旧提问一直在。加 `awaiting`，后交的、提问还没到的经历显示“还在找提问”。三、Codex 里点“复制并回原对话”会弹“打开 ChatGPT？”，打开后话也没进原对话：按钮改成只复制。本机用 Playwright 验证：左列滚到 700 后点一条、等一次轮询，仍是 700；进回答页再退回，回到进去前的位置。另外回答了“提问者想知道什么”是什么：提问卡标题下的灰字，AI 按题目写的一句理解，不是知乎的数据。
- 2026-12-06：用户要求提问卡标题下那一行前面加“可能想问”，并且按 AI 读到的已有回答和作者的经历综合推断。`guide.js` 里 `about` 的规则和工具说明改成：综合题目、读到的已有回答和评论、作者的经历来推，写成提问的人的处境和想弄清的事，没读过回答就按题目和经历推；网页在这行前面写“可能想问：”，已经存下的那些也会带上，AI 自己这样开头的不重复。用户另问 PDF 能不能上传：main 和本分支都只收 .md、.txt，PDF 只能经 Google Drive 读。`npm test` 127 项通过。
- 2026-12-06：用户要求再复查一遍 PR 35 的链路和规则。Fable 把 `guide.js`、`app.js`、`store.js`、`agent.js` 和网页里取数的部分从头读了一遍，查到并修了：一、推荐和回答摘要的上限原来按整次配对算（6 个主题词、8 个提问），只加不换以后作者会接着整理第二、三轮，后面几轮读不了回答，提问卡上就没有“缺什么”；改成按轮算（4 和 6）。用户实测时 Codex 那轮 8 个提问里 5 个没读回答，和这个上限对得上，但没有那次的调用记录可以证实。二、见过的提问只记 80 个，超出时按对象键的顺序去，短编号的老提问总排最前、先被丢；改成 200 个、按见到的时间去、配好的留着，推荐或热榜再见到时不冲掉先前搜到的回答。三、带编号改写已有经历没有任何核对，模型给新经历自己编 x1 就会把原有经历换掉；加了“要沾边才认”。四、规则：状态里写明今天的日期和最近半年的起止月份；点名提问时先读回答；取细节时没有工具的来源跳过、改问作者；漏填 about 时回复里请它补交。五、网页：来源图标、请谁取细节按每条经历是谁整理的算。`npm test` 129 项通过，`wrangler deploy --dry-run` 打包通过，本机预览打开列表和回答页没有报错。没改、留给用户定的：再整理时要不要给以前没配到提问的经历再找一次；全站每天 100 次“问题发现”和 30 次知新运行对评审期够不够。
- 2026-12-06：用户问 Apple 备忘录能不能接。Claude 答苹果没有开放接口，能走的是粘贴或上传、快捷指令、作者自己的 AI，这次没改代码。接着用户让接 flomo、新开分支（`claude/flomo-source`，从 main 的 c7f7fa1 分出）。Claude 查到 flomo 有官方远程 MCP（`https://flomoapp.com/mcp`），`/.well-known/oauth-authorization-server` 写着支持动态注册、PKCE（S256）、`scope` 只有 `mcp`；官方帮助页要 PRO 或 MAX 会员，没列工具名，工具名 `memo_search`（`keywords`、`limit` 等）从第三方项目 imjszhang/js-knowledge-flomo 查到。接法照 Google Drive（D029）在 function tool 里转调 MCP，授权并进 Notion、GitHub、飞书那一套：`app.js` 多一个可选的 `client.prepare()`（flomo 用它注册客户端、生成 verifier），`store.js` 的 `beginAuth` 多存一个 `extra`、`claimAuth` 把它交回，`exchange(code, extra)` 换令牌；存的是 `{ token, client }`，断开时请 flomo 作废。选动态注册而不是先注册一个客户端存成 Secret：不用部署配置，测试站、正式站、本地都能直接用。`npm test` 新增一项，111 项全过；`wrangler deploy --dry-run` 通过。拿真的 flomo 试了动态注册（201），授权页 200，没令牌调 MCP 回 401，试完用注册返回的 `registration_access_token` 删掉了这个测试客户端。没有会员账号，授权和搜索没走过。见 D035。
- 2026-12-06：用户问 flomo 图标什么样。Claude 在聊天里并排放了自绘的便签线条图标和 flomo 官方图标（绿色的“f”：圆环加两道斜杠）。用户要换成官方的。flomo 官网只有 PNG，`favicon.svg` 是 404；在 flomo 网页版的打包脚本里找到 SVG 雪碧图 `logoShape.svg`（viewBox 0 0 32 24，三条 path），填成官方 PNG 里的品牌绿 `#30cf79`，内联进 `index.html` 的 `ICON.flomo`。没有开源授权，和别家图标一样注明“商标归各自所有，只用来标明接的是哪一家”。
- 2026-12-06：用户要合并 PR 42 上正式站。main 已经往前走（PR 35 用掉了 D033、D034，PR 41 改了 Google Drive 的小字），PR 42 有冲突。把 main 合进 `claude/flomo-source`：代码按 main 的版本，再把 flomo 加回去（`agentTools` 的参数和工具调用上限 `maxCalls` 的来源数、`KEEP`、出处类型 `SOURCE_KINDS`、网页小字表 `note` 加 `flomo: "需要 flomo 会员"`）；`guide.js` 新的盘点和取细节规则里也加上 flomo（盘点“最近的笔记”，取细节按线索词搜笔记，出处类型枚举加 flomo）。flomo 的决定改号成 D035。合并后 `npm test` 130 项全过。
- 2026-12-06：PR 42 的检查（check、test、Build check）都通过后合进 main（746a4bc），Deploy 发到正式站，版本 a82c356b。线上首页 200，页面里有 flomo 那一行、绿色图标和“需要 flomo 会员”；用一个临时令牌请求 `/api/s/<令牌>/flomo` 返回 200、种下 `zhixin_flomo_oauth` Cookie，给的地址是 `v.flomoapp.com/integration/grant`，带 client_id、S256 的 code_challenge、`scope=mcp`、`resource` 和正式站的回调。这两次请求在 flomo 那边各注册了一个客户端，服务端不留注册凭证，删不掉。随后队友的 PR 43（80ee4a0）合进 main，flomo 的代码都在。还没用有会员的账号走完授权和搜索。
- 2026-12-06：PR 35 按用户要求合进 main（a151095），正式站自动发布成功。随后用户确认：作者在网页上接的三方应用，接了自己的 AI 时也应该能被这个 AI 读到（合并时 flomo 已用掉 D035，这条是 D036）。原来 Google Drive、GitHub、飞书文档只有知新服务端能读。Fable 从 main 重开分支实现：连接器的两个读资料工具加上这三个来源，规则里“接了资料”的说明对齐（每个来源都看、出处写法），网页“对 AI 说”那排图标和进度那一行跟着改。`npm test` 130 项通过。没实测：真实的 Drive、GitHub、飞书授权下经 ChatGPT 或 Codex 读一遍。
- 2026-12-06：用户定自己的 AI 一次只连一个（D037），怕能连几个时以为它们会一起干活。服务端按地址认 AI（每个 AI 一个连接器地址），不按 MCP 客户端名；网页“我的 AI”里选和切换；旧 AI 整理的经历由现在的 AI 取细节。为了能在测试站试切换，WorkBuddy 放成了可选，接法没实测；WorkBuddy 的盘点规则由另一条线做。只发测试站，等用户实测后说合并才合。
- 2026-12-06：用户问正式站上作者自己的 AI 和知新读文件的流程是不是一致。Claude 读了 main（668aa82，已在正式站）的代码：上传的文件存在同一处；整理经历第二到五节、配提问、取细节的规则是同一份；第一节“盘点”和知新的出处核对是有意不同；每次读多少字两边不一样（见“待改”一节）。用户接着问对齐对费用的影响，决定只对齐取细节，顺便改 `WRITE_RULES` 里的工具名，先记下来，还没改代码。
- 2026-12-06：用户问上传的文件先用 MarkItDown 转成 Markdown 再读会不会更好。Claude 用 Chrome 生成一份带标题、列表、表格的中文 PDF 对比：MarkItDown 把表格拆成一列一列（“京都 3 / 大阪 2 / 4100 / 1900”），“⼤阪”这类康熙部首没换回来；网页现在的 pdf.js 取法每行完整（“京都 3 4100”），部首也换回来了；两边都不标出标题。结论是 PDF 不用换，MarkItDown 的长处在 Word、PPT、Excel。用户问能不能支持更多格式、花费如何，决定先做 Word 和 PPT，在网页里转，先记下来（见“待改”一节），还没改代码。想在本机试 mammoth.js 时被权限拦下，没测。
- 2026-12-06：用户定 .docx、.pptx 和 PDF 一样每个 20MB 以内，让开始做。Word 没用原先记的 mammoth.js，和 PPT 一样用 JSZip：两种文件都是压缩包加 XML，一个库就够，也不用另外处理 mammoth 纯文字模式把表格拆成一格一段的问题。Word 读 `word/document.xml`，一段一行，表格一行拼成一行，文本框在 `mc:Fallback` 里多存的一份去掉；PPT 按 `ppt/slides/slideN.xml` 的编号排页，每页前面标“第几页”，没字的页跳过（作者挪过页时顺序可能不对，代码里留了 shortcut 注释）。JSZip 用到时才从 cdnjs 载入，载入失败下次再试。服务端只把 `FILE_NAME` 放开这两种；知新和作者自己的 AI 读的仍是同一份文字，服务端和模型的花费不变。验证：`npm test` 131 项通过（上传测试改成 `.doc` 被拒、`.docx`、`.pptx` 能存）；把 `index.html` 里的取文字代码抠出来在无头 Chrome 里跑，手写的 Word（三行表格、文本框、一段拆成两截）取出“京都  3  4100”这样的整行，文本框只出现一次；手写的 PPT（slide1、空的 slide2、slide10）顺序对、空页跳过；坏文件报错，网页提示“读不出来”。textutil 转出的 Word 不带表格（每格存成一段），所以表格改用手写的文件测。还没在线上传过 Word 或 PowerPoint 存出来的真文件。
- 2026-12-06：用户让把取细节对齐也做了（原来记在“待改”一节，做完删掉了这一节）。取细节时，知新读 Google Drive、GitHub、飞书文档改成 `PAGE_CHARS_FULL`（2 万字），和作者自己的 AI 带 `full` 时一样；整理经历时照旧（Drive 6000 字，GitHub、飞书 4000 字）。`WRITE_RULES` 第 3 步改成先说通用的“用读资料的工具读全、按线索词搜”，再说“用 read_connected_source 时带 full 才读全文，用 list_connected_sources 时带 query 才是搜”，知新服务端不会再以为自己没有工具。加了一项测试：同样的假 Drive、GitHub、飞书，整理经历时 Drive 给 6000 字、GitHub 和飞书用默认长度，取细节时都是 2 万字；去掉改动时这项会失败。`npm test` 132 项通过。整理经历时的读取长度两边仍不一样（上传文件 8000 对 12000，GitHub、飞书 4000 对 6000），是有意的：用户 12-06 为了费用决定不动。
- 2026-12-06：用户在正式站连上 flomo，截图是“知新正在读Notion、Google Drive、GitHub、飞书文档和flomo”，问读到没有。Claude 查到这行字只是列出接了哪些应用（`workText()`），不是读到的；知新自己的读资料工具不记步骤，进度那行看不出读没读。想查 Worker 日志：要从 wrangler 配置里取登录令牌调 Cloudflare 日志接口，被权限规则拦下，没有绕。用户让把知新读来源的步骤也记进进度：`agent.js` 加一个 `read(应用, 出处, kind)`，合并原来成对的 `appsRead.add`、`readRefs.add`，再 `store.note("read", { kind })`（失败吞掉）。网页的 `progress()` 原来就按 `kind` 数 notion、gdrive、github、feishu、flomo、file，不用改。`npm test` 132 项全过（分支 `claude/agent-read-progress`，从 main 的 d55f04c 分出）。
- 2026-12-06：PR 50 的检查（check、test、Build check）都通过后合进 main（f141f1f），Deploy 发到正式站，版本 e41f3bcf，线上首页 200。还没在正式站看真实整理时那行字。
- 2026-12-06：用户在正式站（没接自己的 AI，走知新自己整理）整理了一次，说那行字没显示。Claude 先核对服务端：读到内容就记 `read`，没有哪一步清掉日志。再看网页：那行字是 `nowLine("topics")`，日志里有 `read` 才会变；`apply()` 拿到新快照后只在 `sig()` 变了才重画，而 `sig()` 里没有 `log`。知新这一轮从开始到交来经历之间，快照里只有 `log` 在变，所以网页一直不重画，停在“知新正在读……”。PR 50 本身没错，只是网页看不到。修法：`sig()` 加上 `JSON.stringify(r.log || null)`。`render()` 会把正在写的回答格子的光标放回去、输入法拼字时不重画，知新跑的时候“补充一句”的输入框不显示，多重画几次没关系。网页没有自动化测试，没加测试；`npm test` 132 项全过，页面脚本 `node --check` 通过（分支 `claude/progress-redraw`，从 main 的 323ae14 分出）。用户这一轮 flomo 有没有读到仍然不知道。
- 2026-12-06：PR 51 的检查都通过后合进 main（367d440），Deploy 发到正式站，版本 eb8415ea；线上首页 200，页面里的 `sig()` 已带 `log`。还没看真实整理时那行字。
- 2026-12-06：PR 51 上线后用户在正式站让知新再整理一次（没接自己的 AI），进度那行显示了“flomo 笔记”。`flomo_search` 只有搜到笔记或文字时才记 `read`，所以 flomo 的授权、经 MCP 调 `memo_search`（工具名和参数取自第三方项目）在真账号上走通了。没看这一轮的经历出处里有没有“flomo：日期”。
- 2026-12-06：用户截图问知新为什么跑了很久还没有提问：4 条经历都到了，右边一直“知新看了 4 个提问的回答，还在挑”。Claude 查代码：这句话只在知新状态还是 queued 或 running 时出现，所以是还在跑；知新一轮把提问留到最后一次 `submit_topic_matches`，最后这步要把读过的素材、几十个提问和回答摘要都看一遍，再写每个提问的栏位（推理强度 medium、输出上限 16000），一两分钟没有新动静；模型出错时单次请求 120 秒超时、重试 2 次，换家要从头跑；一轮最多 10 分钟。用户选了两处改：一、提问分几次交，读完一个提问的回答、决定推它就先交（`MATERIAL_RULES` 加一句；`submit_topic_matches` 的回话原来是“告诉用户提问已在网页上”，会让模型交完第一批就收尾，改成“还有就接着交，都交完再告诉用户”，作者自己的 AI 也收到这句）；网页的 `awaiting` 原来只认交提问之后才交来的经历，分批时先交的经历会先显示“暂时没有对得上的提问”，改成交完一批后 AI 又在找提问、读回答，或者知新这一轮还没跑完，没轮到的经历接着等。二、进度那行后面接“已用几分钟”（`took`，起点和 `progress` 一样，抽成 `since`），`poll` 里分钟数变了就重画。没改的：单次请求超时和重试次数。风险：多交几次会多用几轮，一轮上限 30 轮，要看 Worker 日志有没有 MaxTurnsExceededError。`npm test` 132 项通过；无头 Chrome 用假快照（知新在跑、2 条经历、1 个提问已到）看到第二条显示“知新看了 1 个提问的回答，还在挑，已用 4 分钟”，状态改成 done 后显示“这件事暂时没有对得上的提问”。
- 2026-12-06：用户要求合并上正式站。PR 52 的检查（check、test、Build check）都通过后合进 main（917e5d1），Deploy 发到正式站，版本 65588342；线上首页 200，页面里有 `took`。还没在正式站看真实整理时提问是不是分批到。
- 2026-12-06：用户要给服务端加一个备用的知乎 Access Secret（D041），因为“问题发现”每天 100 次当天已用满。Claude 先读知乎文档中心（`/console/api/v3/docs`，不用登录）：额度按知乎账号算、同一账号的几个 Secret 共用、北京时间零点重置；额度用完回 30001（和每秒频控同一个码，要查 `/quota` 才分得清）或 30002，鉴权失败回 20001。据此改 `worker/zhihu.js`：主的用完或鉴权失败时，公开数据的接口换 `ZHIHU_ACCESS_SECRET_2` 重发，用完的在 Worker 实例里记到北京零点、最多一小时；带知乎登录 Token 的用户数据不换。热榜补进额度组。新加 `tests/zhihu-backup-secret.test.js`（8 项），全部测试通过。备用 Secret 由用户在 Cloudflare 网页填，Claude 不经手。
- 2026-12-06：用户在两个 Worker 都配好 `ZHIHU_ACCESS_SECRET_2` 后在测试站实测（Browser 1，新随机令牌经 /mcp 调工具）：搜索、读回答摘要都成功，但加的 `/api/quota`（登录后看两个账号今天各类额度用量）显示主账号“问题发现”100/100、备用 0/100，读了两次回答后都没变。说明免费额度用完后知乎不拒绝、改扣账号余额，光等 30001 换不过去。用户在决策卡上选先用备用账号的免费额度：调用前查 `/quota`，主账号免费额度用完就先用备用的，两个都用完才扣主账号余额。测试改写成 11 项。
- 2026-12-07：给评委备了一套体验素材（[judge-sample](../../../../outcomes/judge-sample/README.md)），评委没有现成资料时下载后传进「上传文件」。按整理规则倒推着写：正文和文件名不写“示例”“虚构”（12-05 那次因此不出经历），每件事有起因、改主意的地方、数字和结果，日期铺满 6 到 12 月，故意放了同一项目分在两个文件里、三件事都用打分表、读书摘抄和查快递这类杂事。PDF 先用苹方导出，pdf.js 把“西、车、门”取成 U+2E80 段的部首字，网页只换康熙部首（U+2F00 段），改用冬青黑体后正常；Word、PPT 由 pandoc 生成，按网页的取法核对过。02:18 在正式站用 Orca 浏览器（没有知新的旧记录，登录的是 YourKnight）传这 4 个文件，知新约 2 分钟交来 10 条经历：客服助手按项目合成一条、答错退款另成一条，打分表出了一条“反复出现的做法”，杂事都没收，公司名和同事名没出现；再约 2 分钟每条都配上提问，共 12 个，例如“知识库、客服、文档助手等场景，RAG 的最佳实践有哪些？”。没点“写回答”，取细节没测。之后在同一个会话里点 RAG 那道题的“写回答”，知新自己取细节：读了 6 个回答、6 条读者评论和 3 份资料，取回 4 部分、每部分 5 条，都用“我”写，赔钱那次放进单独一部分，还列出可附的 PPT 第 6、9 页；截图放进计划书配图 4 下面（[plan-figures](../../../../outcomes/plan-figures/README.md)）。
- 2026-12-13：用户和队友想让“附”（取细节时列出的可以附上的东西）更有用，在分支上试（没合 main、没发布）。用户的要求：附件要有类型；要跟着具体那条细节，不再排在一段的最后；样式做成胶囊，里面只有类型图标和短标题；如果是为了方便放进回答，就得保证拿得到内容、能直接插入。Claude 的做法：`submit_writing_details` 的 attachments 加 `kind`（image、table、code、link、doc）和 `detail`（配第几条细节）；只有两类带内容，`link` 带 `url`、`table` 带 `rows`（最多 6 行 4 列），网页上是实心胶囊，点一下放进这一段，复制全文时变成真的链接和表格；图、代码、文档拿不到内容，是细线框的胶囊，只提示、不能点。“代码一律不发”那条脱敏规则没动。同一天在用户的知乎号上实测过：带格式粘贴进知乎回答编辑器，标题、链接、表格都留得下来。没验证的：真实的 AI 会不会照新规则填这四样；草稿框里表格现在是一行行“| 一格 | 一格 |”的字，不好看。测试 tests/attachments.test.js。
- 2026-12-13（同一天稍后）：用户逐条看了“胶囊的内容怎么取”的提议后定了几点，仍只在分支上试（没合 main、没发布）。用户的意见：取细节那一趟顺手取；细节和胶囊的名字都是概括，放进回答的应该是比较完整的内容；多出来的内容必须是出处里原有的，不能是 AI 另写的句子；一条细节可以配 1 到 3 个胶囊；出处不显示在胶囊上，点开以后和预览一起显示；“原文”这一类先试试。Claude 的做法（只动服务端和旧回答页上放入的那一小段）：attachments 加一类 `quote`（原文，带 `text`，出处那一段的原话，200 字以内，放进回答后是作者自己的一段正文）；`table` 的 `rows` 放宽到 12 行 6 列，要求整张相关的表；`what` 定为胶囊上的名字（12 字以内）；`where` 要写到具体位置，`table` 和 `quote` 没写出处的不收内容；一条细节最多 3 个、一部分最多 5 个；带内容的附件和它配的细节对不上（没有相同的数字、英文词或两处相同的两个字）就不挂在那条细节下面；图、代码、整份文档不再列进 attachments，改成在细节里写一条说它在哪。规则里原来写的“文件只取几句摘要”改成“细节是摘要，表格和原话只抄和那条细节对应的一块，不搬整份文件”，这意味着作者文件里的一小块原文会发到知新服务端，上线前隐私说明要跟着改。“代码一律不发”没动。没做的：图片（要新加图片存储，网页接的应用才取得到）；对着知新读过的原文核对内容是否真的出现过；新整页文档上的胶囊界面（设计稿在 Figma「知新 12.13 改版」，队友的新回答页还没进仓库）。没验证的：真实的 AI 会不会照这些规则填，内容多了会不会截断或编造。
- 2026-12-13（合入新回答页）：main 上的回答页已经改成整页文档（PR 69 到 72），用户要求把 main 的更新合进这个分支。冲突在 `prototype/index.html` 和 `PROJECT_STATUS.md`。网页整份用 main 的，旧回答页上的胶囊界面随旧页面一起去掉；只留两段和页面结构无关的：复制全文时把链接和表格变成真的 `<a>`、`<table>`（`richHtml`），带内容的附件换成正文的字（`attText`，整页文档上还没有“放入”的入口）。服务端的胶囊规则和清理不变。`tests/attachments.test.js` 去掉两条查旧页面写法的断言。整套 162 项先跑一遍只有这一项不过，改完只重跑这一份（8 项过）。新回答页上的胶囊界面（点开预览、放入、退回）还没做，设计稿在 Figma。
- 2026-12-13（胶囊做到新回答页上）：用户问为什么分支上没有胶囊的界面。原因是胶囊只在旧回答页上写过，合入 main 的整页文档时随旧页面去掉了；在 Figma 里定下来的那套（点开预览、放入、退回）一直没写成代码。这次在整页文档上做出来：带着内容的附件（表格、链接、出处里的一段原文）是胶囊，跟在它配的那条细节后面，细节转成正文就跟着那一段，细节不要了胶囊一起收走；点开是浅灰的预览，下面「放入」「取消」，右边是出处；放入后表格、链接成为正文里的一块（能拖、能退回成胶囊），原文取代它配的那条灰字、成为一段能改的正文；复制全文里带着。逻辑写在 `Doc.view`、`Doc.putCap` 里，测试加在 `tests/attachments.test.js`（整套 166 项过）。图片胶囊没做（知新这边还没有存图的地方）。同一次按用户在 Figma 上的三条评论改了底栏：自己的 AI 这条路，「按评论补细节」按钮一直留到补的细节回到网页上，复制以后按钮上的字换成“已复制，回原对话粘贴”，不再另出一行提示和提示条。这一处是队友做的功能，要队友看过再合。没合 main、没发测试站，没用真实模型验证。
- 2026-12-13（测试站实测后的几处修）：用户在测试站试了一轮，提了几处。①没接飞书，经历卡上却是飞书图标：网页是按出处里有没有“飞书文档”这几个字来认的，不看这个应用接没接；对话标题里提到飞书文档，或者作者的 AI 用它自己的办法读了一份飞书文档，都会被标成飞书。改成两样都对得上才标应用图标：出处的类型或开头写的是这个应用，而且它现在接在网页上；别的都算和自己的 AI 的对话（`srcFrom`，测试 `tests/source-icons.test.js`）。那张卡的出处原文没法从这边看到，是哪一种情况没有核实。②细节还没取回来时，回答页开头那一格还是左边带竖线的旧样子，改成和整页文档的正文一样。③插入空行：两条灰字之间、每节最后那个空行下面（两节之间）也能插；带胶囊的块，插入线画在胶囊那一排下面；小标题下面有“来自另一条经历”那一行时，插入线画在那一行下面，不夹在中间。两节之间插的空行算上一节的最后一段，排在那一节的追问上面。④底栏的状态都写到最前面那个按钮上，按钮上面不再另起一行：AI 交回以后是“补了 2 处细节，1 处没找到”（前面的图标说明是谁补的，点了滚到第一处还没处理的补充），等久了是“还没回应，再复制一次”，知新没补完是“没补完，再试一次 (N)”。这一处也是队友做的功能，要队友看过再合。整套 169 项测试过。没合 main，发到了测试站。
- 2026-12-13（第二轮：两节之间新开一节、评论带上整页）：用户看了上一条以后定了两处。①两个方面之间加的不该并进上一节，“自己就是新的”：每节最后那个空行下面（收起、忽略的节是小标题下面）的插入线改成新开一节（`Doc.addSec`），空的小标题、光标在里面，和块菜单里「转为小标题」开出来的一样。②留评论请 AI 补细节时，AI 原来只看得到评论前面那一块的前 120 字；用户要它看得到这一页上已有的内容。现在网页存评论时把已经写下的正文一起存上去（`Doc.written`：照页面顺序一节一项，一段最多 600 字、合起来最多 6000 字，忽略的节不带），补充任务里多一项 `written`，规则里说明它只作参考、已经写进正文的事实不要再补、不改写不点评。这样作者写的正文第一次离开浏览器：存在这次配对的会话里，交给知新或作者自己的 AI 看；只在有待处理的评论时才存，评论都交回、网页再同步时清掉。AI 仍然只交细节，不写正文。整套 172 项测试过。没合 main，发到了测试站。
- 2026-12-13（补充那一行的字）：用户在 Figma 上评论，补充上面那一行的「补充」改成「知新已补充」「ChatGPT 已补充」，渐变色跟着字的宽度走（网页里渐变本来就按这几个字的宽度铺，字变长不用另改）。没找到的仍写「没找到」。
- 2026-12-13（回答页渐变字的粗细）：用户看过后要求回答页那边的渐变字粗细降一级：回答页顶上那句话（`.shead > p.claim`）和「知新已补充」（`.adh .t.g`）从 600 改成 500。列表里经历卡上的那句不动。三处渐变的颜色本来就是同一个变量。
- 2026-12-13（渐变色）：用户要求渐变过渡更自然、饱和度稍降。`--claim` 从三个色标（橙 #e9730c、玫红 #e64f6a 在中点、蓝紫 #5b6bff）改成七个等距色标：三种颜色先各自把饱和度（OKLab 里的色度）降一成，再在 OKLab 里连成一条穿过三点的平滑曲线取样，中点不再有折角。浅色：#e2782d、#ed6336、#ec574e、#de586e、#c56193、#9d6bbe、#5e6ff3；深色：#fbca60、#ffad62、#ff9b6f、#f89385、#e597a3、#c6a3c9、#93b4f8。亮度没变，和白底的对比度仍在 3 以上（最浅的橙色一端 3.02，原来 3.03）。全站用这个变量的字都跟着变：经历卡和回答页上那句话、「你的不同」、「已补充」。浅底色 `--tint` 没动。

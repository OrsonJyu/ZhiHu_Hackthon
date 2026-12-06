# 知新

> 你最近做过的事，知乎上正有人在问。

知新把知乎带进你的 AI。它从你最近做过的事里整理出值得讲的经历，到知乎上找正等着它的提问，说清现有回答缺什么、为什么该你来答，再把写回答要用的细节找回来。**题由它找，笔在你手**：回答的每一个字仍由你自己写。

知乎黑客松 S3 参赛作品，赛道「AI × 知识与探索」。

| | |
|---|---|
| 体验 | https://zhihu.tanghao.space |
| 演示视频 | 【视频链接】 |
| 产品说明计划书 | 【知乎项目页链接】 |

![知新首页：左边是整理好的经历，右边是为它配好的提问卡（人物和内容为虚构示例）](docs/images/home.png)

## 怎么体验

请用电脑上的 Chrome 打开，用自己的知乎账号登录（账号需绑定手机并完成实名认证）。有两种用法：

1. **连上 ChatGPT · Codex（推荐）。** 在 ChatGPT 桌面应用的 Plugins 页添加自定义 MCP 服务器，粘贴网页“我的 AI”里给的地址。再点“用我的经历找提问”，ChatGPT 会填好那句话，按发送即可。整理、配提问、取细节都由你的 ChatGPT 完成，不占知新的每日次数。WorkBuddy 和豆包工作也能连，接法在同一个面板里。
2. **只用网页。** 上传一份工作记录或笔记（PDF、Word、PPT、Markdown、文本都行），或接上常用应用，知新会自己整理经历、配提问。选一个提问再取细节，全程约三分半。

## 它怎么工作

网页上只有一个按钮“用我的经历找提问”。接了自己的 AI，就由它来做；没接，由知新服务端的整理程序来做。两条路用的是同一套规则、同一组工具，结果都由网页取回。

接了自己的 AI：它通过知新的连接器调用工具，交来的经历和提问同步出现在网页上。

![示意：左边是 ChatGPT 里的对话，右边是知新网页，经历同步出现（人物和内容为虚构示例）](docs/images/with-your-ai.png)

没接自己的 AI：知新读你在网页上接的应用和上传的文件，自己整理。

![没连自己的 AI 时，知新自己整理：正在整理、整理完，以及内置整理程序的流程](docs/images/without-ai.png)

从经历到回答分三段：收集经历、配提问、取细节。

![知新的三段策略：收集经历、配提问、取细节，以及用到的知乎数据](docs/images/three-stages.png)

- **收集经历**：按 AI 能做什么来盘点最近半年。能读本机会话记录的（如 Codex）按项目归拢再细读；只能凭记忆回想的（如 ChatGPT）逐月、按类别分几次回想；能读文件夹的（如 WorkBuddy、豆包工作）和上传的文件、接入的应用，先读总览再按日期拼出来龙去脉。一件事一条，过三关：是自己的、有分量、别人轻易得不到。
- **配提问**：先想读者会怎么问，用知乎搜索和问题推荐找提问；只给最想推荐的三五个读回答摘要和评论；过门槛（对得上、处境相近、有人看），再把提问拆成几个侧重面，分给最能回答的经历。
- **取细节**：作者选一个提问，按侧重面分 2 到 5 部分，顺着经历的出处和原词回原始记录去挖，每部分 3 到 5 条，按讲述顺序排；缺的问作者一句。
- **代码把关**：一次最多 12 条经历、8 个问句；没读过回答的提问不写“现有回答缺什么”，引不出评论原话的不写“读者追问过”，作者答过的提问直接去掉；AI 不写回答正文。

## 用到的知乎开放能力

| 开放能力 | 在知新里做什么 |
|---|---|
| 知乎登录（OAuth） | 登录进入首页；读你的回答和收藏，用来猜你想答、去掉你答过的提问 |
| 知乎搜索 | 按读者的问法搜提问 |
| 问题发现：问题推荐 | 按主题词找搜索搜不到的新提问 |
| 问题发现：问题回答 | 读回答摘要和评论，判断现有回答缺什么 |
| 知乎热榜 | 猜你想答不够时补位 |
| 全网搜索 | 取细节时提醒作者，最近半年情况变了没有 |

## 技术方案

![知新的整体架构：用户的 AI、知新网页、Cloudflare Worker 服务端、知乎开放平台、常用应用和模型服务](docs/images/architecture.png)

- **整体**：网页是一个不需要构建的单页（`prototype/index.html`），和服务端一起部署在 Cloudflare Workers 上。每次使用对应一份独立的 Durable Object 存储，放经历、提问、细节和授权，24 小时后清掉。网页定时取最新状态。
- **连接器**：服务端在 `/mcp/<会话>/<AI>` 提供 MCP 连接器，用户的 AI 是客户端，通过 9 个工具读资料、交经历、找提问、取写作任务、交细节。规则和工具定义都在 `prototype/worker/guide.js`。
- **知新整理程序**：只用网页时，服务端用 OpenAI Agents SDK 跑同一套规则和工具。每轮最多 30 步、10 分钟，全站每天 30 轮；模型按 Gemini、OpenAI、OpenAI 的顺序，出错依次接替。
- **额度**：问题发现每个账号每天 100 次，最紧。推荐和回答摘要全站共用一份缓存；可以再配一个备用知乎账号，调用前先查额度，主账号的免费额度用完先用备用的。
- **安全与隐私**：密钥只在服务端，不进仓库；会话令牌只存在本机浏览器；连接器只收脱敏摘要，不收对话原文和代码；应用授权都是只读，带一次性校验；知新不代你在知乎发布。

```text
prototype/                  作品本体：网页 + Cloudflare Worker
  index.html                网页（单文件）
  wrangler.jsonc            Worker 配置：路由、Durable Object、非密钥变量
  worker/
    index.js · app.js       入口、Durable Object、路由（/mcp、/api、OAuth 回调）
    guide.js                收集、配提问、取细节的规则和 9 个工具
    agent.js · agent-session.js   知新整理程序、每日次数和时长
    store.js                会话存储
    zhihu.js · zhihu-login.js     知乎开放平台客户端、知乎登录
    guess.js · guess-model.js     猜你想答
    notion.js · gdrive.js · github.js · feishu.js · flomo.js   常用应用（只读）
    panel.js                ChatGPT 插件的对话旁面板
tests/                      自动化测试（node:test）
.github/workflows/          测试、部署、仓库规范检查
docs/                       赛事规则、决定记录、开发记录（workstreams）
```

## 本地运行和测试

需要 Node.js 22。

```bash
npm ci --prefix prototype
npm test                     # 156 项：连接器、规则、登录授权、额度切换等

cd prototype
echo "ZHIHU_OAUTH_MOCK=1" > .dev.vars        # 本机模拟知乎登录，用户是虚构的
npx wrangler dev --local-upstream localhost:8787
```

打开 http://localhost:8787 。模拟登录只在 localhost 生效。要真的找提问，在 `.dev.vars` 里再写上 `ZHIHU_ACCESS_SECRET`；要让知新自己整理，再写 `MODEL_API_KEY`。`.dev.vars` 已在 `.gitignore` 里。

## 部署

- 合进 `main` 后，GitHub Actions 先跑测试，再用 `wrangler deploy` 发布到正式站。
- 其他分支在 Actions → Deploy 里手动运行，目标选 `test`，发到测试站，不影响正式站。
- 自己部署：改 `prototype/wrangler.jsonc` 里的域名和回调地址，用 `npx wrangler secret put` 配好下面的密钥，再运行 `npx wrangler deploy`。

## 配置和密钥

非密钥的变量写在 `wrangler.jsonc`：模型名和接口地址（`MODEL_*`、`MODEL2_*`、`MODEL3_*`、`GUESS_MODEL_NAME`）、各家的回调地址（`*_REDIRECT_URI`）。密钥用 `wrangler secret put` 存在 Cloudflare 上，或配成仓库的 Actions Secret 随部署写入：

| 名字 | 做什么 | 必需 |
|---|---|---|
| `ZHIHU_ACCESS_SECRET` | 知乎搜索、问题发现、热榜、全网搜索 | 是 |
| `ZHIHU_ACCESS_SECRET_2` | 另一个知乎账号的备用额度 | 否 |
| `ZHIHU_OAUTH_APP_ID`、`ZHIHU_OAUTH_APP_KEY` | 知乎登录 | 是 |
| `MODEL_API_KEY`、`MODEL2_API_KEY`、`MODEL3_API_KEY` | 知新整理程序和猜你想答用的模型 | 只用网页时需要 |
| `NOTION_*`、`GOOGLE_*`、`GITHUB_*`、`FEISHU_*` 的 ID 和 Secret | 接对应的常用应用；flomo 不用配 | 否 |
| `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` | GitHub Actions 部署（仓库 Secret） | 自动部署时 |

## 能力边界

- 只做了电脑网页，手机还没适配。
- 记录跟着浏览器走，24 小时清掉；换浏览器从头开始，连接器地址也只属于这个浏览器里的这次使用。
- 知新自己整理全站每天 30 轮（整理和取细节各算一轮，北京时间早上 8 点恢复）；连自己的 AI 不占。
- 常用应用里，飞书只限本团队，Google Drive 只对测试用户开放，flomo 需要会员。
- 已用真实账号走通：知乎登录和猜你想答；ChatGPT 的 Work 和 Codex 整理、配题、取细节；只用网页时知新自己整理；上传文件；备用知乎账号切换。WorkBuddy、豆包工作和五个常用应用已接好，还没用真实账号完整走过。
- 经历和提问的质量还需要更多真实作者检验。

## 原创说明和第三方来源

规则、连接器、网页和服务端由团队完成，开发时用了 AI 编程助手，开发记录在 [docs/workstreams/](docs/workstreams/)。用到的第三方组件和素材：

| 名字 | 版本 | 授权 | 用在哪 |
|---|---|---|---|
| OpenAI Agents SDK（`@openai/agents`） | 0.23.1 | MIT | 知新整理程序 |
| `openai` | 7.69.0 | Apache-2.0 | 调用模型 |
| `zod` | 4.1.12 | MIT | 工具参数校验 |
| `wrangler` | 4.170.0 | MIT 或 Apache-2.0 | 本地运行和部署 |
| pdf.js | 4.10.38 | Apache-2.0 | 在浏览器里读上传的 PDF |
| JSZip | 3.10.2 | MIT 或 GPL-3.0 | 在浏览器里读上传的 Word、PPT |
| Lobe Icons | 1.107.0 | MIT | ChatGPT、Codex、WorkBuddy、Notion、GitHub 图标 |
| gilbarbara/logos | 1.2.21 | CC0 1.0 | Google Drive 图标 |
| homarr-labs/dashboard-icons | — | Apache-2.0 | 飞书图标 |

豆包和 flomo 的图标取自它们的官方应用。各家图标的商标归各自所有，这里只用来标明接的是哪一家。演示用的作者和经历，以及 README 里截图和示意图上的人物和内容，都是虚构的；知乎上的提问、回答和评论经知乎开放接口实时取得，只用摘要。

## 维护这个仓库

这个仓库也是项目的记忆，按[项目记忆规范](https://github.com/OrsonJyu/project-standards/blob/main/STANDARD.md)整理。现状看 [PROJECT_STATUS.md](PROJECT_STATUS.md)，决定看 [docs/DECISIONS.md](docs/DECISIONS.md)，赛事规则看 [docs/HACKATHON.md](docs/HACKATHON.md)，进行中的任务在 [docs/workstreams/active/](docs/workstreams/active/)，文件库登记在 [docs/LIBRARY.md](docs/LIBRARY.md)。`server/`、`public/`（早期的 Node.js 登录后端）和 `plugin/`（早期试过的插件写法，对应 `worker/panel.js` 的对话旁面板）留作记录，作品的主路线是连接器。

文件库 `library/` 链接到仓库外，不进 Git。第一次使用时指定位置，之后每个新的 checkout 运行 `link`；提交前跑一次规范检查：

```bash
python3 scripts/library.py link --set "<文件库文件夹>"
python3 scripts/library.py link
python3 scripts/check_standard.py
```

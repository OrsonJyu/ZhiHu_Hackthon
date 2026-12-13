# 知新

> 你最近做过的事，知乎上正有人在问。

知新从你最近做过的事里整理出值得讲的经历，到知乎上找正等着它的提问，再把写回答要用的细节找回来。回答由你自己写，知新不代写、不代发。知乎黑客松 S3 参赛作品，赛道「AI × 知识与探索」。

为什么做、给谁用、和知乎社区怎么契合，写在产品说明计划书里。这份 README 讲代码：它怎么工作、怎么组织、怎么跑起来。

- 体验：https://zhihu.tanghao.space （电脑上的 Chrome，用自己的知乎账号登录）
- 演示视频：https://zhihu.tanghao.space/video （3 分 29 秒）
- 产品说明计划书：https://www.zhihu.com/hackathon/project/90206?activity_code=zhihu_hackathon_2026_p3

![知新首页：左边是整理好的经历，右边是为它配好的提问卡（人物和内容为虚构示例）](docs/images/home.png)

## 它怎么工作

知新服务端是一个 MCP 服务器，规则和 9 个工具都定义在 [`prototype/worker/guide.js`](prototype/worker/guide.js)。推理由谁来做分两条路：

- **用户接了自己的 AI**（ChatGPT · Codex、WorkBuddy、豆包工作）：它作为 MCP 客户端连 `/mcp/<会话>/<AI>`，用自己的模型和额度调用这些工具。
- **没接**：服务端的知新整理程序（[`agent.js`](prototype/worker/agent.js)，OpenAI Agents SDK）跑同一套规则和工具，读用户在网页上接的应用和上传的文件。

两条路的结果都写进同一份会话存储，网页定时从 `/api/s/<会话>` 取回。AI 负责判断，服务端用代码把关：

| 环节和连接器工具 | 用到的知乎开放接口 | 服务端代码把关 |
|---|---|---|
| **收集经历**<br>`start_topic_search`<br>`list_connected_sources`<br>`read_connected_source`<br>`submit_experience_card` | 知乎登录后读用户的回答、收藏和收藏夹，帮 AI 回想 | 一次最多 12 条，每条最多 3 个要点；知新自己整理时，出处必须是这次读到的素材 |
| **配提问**<br>`find_zhihu_questions`<br>`get_question_answers`<br>`submit_topic_matches` | 知乎搜索（提问、回答摘要、读者评论）、问题发现（问题推荐、回答摘要）、知乎热榜 | 每次最多 8 个问句、3 个主题词；没读过回答的提问不写“现有回答缺什么”，引不出评论原话的不写“读者追问过”；用户答过的提问去掉 |
| **取细节**<br>`get_writing_task`<br>`submit_writing_details` | 全网搜索，提醒最近半年情况变了没有 | 最多 5 部分，每部分最多 5 条细节、3 个附件 |
| **猜你想答**<br>网页的 `/api/guess` | 知乎登录后读用户的回答、文章、想法、提过的问题、收藏和收藏夹；知乎热榜 | 最多 20 个，自己的不够才用热榜补 |

## 架构

![知新的整体架构：用户的 AI、知新网页、Cloudflare Worker 服务端、知乎开放平台、常用应用和模型服务](docs/images/architecture.png)

- **运行**：网页是一个不需要构建的单页（`prototype/index.html`），和服务端一起部署在 Cloudflare Workers 上。每次使用对应一份独立的 Durable Object 存储，放经历、提问、细节和授权，24 小时后清掉。
- **知新整理程序**：每轮最多 30 步、10 分钟，全站每天 30 轮；模型按 Gemini、OpenAI、OpenAI 的顺序，出错依次接替。
- **额度**：问题发现每个账号每天 100 次，最紧。推荐和回答摘要全站共用一份缓存；可以再配一个备用知乎账号，调用前先查额度，主账号的免费额度用完先用备用的。
- **安全与隐私**：密钥只在服务端，不进仓库；会话令牌只存在本机浏览器；规则要求 AI 交来的经历和细节先脱敏，代码一律不发；对某条细节有用的表格、公开网址和作者自己文档里的一段原话（200 字以内）可以随细节带来，作者预览后再决定放不放进回答；作者留评论请 AI 补细节时，这一页已经写下的正文会存进这次会话，给知新用的模型服务或作者自己的 AI 参考，评论都交回、网页再同步时清掉，最迟随会话在 24 小时后清空；应用授权都是只读，带一次性校验。

```text
prototype/                        作品本体：网页 + Cloudflare Worker
  index.html                      网页（单文件）
  wrangler.jsonc                  Worker 配置：路由、Durable Object、非密钥变量
  worker/
    index.js, app.js              入口、Durable Object、路由（/mcp、/api、OAuth 回调）
    guide.js                      收集、配提问、取细节的规则和 9 个工具
    agent.js, agent-session.js    知新整理程序、每日次数和时长
    store.js                      会话存储和代码把关
    zhihu.js, zhihu-login.js      知乎开放平台客户端、知乎登录
    guess.js, guess-model.js      猜你想答
    notion.js, gdrive.js, github.js, feishu.js, flomo.js
                                  常用应用（只读）
    panel.js                      ChatGPT 插件的对话旁面板
tests/                            自动化测试（node:test）
.github/workflows/                测试、部署、仓库规范检查
docs/                             赛事规则、决定记录、开发记录（workstreams）
cloudfiles/official/              赛事官网和技术指南的快照
outcomes/                         想法帖配图等产出
scripts/                          仓库规范检查、文件库同步、发布版本
```

## 本地运行和测试

需要 Node.js 20.12 或更高（CI 用 22）。

```bash
npm ci --prefix prototype
npm test                     # 连接器、规则、登录授权、额度切换等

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

密钥用 `wrangler secret put` 存在 Cloudflare，不进仓库；模型名和回调地址这类非密钥的变量写在 `prototype/wrangler.jsonc`。

| 变量 | 用途 | 必填 |
|---|---|---|
| `ZHIHU_ACCESS_SECRET` | 知乎开放接口 | 是 |
| `ZHIHU_ACCESS_SECRET_2` | 备用知乎账号 | 否 |
| `ZHIHU_OAUTH_APP_ID`、`ZHIHU_OAUTH_APP_KEY` | 知乎登录 | 是 |
| `MODEL_API_KEY`、`MODEL2_API_KEY`、`MODEL3_API_KEY` | 知新整理程序、猜你想答 | 否 |
| `NOTION_*`、`GOOGLE_*`、`GITHUB_*`、`FEISHU_*` | 常用应用授权 | 否 |
| `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` | 自动部署（仓库 Secret） | 否 |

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

演示视频（`prototype/video/demo.mp4`）的配乐用 Flow Music 生成，音效取自 Pixabay、Kenney 等音效库，来源和授权记在宣传视频的 workstream（分支 `OrsonJyu/promo-video-final`）。豆包和 flomo 的图标取自它们的官方应用。各家图标的商标归各自所有，这里只用来标明接的是哪一家。演示用的作者和经历，以及 README 首页截图上的人物和内容，都是虚构的；知乎上的提问、回答和评论都经知乎开放接口取得，只用摘要。

## 维护这个仓库

这个仓库也是项目的记忆，按[项目记忆规范](https://github.com/OrsonJyu/project-standards/blob/main/STANDARD.md)整理。现状看 [PROJECT_STATUS.md](PROJECT_STATUS.md)，决定看 [docs/DECISIONS.md](docs/DECISIONS.md)，赛事规则看 [docs/HACKATHON.md](docs/HACKATHON.md)，进行中的任务在 [docs/workstreams/active/](docs/workstreams/active/)，文件库登记在 [docs/LIBRARY.md](docs/LIBRARY.md)。早期试过的 Node.js 登录后端和本机插件已从仓库删掉，要看去 Git 历史。

文件库 `library/` 链接到仓库外，不进 Git。第一次使用时指定位置，之后每个新的 checkout 运行 `link`；提交前跑一次规范检查：

```bash
python3 scripts/library.py link --set "<文件库文件夹>"
python3 scripts/library.py link
python3 scripts/check_standard.py
```

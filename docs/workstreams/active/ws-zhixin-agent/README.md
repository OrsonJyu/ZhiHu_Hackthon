---
id: ws-zhixin-agent
type: workstream
status: active
aliases: [知新 agent, 兜底层, Agents SDK, agent sdk, 知新打通 Codex, orsonjyu/zhixin-to-codex, fallback agent]
related: [D004, ws-topic-selection, ws-oauth]
---

# 知新 Agent：用 Agents SDK 做兜底，并和作者的 Codex 打通

更新：2026-12-05。分支：`orsonjyu/zhixin-to-codex`（从 `orsonjyu/demo-deploy` 的 ce4a95c 分出）。

## 目标

试一下“agent + API”的实际情况：知新在服务端自己跑一个 agent（OpenAI Agents SDK），可行的话做成两种用法。

- **兜底**：作者没有常用的 AI 时，网页上接入的应用数据直接交给知新 agent；知新同时读作者在知乎上的回答，作者在网页上直接和知新对话。
- **打通**：作者接了自己的 AI（比如 Codex）时，知新 agent 先根据接入的应用整理经验卡发给 Codex；Codex 把最近的对话和这些经验卡合并（和现在的 skill 流程一样），再结合知新发来的作者知乎回答、收藏、关注去匹配题，后面的路径和原来一样。

这个方向重新打开了 [D004](../../../DECISIONS.md) 里“兜底层不再推进”“知乎自己的数据不作为来源”两条，确认后追加 D005。

## 用户的设想（2026-12-05）

用户原话要点：

1. 用户点上面的 MCP（知识来源）时，接入的数据进知新 agent；知新也读用户自己在知乎上的回答；直接对话就是兜底层。
2. 用户选了接入自己的 AI（比如 Codex），就让 Codex 和知新 agent 打通：知新根据接入的数据整理经验卡发给 Codex，Codex 整理最近的对话记录并和知新的经验卡合并，再加上知新发来的知乎回答、收藏、关注，匹配相关问题，后续流程不变。

## 讨论结论（待用户确认）

方向可行，两种模式能说清楚。动手前要定的四点：

1. **应用授权从作者的 AI 搬到知新。** 现在是作者的 agent 用它自己的连接器读 Notion 等应用，网页只存选择（D004）。新设想里知新 agent 直接读，就要替每个作者拿每个应用的授权并负责保管。
   - Notion 有官方远程 MCP，最顺；
   - GitHub、Google Drive、飞书要各自注册应用、走授权；
   - flomo 能否接入未核实。

   建议这一版只接 Notion 做验证。
2. **“打通”不需要两个 agent 互相对话。** 连接器加一个工具（暂名 `get_zhixin_cards`），Codex 调它取知新 agent 已整理好的经验卡和知乎数据，再按原流程合并、匹配。知新 agent 一次要跑一两分钟，作者选好来源后就提前跑，Codex 来取时直接返回。
3. **知乎数据分用途。**
   - 自己的回答：可作经验来源，也用来避开已答过的题，以后“补进旧回答”也要用；
   - 收藏、关注：只代表兴趣，不算经验，只用于匹配。

   开放接口只给标题和摘要，拿不到全文（见 `server/zhihu/user-data.js`）；要用 12-05 领到的知乎登录凭证。
4. **费用。** 原来知新不调模型；现在两种模式都用我们的 API Key 跑知新 agent，要设上限。

## 分期

- **第一期（本分支）**：知新 agent 跑起来，接知乎数据和 Notion，网页上直接对话，跑通兜底。
- **第二期**：连接器加 `get_zhixin_cards`，打通 Codex。

## 实现要点（第一期草案）

- **配置**：`prototype/wrangler.jsonc` 加 `"compatibility_flags": ["nodejs_compat"]`（Agents SDK JS 版对 Workers 的支持是实验性的）。`prototype/` 新建 `package.json`，装 `@openai/agents`、`zod`。`OPENAI_API_KEY` 用 `npx wrangler secret put`，不进 Git；模型名放环境变量。
- **Agent**：新建 `prototype/worker/agent.js`。指令沿用 `GUIDE`，“回顾对话”改成“根据素材整理经验”。工具挂 `hostedMcpTool`，指向本次会话的 `/mcp/<token>`，不需人工批准；由 OpenAI 服务端替我们调连接器，经验卡、选题、写作页全部复用。
- **运行位置**：放在 `Session` Durable Object 里跑（一次一两分钟，普通请求撑不住）。新增 `POST /api/s/<token>/agent`，立刻返回，进度靠网页已有的轮询。
- **防滥用**：每个会话同时只跑一次；限制最大轮数；设每日总次数上限。不替作者发布内容。
- **测试**：把 agent 运行换成假的，测新路由状态；再用 `npx wrangler dev` 和真实 Key 跑一次。
- **先验证**：`hostedMcpTool` 在 Workers 里能不能用，官方没写，第一步先跑最小例子。

## Agents SDK 能否接别的 API

- **调别的接口当工具**：可以。function tool 能把任意 HTTP 接口包成工具，知乎开放接口就这样接。
- **换别家模型**：可以。兼容 OpenAI 格式的模型改接口地址即可；Claude 等其他家通过 `@openai/agents-extensions` 的 AI SDK 适配器接入。
- **限制**：`hostedMcpTool` 只在用 OpenAI 自家模型时可用。换别家模型就得由 Worker 自己连 MCP，在 Workers 上更麻烦。第一期先用 OpenAI 模型。

参考：[OpenAI Agents SDK JS · MCP](https://openai.github.io/openai-agents-js/guides/mcp)、[hostedMcpTool](https://openai.github.io/openai-agents-js/openai/agents/functions/hostedmcptool/)、[README（Workers 实验性，需 nodejs_compat）](https://cdn.jsdelivr.net/gh/openai/openai-agents-js@main/README.md)。

## 分工

后端（配置、agent、路由、防滥用、测试）交给 Codex，前端交给 Fable，Claude 定素材接口、写 D005、验收。

## 待确认

- 上面四点，尤其是这一版只接 Notion。
- 确认后追加 D005，开始第一期。

## 开发日志

- 2026-12-05：建分支 `orsonjyu/zhixin-to-codex`，记录用户设想和讨论结论；未改代码。

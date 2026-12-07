# 开发者监控面板

给开发者看的知新正式站监控，地址 `https://monitor.orsonjyu.space`，要密码。网站上没有任何入口。

## 看什么

| 数据 | 为什么看 |
|---|---|
| 今天和每小时的 token，按模型、按用途拆开，附估算花费 | 钱花在哪个功能上，预算够不够 |
| 三家模型服务还剩多少额度、约还能跑几轮知新 | 知新按 Gemini → OpenAI-Eric → OpenAI 的顺序用，前一家用完就换下一家 |
| 知新今天跑了几轮（全站每天 30 轮，北京 08:00 恢复）、被拒几次 | 全站共用，用光了评委就用不了知新整理 |
| 模型切换次数 | 主模型额度用完或被限流的早期信号 |
| 知新每轮平均耗时和 token | 发现异常的轮次 |
| 知乎开放接口主号、备用号各类剩余额度 | 问题发现每天 100 次最紧，用光了猜你想答和配提问会出错 |
| 知乎接口报错次数 | 知乎那边出问题时能看到 |
| 新会话、知乎登录、AI 连接次数 | 评委来没来；人气奖也算登录人数 |
| 近 7 天按天汇总 | 看趋势 |

请求数和 5xx 错误率不在这里：拿不到正式站账号的分析数据权限，面板上放了 Cloudflare 后台指标页的链接。

## 怎么工作

- 正式站（`prototype/worker/monitor.js`）按 UTC 小时把计数累计到一个专用的 Durable Object，留 8 天。隐藏地址 `/internal/metrics` 只认 `MONITOR_TOKEN`，没带或不对都是 404。
- 这个面板是部署在 orsonjyu 自己账号上的另一个 Worker：每半小时（整点和半点）用同一个 `MONITOR_TOKEN` 取一次数据存进 KV，打开页面时读 KV，不直接打正式站。
- 花费按官网标准价估算，价格写在 `dashboard.html` 开头的 `PRICES`，换模型或调价时改这里。
- 三家模型服务的额度写在 `dashboard.html` 的 `BUDGETS`（Gemini 每月上限 ¥2,000、OpenAI-Eric $30、OpenAI $5，2026-12-07 用户提供）。面板从 `BUDGET_FROM` 那个小时起按记录的用量估算扣减；充值或改上限时改 `limit`、`spent` 和 `BUDGET_FROM`，重新部署面板。

## 部署

登录的 Cloudflare 能看到两个账号，部署前先指定自己的账号：

```sh
cd monitor
export CLOUDFLARE_ACCOUNT_ID=<自己账号的 ID>
npx wrangler deploy
npx wrangler secret put DASH_PASSWORD   # 面板密码
npx wrangler secret put MONITOR_TOKEN   # 和正式站、仓库 Secret 里的同一个值
```

`MONITOR_TOKEN` 存在三处，要一起换：GitHub 仓库 Secret（部署正式站时随代码写进去）、正式站 Worker、这个面板 Worker。

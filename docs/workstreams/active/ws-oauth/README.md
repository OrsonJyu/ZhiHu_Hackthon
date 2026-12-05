---
id: ws-oauth
type: workstream
status: active
aliases: [OAuth, 知乎登录, 知乎 OAuth, zhihu login]
related: [hackathon-s3, ws-topic-selection]
---

# 接入知乎 OAuth 登录

更新：2026-12-05。

## 目标

作品支持“用知乎登录”：读取登录用户的基础信息，以及创作列表（标题 + 摘要）、关注、近期收藏。登录人数计入人气奖，官方推荐 Demo 带 OAuth。赛事规则见 [HACKATHON](../../../HACKATHON.md)。

## 现状

12-05 已领到 App ID / App Key（项目只存了草稿、没发布就有）。登录接进了线上网页的 Cloudflare Worker：`prototype/worker/zhihu-login.js`，网页欢迎页、顶栏和设置面板都有入口，说明见 [prototype](../../../../prototype/README.md) 的“知乎登录”一节。回调地址定为 `https://zhihu.tanghao.space/auth/zhihu/callback`。12-05 已部署到 zhihu.tanghao.space，用真实知乎账号联调登录成功（昵称、头像能显示）。

`server/` 是最早写的 Node 版（为 AI Works 准备），协议和安全做法一样；网页改部署在 Cloudflare 后，线上用的是 Worker 版。

- Worker 版：`prototype/worker/zhihu-login.js`，测试 `tests/zhihu-login.test.js`。
- Node 版代码：`server/`（入口 `server/index.js`），页面 `public/index.html`，测试 `tests/`。
- 配置模板：[.env.example](../../../../.env.example)。`.env` 不进 Git。
- 本地试跑：`npm run dev:mock`，打开 `http://localhost:3000`，用内置的假知乎走完登录。数据全是虚构的。
- 测试：`npm test`，覆盖授权、回调、会话、登出、过期、拒绝授权、重放、开放跳转和配置错误。

## 要求

协议依据官方 `zhihu-cli` Skill 0.7.5 的 `references/hackathon-oauth.md`、`oauth.md`、`hackathon-user-profile-api.md`、`user-api.md`。

- App Key、Access Secret、OAuth Token 只在服务端，不进源码、URL、日志、前端响应、截图和视频。
- 回调参数实测叫 `authorization_code`，换 Token 时作为 `code` 提交；同时兼容 `code`。
- 回调不回传 `state`。我们照样发 `state`，回传了就校验；另外在登录开始时发一个 10 分钟有效的 HttpOnly Cookie，回调必须由同一个浏览器带着它回来，且只能用一次。这能挡住“把别人的回调链接塞给你”式的登录 CSRF，但不等于完整的 `state` 校验。
- 没有 refresh token，Token 约 1 小时过期。会话比 Token 早 30 秒结束，过期后清掉会话，等用户主动重新登录。
- 鉴权失败时停止读取，不切换到 Access Secret 所属账号。用户数据接口报鉴权失败时，先用 `/user` 判断是用户 Token 过期还是服务端 Secret 错了，前者踢下线，后者返回 502、不踢人。
- `/user` 的 `uid` 是 int64，会超过 JS 安全整数，解析时无损保留为字符串。
- 成功体可能在顶层，也可能包在 `data` 里；业务码 `20000` 表示成功，不当错误。
- `redirect_uri` 必须和登记值逐字一致。服务按 `ZHIHU_OAUTH_REDIRECT_URI` 的路径接收回调，所以只要改这一个变量。

## 技术选择

- Node.js（≥ 20.12），只用标准库，没有第三方依赖。理由：AI Works 支持“前端 + Node 后端”、上传源码 ZIP 部署，零依赖省掉安装步骤；评委也能直接读懂。
- 会话存在进程内存里。AI Works 不支持数据库，单进程够用；进程重启后用户要重新登录。将来多实例部署时，把 `server/sessions.js` 换成共享存储。
- 第三方组件：无。参考资料：官方 `zhihu-cli` Skill 文档，以及其中记录的往届“知乎 2077”实测协议偏差。

## 接口

| 路径 | 作用 |
|---|---|
| `GET /auth/zhihu/login?return_to=/xx` | 跳到知乎授权页 |
| `GET /auth/zhihu/callback`（跟随配置） | 换 Token、读用户、建会话 |
| `POST /auth/logout` | 退出 |
| `GET /api/me` | 登录状态和基础信息（不含邮箱、手机号） |
| `GET /api/me/contents`、`/followees`、`/collections` | 登录用户的创作列表、关注、近期收藏；需要 `ZHIHU_ACCESS_SECRET` |

## 待办

- [x] 建队、建项目，领 App ID / App Key（12-05，草稿项目即可）。
  - 官方技术指南（[快照](../../../../cloudfiles/official/tech-guide-2026-12-05.md)）：App ID 和 OAuth App Key 在黑客松项目广场的作品提交通道开启后领取，入口 `https://www.zhihu.com/hackathon?activity_code=zhihu_hackathon_2026_p3`。登录失败先查两点：授权的知乎账号要绑手机号并实名认证；`redirect_uri` 和登记的回调地址逐字一致（协议、域名、参数）。指南示例里“把密钥写进项目源码”不照做，密钥仍只放服务端。
- [x] 在项目编辑页「知乎登录回调地址」填 `https://zhihu.tanghao.space/auth/zhihu/callback`。
- [x] 用 `npx wrangler secret put` 配 `ZHIHU_OAUTH_APP_ID`、`ZHIHU_OAUTH_APP_KEY`，部署。
- [x] 用真实账号登录一次（12-05 成功）。
- [x] 定最终提交的域名：zhihu.tanghao.space（12-05，D007），回调地址不用改。
- [ ] 准备绑定手机、完成实名认证的 OAuth 测试账号（不用个人主号）。
- [ ] 用公网回调实际授权一次，测登录、退出、拒绝授权、过期；记录拒绝授权时知乎实际回什么参数。
- [ ] 确认 AI Works 的 Node 版本、启动命令和环境变量注入方式。
- [x] 把登录接进主页面（Worker 版，12-05）。
- [ ] 登录后读创作列表、收藏、关注：代码已接上（`/api/guess` 和调 agent 时绑定），只用假接口测过；部署后用真实登录看 `/api/guess` 返回的 `probe`。

## 开发日志

- 2026-11-28：写好 OAuth 后端、假知乎和 26 个测试；本地 Mock 模式用浏览器走通登录、读创作列表、退出。还没有真实联调。
- 2026-12-05：领到 App ID / App Key。把登录移植进 Cloudflare Worker（`prototype/worker/zhihu-login.js`），Token 存 Durable Object，网页加欢迎页登录、顶栏头像昵称和设置面板退出；不登录也能用。16 个 Mock 测试通过，`wrangler dev` 本机模拟授权在浏览器里走通登录、退出、拒绝授权、暂不登录和没配凭证五种情况。待配 Secret、部署后用真实账号联调。
- 2026-12-05：部署（版本 813646cf）并配好 Secret 后实测，跳到知乎授权页正常，但回调换 Token 失败：Workers 里把 `fetch` 当成对象的方法调用会报 `TypeError: Illegal invocation`，Node 测试里不报所以没发现。已修，测试里的假 fetch 也改成同样会报错；用本机 workerd 加假知乎（走真实 `fetch`）跑通登录、读用户和退出。另外知乎出错时常是 HTTP 200 加 `{"code": 20001, "data": "说明"}`，日志现在会记下错误码和说明。
- 2026-12-05：修好后重新部署，用户用真实知乎账号登录成功，顶栏显示头像和昵称。还没测：拒绝授权时知乎回什么、Token 一小时后过期的表现。
- 2026-12-05：登录凭证接到两处（分支 claude/project-thread-zzhzbd，未部署）：首页的“猜你想答”（`GET /api/guess`，读创作列表、收藏、关注后搜知乎，按账号缓存 6 小时，返回里带 `probe`）；网页调服务端 agent 时把凭证绑到会话。本机用假的知乎接口和模拟登录走通，真实凭证要部署后测。
- 2026-12-05：登录从可选改成必须（D010）：网页没登录时停在欢迎页，退出回欢迎页；面板里、直接打开文件、服务端没配凭证时不拦。只是网页上的门，接口没有加登录校验。本机用模拟登录走过。
- 2026-12-06：加测试站 test.zhihu.tanghao.space（D022）。用户确认知乎项目的回调地址只能填一个，所以测试站也用正式站的回调：测试站开始登录时在 `zhihu.tanghao.space` 域名上种一个 10 分钟的转交 Cookie，正式站回调看到它就原样 302 转给 `ZHIHU_OAUTH_RELAY_TO`（只认本域名的子域名、HTTPS），测试站自己换 Token；正式站开始登录时清掉转交 Cookie。`tests/zhihu-login-relay.test.js` 6 项用两站的假浏览器走通，真实知乎上还没试。

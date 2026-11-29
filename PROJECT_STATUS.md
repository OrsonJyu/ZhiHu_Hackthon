---
phase: 选题与报名
updated: 2026-11-29
next: 建队并拉队友；换有回答历史的账号补测 Access Secret；选定主线功能；12-05 建项目领 OAuth 凭证并用公网回调联调
---

# 项目现状

本文件只写现在的情况，直接改写，过去的版本看 Git 历史。

## 阶段

知乎 OAuth 登录的后端代码、配置模板和 Mock 测试已写好，等领到 App ID / App Key 和定下公网域名后联调，见 [ws-oauth](docs/workstreams/active/ws-oauth/README.md)。

仓库已经建好，赛事规则整理在 [HACKATHON](docs/HACKATHON.md)。选题在 [ws-topic-selection](docs/workstreams/active/ws-topic-selection/README.md) 里推进：有三个候选想法；竞品调研发现 S2 已有作品与 I1 重合，方向已定为面向创作者的 AI 创新（D002），具体功能、Demo 领域和赛道还没定。

关键时间：报名截止 12-04 23:59；作品提交 12-05 10:00 至 12-07 10:00；决赛 12-19 在深圳。

## 最近改动

- 按项目记忆规范 1.4.0 初始化仓库（`software` 模块）。
- 整理官网赛事简介，并存了一份官网内容快照。
- 选题 workstream 拆成索引、调研和方向三页；新增赛道一、三的 11 个发散方向和收敛建议。
- 整理创作者侧探索方向：新选题加受众版本、旧回答更新，两块打算串成一个流程，见 [creator-direction](docs/workstreams/active/ws-topic-selection/creator-direction.md)。
- 新增知乎 OAuth 登录后端（Node.js，无依赖）、`.env.example`、示例页和 26 个 Mock 测试；本地 Mock 模式走通全流程，未做真实联调。
- 文件库连接到 Google Drive 的 Zhihu Hackthon 文件夹，目前为空。
- 新增创作者方向的用户研究（[user-research](docs/workstreams/active/ws-topic-selection/user-research.md)，已按飞书终稿更新：从作者的工作经验出发做选题和旧回答更新）和知乎 CLI 接口实测（[zhihu-cli-test](docs/workstreams/active/ws-topic-selection/zhihu-cli-test.md)）。
- 新开 [ws-submission](docs/workstreams/active/ws-submission/README.md)：参赛配置清单、倒排时间线、测试方案、提交物和提交前检查表。已报名、已入群，还没建队；每日额度已提升到官网数字。
- 新建 [prototype/](prototype/README.md) 文件夹，之后存放网页 Demo，目前只有说明。

## 当前决定

- 选题方向：面向创作者（答主、发帖者）的 AI 创新。

完整记录在 [DECISIONS](docs/DECISIONS.md)。

## 验证

校验脚本通过；`npm test` 通过（Mock，不代表线上联调通过）。

## 限制

暂无。

## 下一步

- 建队并把队友拉进来（单人参赛也要建队），见 [ws-submission](docs/workstreams/active/ws-submission/README.md)。
- 阅读官方技术指南，下载 `zhihu-cli` Skill。
- 12-05 建项目后领 OAuth 凭证，用公网 HTTPS 回调实际联调，见 [ws-oauth](docs/workstreams/active/ws-oauth/README.md)。
- 在创作者方向下选定功能、Demo 领域和赛道；确认 OAuth 能读到哪些创作数据；然后写产品说明计划书。

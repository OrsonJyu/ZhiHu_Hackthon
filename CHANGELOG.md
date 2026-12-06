# 更新记录

本文件只追加，最新版本在最上面。版本由 `python3 scripts/release.py` 发布；想手写说明，就在最上面加 `## 未发布` 一节。

## 未发布

- 仓库公开前整理：删掉早期的 Node.js 登录后端（`server/`、`public/`、`.env.example`）和本机插件试验（`plugin/`），连同它们的测试；删掉放弃了的点子箱页面和没用到的图标；完成的 workstream 移到 `docs/workstreams/completed/`。
- README 改写成给评委看的项目介绍，附两条路径、三段策略、技术架构三张流程图。
- 网页接上可选的知乎登录（Cloudflare Worker 版）：登录、回调、退出、查当前用户四个接口，Token 存在服务端的 Durable Object，浏览器只拿 HttpOnly Cookie；欢迎页、顶栏和设置面板加入口；附本机 Mock 和测试。尚未和真实知乎联调。
- 新增知乎 OAuth 登录后端（Node.js，无第三方依赖）：登录、回调、会话、登出、登录用户基础信息和创作列表；附配置模板、示例页、假知乎和自动化测试。尚未和真实知乎联调。

## 0.1.0 - 2026-11-22

- 初始化项目。

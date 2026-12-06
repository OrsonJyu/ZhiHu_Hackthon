# 计划书配图

[产品说明计划书](https://my.feishu.cn/docx/G2mMdCK2CoYogax1eP1caDAqn5d)里的九张图。2026-12-07 放进飞书：六张替换原来的【配图 1】到【配图 6】占位，另加两张实机截图和一张“知新自己整理”的图，每张带一行图注。除 `fig3-real.png`、`fig4-real.png` 外，图里的人物“刘看山”和内容都是虚构的示例数据；这两张实机截图是用户自己的知乎账号和经历。

| 图 | 内容 | 来源 |
|---|---|---|
| `fig1.png` | 首页：左边是经历列表，右边是展开的提问卡 | 截图 |
| `fig2.png` | 三段策略：收集、配提问、取细节，来源分类和用到的知乎数据 | `src/fig2.html` |
| `fig3.png` | ChatGPT 和知新网页并排，经历同步出现（示意） | `src/fig3.html`，右边嵌的是 `fig1.png` |
| `fig3-real.png` | 实机录屏截图，放在 `fig3.png` 下面：Codex 交来的 8 条经历已出现在知新网页上，还在挑提问 | 用户 12-07 00:34 的实机录屏第 8 分 40 秒，裁掉了 macOS 菜单栏 |
| `fig4.png` | 回答页：左边是提问卡，右边是分好部分的细节 | 截图 |
| `fig4-real.png` | 实机录屏截图，放在 `fig4.png` 下面：Codex 取回 4 部分细节，回答页左边是提问卡，右边是分好部分的细节 | 同一段实机录屏第 13 分 14 秒，裁掉了 macOS 菜单栏。队友评论 `fig4.png` 和前面的虚构图重复，用户要求补一张实机的 |
| `fig5.png` | 架构图 | `src/fig5.html` |
| `fig7.png` | 没连自己的 AI 时知新自己整理：正在整理和整理完两屏，下面是内置整理程序的流程；放在第三节“没连自己的 AI 时”那段下面 | `src/fig7.html`，两屏是演示服务里“没接自己的 AI、只接 Notion 和 flomo”的两个会话的截图 |
| `fig6.png` | 三类人走向知乎、新回答再带出下一位作者的循环图 | `src/fig6.html` |

- **截图**：用宣传视频分支 `OrsonJyu/promo-video-final` 的演示服务（`outcomes/promo-video/tools/demo-server.mjs`，存储、知乎和知乎登录都是假的），页面和服务端换成 main 上 40adda0 的 `prototype/`。Chrome 1440 宽、两倍清晰度；时区设成 Europe/Berlin，问候语才是“晚上好”。`fig4.png` 在第一部分下面替作者写了一句，隐藏了底部的复制栏。
- **示意图**：在浏览器里打开 `src/` 下的页面，截 `#fig` 元素，两倍清晰度。配色取自网页的 `--paper`、`--ink`、`--claim`。
- `fig3.png` 左边的 ChatGPT 对话是画出来的，不是真实截图，图上写明了“示意”；下面紧跟一张实机截图 `fig3-real.png`。

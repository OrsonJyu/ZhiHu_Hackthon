# 计划书配图

[产品说明计划书](https://my.feishu.cn/docx/G2mMdCK2CoYogax1eP1caDAqn5d)里的六张图。2026-12-07 放进飞书，替换原来的【配图 1】到【配图 6】占位，每张带一行图注。图里的人物“刘看山”和内容都是虚构的示例数据。

| 图 | 内容 | 来源 |
|---|---|---|
| `fig1.png` | 首页：左边是经历列表，右边是展开的提问卡 | 截图 |
| `fig2.png` | 三段策略：收集、配提问、取细节，来源分类和用到的知乎数据 | `src/fig2.html` |
| `fig3.png` | ChatGPT 和知新网页并排，经历同步出现（示意） | `src/fig3.html`，右边嵌的是 `fig1.png` |
| `fig4.png` | 回答页：左边是提问卡，右边是分好部分的细节 | 截图 |
| `fig5.png` | 架构图 | `src/fig5.html` |
| `fig6.png` | 三类人走向知乎、新回答再带出下一位作者的循环图 | `src/fig6.html` |

- **截图**：用宣传视频分支 `OrsonJyu/promo-video-final` 的演示服务（`outcomes/promo-video/tools/demo-server.mjs`，存储、知乎和知乎登录都是假的），页面和服务端换成 main 上 40adda0 的 `prototype/`。Chrome 1440 宽、两倍清晰度；时区设成 Europe/Berlin，问候语才是“晚上好”。`fig4.png` 在第一部分下面替作者写了一句，隐藏了底部的复制栏。
- **示意图**：在浏览器里打开 `src/` 下的页面，截 `#fig` 元素，两倍清晰度。配色取自网页的 `--paper`、`--ink`、`--claim`。
- `fig3.png` 左边的 ChatGPT 对话是画出来的，不是真实截图，图上写明了“示意”。有真实录屏时换成截图。

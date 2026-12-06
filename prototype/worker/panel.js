// 插件的对话旁面板：ChatGPT 桌面应用里装了「知新」插件后，面板开在对话旁边。
// 面板里放的就是网页本身（prototype/index.html），只在前面塞一小段开场数据：这个安装自己的令牌和服务器地址。
// 网页看到这段数据就进入面板模式：不用登录和连接，页面上要对 AI 说的话一点就直接发进当前对话。
// 面板是一段放在 iframe 里的 HTML（MCP Apps 标准），和宿主用 postMessage 上的 JSON-RPC 说话，这部分代码在网页里：
//   ui/initialize 握手 → ui/message 把一句话直接发进当前对话 → ui/open-link 打开知乎链接。
// 格式依据（2026-12-01 逐字读过）：
//   MCP Apps：https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx
//   OpenAI 的扩展（面板入口、发消息的去向）：https://github.com/openai/mcp-extensions/blob/main/docs/spec.md
// 2026-12-01 在真实应用的 Codex 对话里实测：面板自动开在对话旁，ChatGPT 能经插件写入经验和题，面板读得到状态。

export const PANEL_URI = "ui://zhihu-topics/panel";
export const PANEL_MIME = "text/html;profile=mcp-app";
export const PANEL_TOOL = "open_topic_panel";
export const PANEL_STATE_TOOL = "get_panel_state";
// ChatGPT 一调用这个工具（开始找题），宿主就把面板显示出来：作者不用自己去找入口
export const PANEL_BOUND = "start_topic_search";

const empty = { type: "object", properties: {}, additionalProperties: false };

// 只在插件用的地址（/mcp/<令牌>/panel）下出现，网页和别的连接器看不到这两个工具
export const PANEL_TOOLS = [
  {
    name: PANEL_TOOL,
    title: "知新",
    description: "打开「知新」面板。只在用户要求打开面板时调用；找提问请用 start_topic_search。",
    inputSchema: empty,
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: PANEL_URI }, "openai/ui": { entrypoints: [{ type: "thread" }] } },
  },
  {
    name: PANEL_STATE_TOOL,
    title: "读面板状态",
    description: "面板自己用：读网页要显示的数据。",
    inputSchema: empty,
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: PANEL_URI, visibility: ["app"] } },
  },
];

/* 插件地址下的工具表：原来的工具照旧，开始找提问那个带上面板，再加面板自己的两个 */
export const withPanel = tools => [...tools.map(t => (t.name === PANEL_BOUND ? { ...t, _meta: { ...t._meta, ui: { resourceUri: PANEL_URI } } } : t)), ...PANEL_TOOLS];

export const panelResource = origin => ({
  uri: PANEL_URI,
  name: "topic_panel",
  title: "知新",
  mimeType: PANEL_MIME,
  // cdnjs：上传 PDF、Word、PPT 时网页从这里载入 pdf.js、JSZip 取文字
  _meta: { ui: { csp: { connectDomains: [origin], resourceDomains: ["https://cdnjs.cloudflare.com"] }, prefersBorder: false } },
});

/* 面板内容：整份网页，加一段开场数据。令牌只出现在发给这个安装的这一份里 */
export function panelPage(html, token, origin) {
  const boot = JSON.stringify({ token, origin, tool: PANEL_STATE_TOOL, bound: PANEL_BOUND }).replace(/</g, "\\u003c");
  const tag = `<script>window.JXT_PANEL = ${boot};</script>`;
  const at = html.indexOf("</head>");
  return at < 0 ? tag + html : html.slice(0, at) + tag + "\n" + html.slice(at);
}

/* 取不到网页时的替身：只留一个去网页的链接 */
export function panelFallback(token, origin) {
  const link = `${origin}/#s=${token}`;
  return `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>知新</title>
<style>body { margin: 0; min-height: 100vh; display: grid; place-content: center; font: 15px/1.7 -apple-system, "PingFang SC", system-ui, sans-serif; color-scheme: light dark; } a { color: inherit; }</style>
</head>
<body><a href="${link}" target="_blank" rel="noopener">打开知新网页 ↗</a></body>
</html>`;
}

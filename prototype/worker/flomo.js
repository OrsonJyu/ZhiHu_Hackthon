// flomo：经 flomo 官方的远程 MCP（https://flomoapp.com/mcp）读作者的笔记。授权照 MCP 的标准做法：flomo 支持动态注册客户端，
// 每次点“连接”先注册一个公开客户端（没有密钥，不用在哪里登记或配 Secret），再带 PKCE 去 flomo 的授权页。
// 授权地址取自 https://flomoapp.com/.well-known/oauth-authorization-server（2026-12-06）。flomo 要求 PRO 或 MAX 会员才能连 MCP。
// 授权范围只有一个 "mcp"，连写笔记的工具也在里面；知新只调只读的 memo_search。
// 工具名和参数官方文档没写，来自第三方项目 imjszhang/js-knowledge-flomo 的 cli/lib/flomo-mcp-client.js，没用真的 flomo 账号核对过。
const BASE = "https://flomoapp.com";
const MCP = BASE + "/mcp";
const AUTHORIZE = "https://v.flomoapp.com/integration/grant";
export const FLOMO_CALLBACK = "/api/flomo/callback";

// memo_search 返回的结构官方没写：是笔记列表就整理成日期、标签和正文；认不出来就把文字原样给出去（raw）
export function flomoMemos(found) {
  const list = [found, found?.memos, found?.data, found?.items, found?.results].find(Array.isArray) || [];
  const memos = list.map(m => ({
    date: String(m?.created_at || m?.createdAt || "").slice(0, 10),
    ...(Array.isArray(m?.tags) && m.tags.length ? { tags: m.tags.slice(0, 5) } : {}),
    text: String(m?.content ?? m?.text ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 600),
  })).filter(m => m.text).slice(0, 20);
  return { memos, raw: memos.length ? "" : String(found?.text || "").trim().slice(0, 6000) };
}

const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// origin 是这次请求的站点：回调地址跟着站点走，测试站、正式站、本地都不用另外配。在闹钟里跑 agent 时不传，只用 call
export function flomoClient(origin = "", doFetch = fetch) {
  const redirect = origin + FLOMO_CALLBACK;
  const send = (path, body, type = "application/x-www-form-urlencoded") => doFetch(BASE + path, {
    method: "POST", headers: { "Content-Type": type, Accept: "application/json" }, body,
    redirect: "manual", signal: AbortSignal.timeout(10000),
  });
  // 一个访问令牌一个 MCP 会话：先 initialize，服务器给了 Mcp-Session-Id 就带上（不给就是无状态的，照样能调）
  const sessions = new Map();
  async function rpc(token, method, params, headers = {}) {
    const r = await doFetch(MCP, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      redirect: "manual", signal: AbortSignal.timeout(30000),
    });
    // 401：令牌过期或作者在 flomo 里断开了。调用方据此请作者重新连接
    if (!r.ok) throw Object.assign(new Error(`flomo MCP 请求失败 ${r.status}`), { status: r.status });
    const raw = await r.text();
    // 可能直接回 JSON，也可能按 SSE 回 data: 行
    const msg = raw.trim().startsWith("{") ? JSON.parse(raw)
      : raw.split("\n").filter(l => l.startsWith("data:")).map(l => JSON.parse(l.slice(5))).find(m => m.id === 1);
    if (!msg || msg.error) throw new Error(`flomo MCP 出错 ${msg?.error?.code ?? "no result"}`);
    return { result: msg.result, session: r.headers.get("Mcp-Session-Id") };
  }
  async function open(token) {
    const { result, session } = await rpc(token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "zhixin", version: "0.1.0" } });
    const headers = { "MCP-Protocol-Version": result?.protocolVersion || "2025-06-18", ...(session ? { "Mcp-Session-Id": session } : {}) };
    await doFetch(MCP, {
      method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }), redirect: "manual", signal: AbortSignal.timeout(10000),
    });
    return headers;
  }
  return {
    configured: true,
    redirect,
    // shortcut: 每次点“连接”都注册一个新客户端；flomo 那边客户端堆多了再按站点缓存 client_id
    async prepare() {
      const r = await send("/oauth/register", JSON.stringify({
        client_name: "知新", redirect_uris: [redirect], grant_types: ["authorization_code"], response_types: ["code"], token_endpoint_auth_method: "none",
      }), "application/json");
      const d = await r.json().catch(() => ({}));
      if (!r.ok || typeof d.client_id !== "string" || !d.client_id) throw new Error(`flomo 注册客户端失败 ${r.status}`);
      return { client: d.client_id, verifier: base64url(crypto.getRandomValues(new Uint8Array(32))) };
    },
    async authorize(state, installed, { client, verifier }) {
      const challenge = base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
      return AUTHORIZE + "?" + new URLSearchParams({
        response_type: "code", client_id: client, redirect_uri: redirect, state, scope: "mcp", resource: MCP, code_challenge: challenge, code_challenge_method: "S256",
      });
    },
    // 存访问令牌和客户端 id（作废令牌时要用）
    // shortcut: 不存 refresh_token，过期就请作者重新连接；flomo 没写令牌多久过期，真连上看 expires_in 再定要不要续期
    async exchange(code, { client, verifier }) {
      const r = await send("/oauth/token", new URLSearchParams({ grant_type: "authorization_code", code, client_id: client, redirect_uri: redirect, code_verifier: verifier, resource: MCP }));
      const d = await r.json().catch(() => ({}));
      // 只带状态码和 OAuth 的错误码，不带凭证
      if (!r.ok || typeof d.access_token !== "string" || !d.access_token) throw new Error(`flomo 授权失败 ${r.status} ${d.error || ""}`.trim());
      return { token: d.access_token, client };
    },
    async revoke({ token, client }) {
      await send("/oauth/revoke", new URLSearchParams({ token, token_type_hint: "access_token", client_id: client }));
    },
    // 调 flomo MCP 的一个工具。结果是 JSON 就解析，不是就原样返回文字。工具自己报的错返回 {error}
    async call({ token }, name, args) {
      if (!sessions.has(token)) sessions.set(token, open(token).catch(e => { sessions.delete(token); throw e; }));
      const { result } = await rpc(token, "tools/call", { name, arguments: args }, await sessions.get(token));
      const text = (result?.content || []).filter(c => c.type === "text").map(c => c.text).join("\n");
      if (result?.isError) return { error: "flomo 报错：" + text.slice(0, 500) };
      if (result?.structuredContent) return result.structuredContent;
      try { return JSON.parse(text); } catch (e) { return { text }; }
    },
  };
}

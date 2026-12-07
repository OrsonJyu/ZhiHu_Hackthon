// 知新的开发者监控面板，部署在 orsonjyu 自己的 Cloudflare 账号（monitor.orsonjyu.space），和正式站分开。
// 每半小时（整点和半点）用 MONITOR_TOKEN 去正式站的隐藏地址（prototype/worker/monitor.js）取一次数据，存进 KV；打开页面时读这份，不直接打正式站。
// 整个面板要先过 HTTP Basic 密码（DASH_PASSWORD，用户名随意）。
import page from "./dashboard.html";

const SNAP = "snapshot", ERR = "last-error";

async function pull(env) {
  try {
    const res = await fetch(env.SOURCE_URL, { headers: { Authorization: "Bearer " + env.MONITOR_TOKEN } });
    if (!res.ok) throw new Error(`正式站返回 HTTP ${res.status}`);
    await env.SNAP.put(SNAP, JSON.stringify({ ...(await res.json()), pulledAt: Date.now() }));
    await env.SNAP.delete(ERR);
  } catch (e) {
    await env.SNAP.put(ERR, JSON.stringify({ at: Date.now(), message: String(e.message || e) }));
  }
}

// 只比密码；逐字节比较不提前退出
function authorized(request, password) {
  const header = request.headers.get("Authorization") || "";
  if (!password || !header.startsWith("Basic ")) return false;
  let given = "";
  try { given = atob(header.slice(6)).split(":").slice(1).join(":"); } catch (e) { return false; }
  let diff = given.length ^ password.length;
  for (let i = 0; i < password.length; i++) diff |= (given.charCodeAt(i) || 0) ^ password.charCodeAt(i);
  return diff === 0;
}

export default {
  async fetch(request, env) {
    if (!authorized(request, env.DASH_PASSWORD)) {
      return new Response("需要密码", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="zhixin-monitor", charset="UTF-8"' } });
    }
    const { pathname } = new URL(request.url);
    const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
    const refresh = pathname === "/refresh" && request.method === "POST";
    if (pathname === "/data.json" || refresh) {
      // 第一次打开时先取一次；点“立即刷新”时也取，但一分钟内只取一次，免得连点打到正式站
      const last = (await env.SNAP.get(SNAP, "json"))?.pulledAt;
      if (!last || (refresh && Date.now() - last > 60e3)) await pull(env);
      const [snap, err] = await Promise.all([env.SNAP.get(SNAP, "json"), env.SNAP.get(ERR, "json")]);
      return Response.json({ snapshot: snap, error: err }, { headers });
    }
    if (pathname === "/") return new Response(page, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
    return new Response("not found", { status: 404, headers });
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(pull(env)); },
};

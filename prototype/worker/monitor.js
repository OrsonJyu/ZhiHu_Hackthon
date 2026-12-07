// 开发者监控（只给开发者看，网页上没有入口）：模型用量、知新运行次数、模型切换、知乎接口报错、新会话、知乎登录和 AI 连接，
// 按 UTC 小时累计到一个专用的 Durable Object（metrics），留 8 天。只有带 MONITOR_TOKEN 的 /internal/metrics 读得到，
// 没配或密钥不对就当这个地址不存在（404）。monitor/ 里的 dashboard 每小时取一次。记录失败只留一行日志，不影响正常请求。
export const METRICS_OBJECT = "metrics";
export const MONITOR_PATH = "/internal/metrics";
const KEEP_HOURS = 8 * 24;

export const hourKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 13);

// 三种用量写法：Agents SDK（inputTokens）、Responses（input_tokens）、Chat Completions（prompt_tokens）；缓存命中的输入单独记，价格不同
export function usageCounts(kind, model, u) {
  if (!u) return {};
  const input = u.inputTokens ?? u.input_tokens ?? u.prompt_tokens ?? 0;
  const output = u.outputTokens ?? u.output_tokens ?? u.completion_tokens ?? 0;
  const details = u.inputTokensDetails ?? u.input_tokens_details ?? u.prompt_tokens_details;
  const cached = [details].flat().reduce((a, d) => a + (Number(d?.cached_tokens) || 0), 0);
  const k = `tok|${model}|${kind}|`;
  return { [k + "in"]: input, [k + "cached"]: cached, [k + "out"]: output, [k + "req"]: u.requests ?? 1, [k + "calls"]: 1 };
}

// 把一组计数加进这一小时。env 里没有 SESSIONS（测试、本地脚本）时什么都不做
export async function record(env, counts) {
  if (!env?.SESSIONS?.getByName || !Object.keys(counts).length) return;
  try { await env.SESSIONS.getByName(METRICS_OBJECT).addMetrics(hourKey(), counts); }
  catch (e) { console.error("metrics failed", e?.name); }
}

// 在 metrics 这个 Durable Object 里运行：加计数；每小时第一次写时删掉 8 天前的
export async function addMetrics(storage, hour, counts) {
  const key = "h:" + hour, row = (await storage.get(key)) || {};
  if (!Object.keys(row).length) {
    const old = await storage.list({ prefix: "h:", end: "h:" + hourKey(Date.now() - KEEP_HOURS * 3600e3), limit: 128 });
    if (old.size) await storage.delete([...old.keys()]);
  }
  for (const [k, v] of Object.entries(counts)) if (Number.isFinite(v) && v) row[k] = (row[k] || 0) + v;
  await storage.put(key, row);
}
export async function readMetrics(storage) {
  return Object.fromEntries([...(await storage.list({ prefix: "h:" }))].map(([k, v]) => [k.slice(2), v]));
}

// /internal/metrics：密钥对才返回数据，否则返回 null，由调用方按普通的 404 处理
export async function monitorResponse(request, env, read) {
  if (new URL(request.url).pathname !== MONITOR_PATH || request.method !== "GET" || !env.MONITOR_TOKEN) return null;
  const enc = new TextEncoder(), got = enc.encode(request.headers.get("Authorization") || ""), want = enc.encode("Bearer " + env.MONITOR_TOKEN);
  // 逐字节比较不提前退出，比较时间不随猜对几位变化
  let diff = got.length ^ want.length;
  for (let i = 0; i < want.length; i++) diff |= (got[i] ?? 0) ^ want[i];
  if (diff) return null;
  return Response.json({ at: Date.now(), ...(await read()) }, { headers: { "Cache-Control": "no-store" } });
}

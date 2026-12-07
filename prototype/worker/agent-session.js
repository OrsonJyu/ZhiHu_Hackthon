import { SessionStore, TTL_MS } from "./store.js";

export const DAILY_AGENT_RUNS = 30;
// 一轮最多 10 分钟：推理强度 medium、30 轮（找提问最多 4 次、读回答最多 5 个）要这么久；Durable Object 的闹钟一次最多跑 15 分钟
const RUN_MS = 600000;

export async function reserveAgentRun(storage) {
  return storage.transaction(async tx => {
    const day = new Date().toISOString().slice(0, 10);
    const last = await tx.get("agentQuota");
    const count = last?.day === day ? last.count : 0;
    console.log(JSON.stringify({ event: "agent_run", day, count: count + 1, limit: DAILY_AGENT_RUNS, allowed: count < DAILY_AGENT_RUNS }));
    if (count >= DAILY_AGENT_RUNS) return false;
    await tx.put("agentQuota", { day, count: count + 1 });
    return true;
  });
}

// 调用方短暂串行这个入口，模型和工具都在闹钟里运行。
export async function enqueueAgent(storage, input, reserve) {
  const store = new SessionStore(storage);
  const [previous, m] = await Promise.all([storage.get("agent"), store.meta()]);
  if (["queued", "running"].includes(previous?.status)) return { status: 409, error: "知新正在处理，请等这一轮完成。" };
  if (m.created + TTL_MS <= Date.now()) return { status: 409, error: "会话正在清理，请稍后重试。" };
  const pick = input.kind === "writing" ? await storage.get("pick") : null;
  if (input.kind === "writing" && !pick) return { status: 400, error: "请先选一个提问。" };
  if (!(await reserve())) return { status: 429, error: "知新今天的运行次数已用完，请明天再试。" };
  const messages = [...(previous?.messages || []), { role: "user", text: input.message }].slice(-11);
  const id = crypto.randomUUID();
  await storage.transaction(async tx => {
    await tx.put("agent", { id, status: "queued", kind: input.kind, questionId: pick?.id, messages, at: Date.now() });
    await tx.put("meta", { ...m, v: m.v + 1 });
    await tx.setAlarm(Date.now() + 1);
  });
  return {};
}

export async function sessionAlarm(storage, run) {
  const store = new SessionStore(storage);
  const [m, job] = await Promise.all([storage.get("meta"), storage.get("agent")]);
  const remaining = m ? m.created + TTL_MS - Date.now() : 0;
  if (remaining <= 0) { await storage.deleteAll(); return; }
  const expiresAt = m.created + TTL_MS;
  await storage.setAlarm(expiresAt);
  if (job?.status !== "queued" && job?.status !== "running") return;

  let status = "error";
  let reply = "这一轮没有完成。请稍后再试。";
  // 闹钟重试碰到已经开始的任务时只报失败，避免重复花费。
  if (job.status === "queued") {
    const workMs = Math.min(expiresAt - Date.now(), RUN_MS);
    if (workMs <= 0) { await storage.deleteAll(); return; }
    const signal = AbortSignal.timeout(workMs);
    await storage.transaction(async tx => {
      await tx.put("agent", { ...job, status: "running" });
      // 实例中途退出时，闹钟会把停住的运行收尾。
      await tx.setAlarm(Math.min(expiresAt, Date.now() + RUN_MS + 15000));
    });
    await store.bump();
    try {
      const [notionToken, githubToken, feishuToken, flomoToken, googleRefresh, zhihuAuth] = await Promise.all(["notionAccessToken", "githubAccessToken", "feishuAccessToken", "flomoAccessToken", "googleRefreshToken", "zhihuAuthorization"].map(k => storage.get(k)));
      const zhihuToken = zhihuAuth?.expiresAt > Date.now() ? zhihuAuth.token : null;
      const text = await run({ job, store, notionToken, githubToken, feishuToken, flomoToken, googleRefresh, zhihuToken, signal });
      signal.throwIfAborted();
      if (typeof text === "string" && text.trim()) reply = text.trim().slice(0, 2000);
      else reply = "这一轮已完成。";
      status = "done";
    } catch (e) {
      /* 上游错误可能包含凭证或原始素材，只向网页返回通用状态；日志只记错误类型（如 MaxTurnsExceededError），方便看是不是撞了上限 */
      console.error("agent run failed:", e?.name);
    }
  }
  if (Date.now() >= expiresAt) { await storage.deleteAll(); return; }
  await storage.transaction(async tx => {
    const current = await tx.get("agent");
    if (current?.id !== job.id || current.status !== "running") return;
    await tx.put("agent", { ...job, status, messages: [...job.messages, { role: "assistant", text: reply }] });
    await tx.setAlarm(expiresAt);
    const meta = await tx.get("meta");
    await tx.put("meta", { ...meta, v: meta.v + 1 });
  });
}

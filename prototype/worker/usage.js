// 开发者监控：每次调模型后在 Worker 日志里写一行 JSON，在 Cloudflare 后台 Workers Logs 里按 event 筛选、按 model 汇总。网页和接口都不暴露。
// 兼容三种写法：Agents SDK（inputTokens）、Responses 接口（input_tokens）、Chat Completions（prompt_tokens）。
export function logUsage(kind, model, u) {
  if (!u) return;
  const input = u.inputTokens ?? u.input_tokens ?? u.prompt_tokens ?? 0;
  const output = u.outputTokens ?? u.output_tokens ?? u.completion_tokens ?? 0;
  console.log(JSON.stringify({ event: "model_usage", kind, model, input, output, total: input + output, requests: u.requests ?? 1 }));
}

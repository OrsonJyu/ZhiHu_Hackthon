// 猜你想答用的模型：步骤由代码定，只在“归纳主题”和“给提问打分”两处各调一次模型，要它按固定格式返回 JSON。
// 不走 Agents SDK 的多轮对话（那是知新自己整理时用的，见 agent.js）。和它共用同一个模型服务的 Key 和地址。
// 模型和推理强度单独配：GUESS_MODEL_NAME（默认 gpt-6-luna）、GUESS_REASONING_EFFORT（默认 medium）。
// MODEL_API=responses 时走 OpenAI 的 Responses 接口，否则走各家都兼容的 Chat Completions。

import { record, usageCounts } from "./monitor.js";
export class ModelError extends Error {}

/**
 * @param {Record<string, string|undefined>} env
 * @param {{fetch?: typeof fetch}} options
 * @returns {{ name: string, json(name: string, instructions: string, input: unknown, schema: object): Promise<any> } | null}
 */
export function guessModel(env, { fetch: doFetch = fetch } = {}) {
  if (!env.MODEL_API_KEY || !env.MODEL_BASE_URL) return null;
  const base = env.MODEL_BASE_URL.replace(/\/+$/, "");
  const model = env.GUESS_MODEL_NAME || "gpt-6-luna";
  const effort = env.GUESS_REASONING_EFFORT || "medium";
  const maxTokens = Number(env.GUESS_MAX_TOKENS) || 8000;
  const responses = env.MODEL_API === "responses";

  async function post(path, body) {
    let res, data;
    try {
      res = await doFetch(base + path, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.MODEL_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
      });
      data = await res.json();
    } catch (e) {
      throw new ModelError("连不上模型服务，或者返回的不是 JSON。");
    }
    if (!res.ok) throw new ModelError(`模型服务返回错误（HTTP ${res.status}）：${String(data?.error?.message || "").slice(0, 120)}`);
    return data;
  }

  return {
    name: model,
    async json(name, instructions, input, schema) {
      const text = typeof input === "string" ? input : JSON.stringify(input);
      let out;
      if (responses) {
        const data = await post("/responses", {
          model, instructions, input: text, max_output_tokens: maxTokens,
          ...(effort ? { reasoning: { effort } } : {}),
          text: { format: { type: "json_schema", name, schema, strict: true } },
        });
        await record(env, usageCounts("guess:" + name, model, data.usage));
        out = (data.output || []).flatMap(o => o.content || []).find(c => c.type === "output_text")?.text;
      } else {
        const data = await post("/chat/completions", {
          model, max_tokens: maxTokens,
          messages: [{ role: "system", content: instructions }, { role: "user", content: text }],
          response_format: { type: "json_schema", json_schema: { name, schema, strict: true } },
        });
        await record(env, usageCounts("guess:" + name, model, data.usage));
        out = data.choices?.[0]?.message?.content;
      }
      try { return JSON.parse(out); }
      catch (e) { throw new ModelError("模型没有按格式返回。"); }
    },
  };
}

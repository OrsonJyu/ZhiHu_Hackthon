// 用真实 Key 检查知新的三家模型服务（D025）各自能不能跑通：一次只配一家，走和线上一样的 runAgent，配置读 prototype/wrangler.jsonc 的正式站 vars。
// 由 .github/workflows/model-check.yml 手动运行，Key 来自仓库 Secret；没配 Key 的那家跳过。每家只发一句话，花费很少。
import { createRequire } from "node:module";
import { runAgent } from "../prototype/worker/agent.js";

const { unstable_readConfig } = createRequire(new URL("../prototype/", import.meta.url))("wrangler");
const { vars } = unstable_readConfig({ config: new URL("../prototype/wrangler.jsonc", import.meta.url).pathname });
const SERVICES = { MODEL2: "Gemini", MODEL3: "OpenAI-Eric", MODEL: "OpenAI" };
let failed = 0;

for (const [p, name] of Object.entries(SERVICES)) {
  const key = process.env[p + "_API_KEY"];
  if (!key) { console.log(`- ${name}（${p}）：仓库 Secret 里没有 ${p}_API_KEY，跳过`); continue; }
  const env = { ...Object.fromEntries(Object.entries(vars).filter(([k]) => k.startsWith(p + "_"))), [p + "_API_KEY"]: key };
  const started = Date.now();
  try {
    const reply = await runAgent(env, {
      job: { kind: "topics", messages: [{ role: "user", text: "这是一次连通性测试，不用整理经历，也不要调用任何工具。直接回复「通了」两个字。" }] },
      // 只发一句话，工具基本用不到；万一模型调了，工具报错会回给模型，不影响检查
      store: { access: async () => ({ files: [] }) }, notionToken: null, zhihuToken: null, signal: AbortSignal.timeout(120000),
    });
    console.log(`- ${name}（${env[p + "_NAME"]}）：通了，${Date.now() - started} ms，回复：${String(reply).slice(0, 40)}`);
  } catch (e) {
    failed++;
    console.log(`- ${name}（${env[p + "_NAME"]}）：没通，${e?.status ?? ""} ${e?.code ?? e?.name ?? ""} ${String(e?.error?.message ?? e?.message ?? "").slice(0, 200)}`);
  }
}
process.exitCode = failed ? 1 : 0;

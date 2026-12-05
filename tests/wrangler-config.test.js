// 检查 prototype/wrangler.jsonc：测试站（env.test）和正式站的配置没有走样。
// wrangler 里 vars 和 durable_objects 不会继承到 env，测试站得再写一遍，这里防止两边改漏。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** 去掉 JSONC 里的注释和结尾多余的逗号（字符串里的 // 不动）。 */
function parseJsonc(text) {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === "\\") out += text[++i];
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else {
      out += ch;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

const config = parseJsonc(readFileSync(new URL("../prototype/wrangler.jsonc", import.meta.url), "utf8"));
const testEnv = config.env?.test;
const DIFFERENT = ["NOTION_REDIRECT_URI", "GOOGLE_REDIRECT_URI", "GITHUB_REDIRECT_URI", "FEISHU_REDIRECT_URI", "ZHIHU_OAUTH_RELAY_TO"];
const host = (url) => new URL(url).host;

test("测试站是另一个 Worker、另一个域名", () => {
  assert.ok(testEnv, "缺 env.test");
  assert.notEqual(testEnv.name, config.name);
  assert.equal(config.routes.length, 1);
  assert.equal(testEnv.routes.length, 1);
  assert.notEqual(testEnv.routes[0].pattern, config.routes[0].pattern);
});

test("测试站的 vars 和正式站同一组项，只有 Notion、Google、GitHub、飞书回调和知乎登录转交不同", () => {
  assert.deepEqual(Object.keys(testEnv.vars).sort(), Object.keys(config.vars).sort());
  for (const [key, value] of Object.entries(config.vars)) {
    if (DIFFERENT.includes(key)) continue;
    assert.equal(testEnv.vars[key], value, `${key} 两边不一样`);
  }
  // Notion、Google、GitHub、飞书能登记多个回调：各回各的域名
  for (const key of ["NOTION_REDIRECT_URI", "GOOGLE_REDIRECT_URI", "GITHUB_REDIRECT_URI", "FEISHU_REDIRECT_URI"]) {
    assert.equal(host(config.vars[key]), config.routes[0].pattern);
    assert.equal(host(testEnv.vars[key]), testEnv.routes[0].pattern);
  }
  // 知乎只能登记一个回调：都是正式站的，正式站转给测试站，测试站不再转
  assert.equal(host(config.vars.ZHIHU_OAUTH_REDIRECT_URI), config.routes[0].pattern);
  assert.equal(host(config.vars.ZHIHU_OAUTH_RELAY_TO), testEnv.routes[0].pattern);
  assert.equal(testEnv.vars.ZHIHU_OAUTH_RELAY_TO, "");
});

test("测试站的 Durable Object 绑定和正式站一样", () => {
  assert.deepEqual(testEnv.durable_objects, config.durable_objects);
});

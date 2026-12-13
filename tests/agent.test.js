import assert from "node:assert/strict";
import { test } from "node:test";
import { handle } from "../prototype/worker/app.js";
import { agentTools, modelServices, runAgent } from "../prototype/worker/agent.js";
import { DAILY_AGENT_RUNS, enqueueAgent, reserveAgentRun, sessionAlarm } from "../prototype/worker/agent-session.js";
import { notionClient } from "../prototype/worker/notion.js";
import { gdriveClient } from "../prototype/worker/gdrive.js";
import { githubClient } from "../prototype/worker/github.js";
import { feishuClient } from "../prototype/worker/feishu.js";
import { flomoClient } from "../prototype/worker/flomo.js";
import { Invalid, SessionStore, TTL_MS } from "../prototype/worker/store.js";
import { ZhihuError, zhihuClient } from "../prototype/worker/zhihu.js";

const ORIGIN = "https://demo.test";
const TOKEN = "zhixinexample000001";
const API = "/api/s/" + TOKEN;
const CALLBACK = "/api/notion/callback";
const PAGE_ID = "12345678-1234-1234-1234-123456789abc";
const ANSWERED_ID = "2081315796362474610";
const NEW_ID = "2094239068095602796";

function storage() {
  const map = new Map();
  let alarm = null, last = Promise.resolve();
  const mock = {
    async get(k) { return structuredClone(map.get(k)); },
    async put(k, v) { map.set(k, structuredClone(v)); },
    async delete(keys) { for (const k of [].concat(keys)) map.delete(k); },
    async deleteAll() { map.clear(); alarm = null; },
    async getAlarm() { return alarm; },
    async setAlarm(at) { alarm = at; },
    transaction(fn) {
      const next = last.then(() => fn(mock));
      last = next.catch(() => {});
      return next;
    },
  };
  return mock;
}

function fixture() {
  const quota = storage(), all = new Map(), notionRequests = [], githubRequests = [], feishuRequests = [], flomoRequests = [], zhihuRequests = [], flomoState = { down: false };
  const notion = notionClient({
    NOTION_CLIENT_ID: "fake-id", NOTION_CLIENT_SECRET: "fake-secret", NOTION_REDIRECT_URI: ORIGIN + CALLBACK,
  }, async (input, options) => {
    const path = new URL(input).pathname;
    notionRequests.push({ path, options });
    if (path.endsWith("/token")) return Response.json({ access_token: "fake-notion-token" });
    if (path.endsWith("/search")) {
      const p = { id: PAGE_ID, properties: { Name: { type: "title", title: [{ plain_text: "审查周记" }] } } };
      return Response.json({ results: [p, ...Array(9).fill({ ...p, id: "other" })] });
    }
    assert.equal(path, "/v1/pages/" + PAGE_ID + "/markdown");
    return Response.json({ markdown: "每次先审测试。".repeat(1000) });
  });
  const github = githubClient({
    GITHUB_CLIENT_ID: "fake-gh-id", GITHUB_CLIENT_SECRET: "fake-gh-secret", GITHUB_REDIRECT_URI: ORIGIN + "/api/github/callback", GITHUB_APP_SLUG: "zhixin-test",
  }, async (input, options) => {
    const url = new URL(input);
    githubRequests.push({ url, options });
    if (url.pathname === "/login/oauth/access_token") return Response.json({ access_token: "fake-github-token", expires_in: 28800 });
    if (url.pathname.startsWith("/applications/")) return new Response(null, { status: 204 });
    if (url.pathname === "/user/installations") return Response.json({ installations: [{ id: 7 }] });
    if (url.pathname === "/user/installations/7/repositories") return Response.json({ repositories: [
      { full_name: "author/old", description: null, pushed_at: "2025-01-01T00:00:00Z" },
      { full_name: "author/notes", description: "笔记", pushed_at: "2026-11-30T00:00:00Z" },
    ] });
    if (url.pathname === "/repos/author/notes/contents") return Response.json([{ path: "review.md", type: "file", sha: "x" }]);
    if (url.pathname === "/repos/author/notes/contents/review.md") return Response.json({ type: "file", encoding: "base64", content: Buffer.from("每次先审测试。").toString("base64") });
    return new Response("{}", { status: url.pathname.endsWith("/expired.md") ? 401 : 404 });
  });
  const feishu = feishuClient({
    FEISHU_APP_ID: "cli_fake", FEISHU_APP_SECRET: "fake-fs-secret", FEISHU_REDIRECT_URI: ORIGIN + "/api/feishu/callback",
  }, async (input, options) => {
    const url = new URL(input);
    feishuRequests.push({ url, options });
    const ok = data => Response.json({ code: 0, msg: "success", data });
    if (url.pathname === "/open-apis/authen/v2/oauth/token") return Response.json({ code: 0, access_token: "fake-feishu-token", expires_in: 7200 });
    if (url.pathname === "/open-apis/drive/v1/files") return ok({ files: [
      { token: "fld1", name: "文件夹", type: "folder" },
      { token: "doxReview", name: "审查周记", type: "docx", modified_time: "1764460800" },
    ] });
    if (url.pathname === "/open-apis/suite/docs-api/search/object") return ok({ docs_entities: [
      { docs_token: "shtX", docs_type: "sheet", title: "表格" },
      { docs_token: "doxOld", docs_type: "docx", title: "旧笔记" },
    ] });
    if (url.pathname === "/open-apis/docx/v1/documents/doxReview/raw_content") return ok({ content: "每次先审测试。" });
    // 飞书出错时 HTTP 状态可能是 200，错误在 code 里
    if (url.pathname === "/open-apis/docx/v1/documents/doxOld/raw_content") return Response.json({ code: 99991677, msg: "token expired" });
    return Response.json({ code: 1770002, msg: "not found" }, { status: 404 });
  });
  const flomo = flomoClient(ORIGIN, async (input, options) => {
    const url = new URL(input), body = options.body && String(options.body);
    flomoRequests.push({ url, options, body });
    if (url.pathname === "/oauth/register") return flomoState.down ? new Response("down", { status: 503 }) : Response.json({ client_id: "flomo-client-1" }, { status: 201 });
    if (url.pathname === "/oauth/token") return Response.json({ access_token: "fake-flomo-token", token_type: "Bearer", expires_in: 3600 });
    if (url.pathname === "/oauth/revoke") return new Response(null, { status: 200 });
    assert.equal(url.href, "https://flomoapp.com/mcp");
    const msg = JSON.parse(body);
    if (msg.method === "initialize") return Response.json({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } } }, { headers: { "Mcp-Session-Id": "sess-1" } });
    if (msg.method === "notifications/initialized") return new Response(null, { status: 202 });
    if (msg.params.arguments.keywords === "过期") return new Response("unauthorized", { status: 401 });
    const memos = msg.params.arguments.keywords === "没有" ? [] : [{ id: "m1", content: "<p>每次先审测试。</p>", created_at: "2026-11-30 10:00:00", tags: ["工作"] }];
    // 按 SSE 回
    return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: JSON.stringify({ memos }) }] } })}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
  });
  const zhihu = {
    ...zhihuClient({ ZHIHU_ACCESS_SECRET: "fake-access-secret", ZHIHU_DEVELOPER_BASE: "https://zhihu.test" }, {
      gapMs: 0,
      fetch: async (url, options) => {
        zhihuRequests.push({ url, options });
        return Response.json({ Code: 0, Data: { Items: [{
          Title: "虚构的知乎素材", Name: "虚构关注", Summary: "<p>示例摘要</p>", Url: `https://www.zhihu.com/question/${ANSWERED_ID}/answer/1`,
        }] } });
      },
    }),
    async search() {
      return { questions: [ANSWERED_ID, NEW_ID].map(question_id => ({ question_id, title: "怎样提高审查效率？", url: `https://www.zhihu.com/question/${question_id}` })) };
    },
    async answers() { return { answers: ["我的审查列表"], total: 1 }; },
  };
  function sessions(token) {
    if (all.has(token)) return all.get(token);
    const s = storage(), store = new SessionStore(s), gate = storage();
    const session = {
      s, store,
      startAgent(input) { return gate.transaction(() => enqueueAgent(s, input, () => reserveAgentRun(quota))); },
      async call(op, ...args) {
        try { return await store[op](...args); }
        catch (err) { if (err instanceof Invalid) return { invalid: err.message }; throw err; }
      },
    };
    all.set(token, session);
    return session;
  }
  const request = (path, init) => handle(new Request(ORIGIN + path, init), sessions, zhihu, null, notion, null, null, null, github, feishu, flomo);
  const post = (action, value, token = TOKEN, headers = {}) => request(`/api/s/${token}/${action}`, {
    method: "POST", body: JSON.stringify(value), headers: { Origin: ORIGIN, ...headers },
  });
  const snap = async (key = TOKEN) => (await request("/api/s/" + key)).json();
  const alarm = run => sessionAlarm(sessions(TOKEN).s, ctx => run({ ...ctx, notion, github, feishu, flomo, zhihu }));
  return { request, post, snap, alarm, sessions, notionRequests, githubRequests, feishuRequests, flomoRequests, flomoState, zhihuRequests, quota };
}

// 知新读到素材时记下的步骤（网页进度那行“知新读了 Notion 2 页……”就看它）
const readKinds = snap => [...new Set(snap.log.filter(x => x.s === "read").map(x => x.n.kind))];

async function authorize(f) {
  const { post, request } = f;
  const init = await post("notion", {});
  assert.equal(init.status, 200);
  const header = init.headers.get("Set-Cookie");
  assert.match(header, /HttpOnly; SameSite=Lax; Secure/);
  const cookie = header.split(";")[0];
  const authorizeUrl = new URL((await init.json()).url);
  assert.equal(authorizeUrl.origin, "https://api.notion.com");
  const state = authorizeUrl.searchParams.get("state");
  assert.ok(/^[\da-f-]{36}$/.test(state));
  assert.ok(!authorizeUrl.href.includes(TOKEN));
  const cb = CALLBACK + "?code=fake-code&state=" + state;
  assert.equal((await request(cb)).status, 400);
  assert.equal((await request(CALLBACK + "?code=fake-code&state=wrong", { headers: { Cookie: cookie } })).status, 400);
  const ok = await request(cb, { headers: { Cookie: cookie } });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get("Location"), `/#s=${TOKEN}&agent=notion-ok`);
  await request(cb, { headers: { Cookie: cookie } });
  assert.equal(f.notionRequests.length, 1, "回调只兑换一次");
  assert.deepEqual(JSON.parse(f.notionRequests[0].options.body), {
    grant_type: "authorization_code", code: "fake-code", redirect_uri: ORIGIN + CALLBACK,
  });
}

test("假 Notion、知乎与 agent：排队、读取素材、配题、写作和到期清理", async () => {
  const f = fixture();
  assert.equal((await f.post("notion", {}, TOKEN, { Origin: "https://other.test" })).status, 403);
  await authorize(f);
  const { store, s } = f.sessions(TOKEN);
  assert.equal(await store.saveZhihuAuthorization("fake-author-token", Date.now() + 60000), true);
  assert.equal((await f.snap()).notion_connected, true);
  const requests = await Promise.all([f.post("agent", { message: "帮我回顾" }), f.post("agent", { message: "第二条" })]);
  assert.deepEqual(requests.map(r => r.status), [202, 409]);
  assert.equal((await f.snap()).agent.status, "queued");
  assert.equal((await f.post("reset", {})).status, 409);
  await f.alarm(async context => {
    assert.equal((await f.snap()).agent.status, "running");
    const tools = new Map(agentTools(context).map(t => [t.name, t.execute]));
    assert.ok(!tools.has("publish_answer"));
    assert.ok(!tools.has("submit_writing_details"));
    assert.match(await tools.get("notion_search_pages")({ query: "审查" }), /审查周记/, "可以按词搜 Notion 页面");
    const recent = JSON.parse(await tools.get("notion_recent_pages")());
    assert.equal(recent.length, 10);
    assert.equal(recent[0].title, "审查周记");
    const page = JSON.parse(await tools.get("notion_read_page")({ page_id: recent[0].id }));
    assert.equal(page.text.length, 6000);
    assert.equal(page.truncated, true);
    for (const kind of ["contents", "top", "collections", "followees"]) {
      const [data] = JSON.parse(await tools.get("zhihu_user_data")({ kind }));
      assert.equal(data.summary, "示例摘要");
    }
    assert.deepEqual(JSON.parse(await tools.get("zhihu_user_data")({ kind: "favlists" })), [{ title: "虚构的知乎素材", summary: "" }]);
    assert.match(await tools.get("zhihu_user_data")({ kind: "views" }), /有效的数据类型/);
    assert.match(await tools.get("submit_experience_card")({
      experiences: [{ title: "凭空的经历", sources: [{ ref: "知新对话", date: "2026-03-29" }] }],
    }), /不是这次读到的素材/, "一句指令不算素材，编出来的经验要被退回");
    assert.match(await tools.get("submit_experience_card")({
      tool: "测试提供方", apps_read: ["Notion", "知乎"],
      experiences: [{ title: "先审测试", situation: "审查积压", practice: "每次先审测试", confidence: "有结果", sources: [{ ref: "Notion：审查周记" }] }],
    }), /已收到/);
    await tools.get("find_zhihu_questions")({ queries: ["审查效率"] });
    assert.match(await tools.get("submit_topic_matches")({
      matches: [ANSWERED_ID, NEW_ID].map(question_id => ({ experience_id: "x1", question_id, why_you: "你用过这个方法。" })),
    }), /已把 1 个提问/);
    return "经验和选题已经放到网页上。";
  });
  const snap = await f.snap();
  assert.equal(snap.agent.status, "done");
  assert.equal(snap.agent.messages.at(-1).text, "经验和选题已经放到网页上。");
  assert.equal(snap.card.tool, "知新");
  assert.equal(snap.connected, false, "不会把知新误标为已连接 ChatGPT");
  assert.deepEqual(snap.card.apps_read, ["Notion", "知乎"]);
  assert.deepEqual(readKinds(snap), ["notion"]);
  assert.deepEqual(snap.matches.map(m => m.id), [NEW_ID]);
  const job = (await s.get("agent")).id;
  assert.deepEqual([snap.card.experiences[0].round, snap.matches[0].round], [job + "/0", job + "/0"], "经历和提问记着是知新哪一轮、第几家模型交的：换一家重跑时只换这一轮上一家交的");
  for (const value of ["fake-author-token", "fake-notion-token", "fake-secret"]) assert.ok(!JSON.stringify(snap).includes(value));
  assert.equal(f.zhihuRequests.length, 5);
  assert.equal(f.zhihuRequests[0].url.searchParams.get("ContentType"), "answer");
  assert.equal(f.zhihuRequests[1].url.searchParams.get("SortField"), "like_count", "top 是点赞最多的回答");
  assert.equal(f.zhihuRequests[4].url.pathname, "/api/v1/user/favlists");
  assert.ok(f.zhihuRequests.every(r => r.options.headers["X-OAuth-Token"] === "fake-author-token"));
  assert.equal((await f.snap("zhixinseparate00002")).notion_connected, false);

  assert.equal((await f.post("pick", { question_id: NEW_ID })).status, 200);
  assert.equal((await f.post("agent", { kind: "writing", message: "取写作角度" })).status, 202);
  await f.alarm(async context => {
    const tools = new Map(agentTools(context).map(t => [t.name, t.execute]));
    assert.match(await tools.get("get_writing_task")(), /每次先审测试/);
    assert.match(await tools.get("submit_writing_details")({ angles: [{ heading: "场景", yours: "审查积压" }, { heading: "做法", yours: "先审测试" }] }), /已把 2 个/);
    return "写作角度已整理好。";
  });
  assert.equal((await f.snap()).details[NEW_ID].angles.length, 2);

  const m = await s.get("meta");
  assert.equal(await s.getAlarm(), m.created + TTL_MS);
  await s.put("meta", { ...m, created: Date.now() - TTL_MS });
  await f.alarm(() => assert.fail("已过期"));
  assert.equal(await s.get("notionAccessToken"), undefined);
  assert.equal(await s.get("zhihuAuthorization"), undefined);
  assert.equal((await f.snap()).agent, null);
});

test("假 GitHub：先装再授权、只读装了 App 的仓库、出处核对、过期和断开", async () => {
  const f = fixture();
  const init = await f.post("github", {});
  const cookie = init.headers.get("Set-Cookie").split(";")[0];
  const installUrl = new URL((await init.json()).url);
  assert.equal(installUrl.origin + installUrl.pathname, "https://github.com/apps/zhixin-test/installations/new", "第一次连接先到安装页");
  const state = installUrl.searchParams.get("state");
  // 装完回来不带 state：这次的授权码不换，带着 Cookie 里的 state 再授权一次
  const bounce = await f.request("/api/github/callback?code=from-install&installation_id=7&setup_action=install", { headers: { Cookie: cookie } });
  assert.equal(bounce.status, 303);
  const authorizeUrl = new URL(bounce.headers.get("Location"));
  assert.equal(authorizeUrl.origin + authorizeUrl.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(authorizeUrl.searchParams.get("redirect_uri"), ORIGIN + "/api/github/callback");
  assert.equal(authorizeUrl.searchParams.get("state"), state);
  assert.equal((await f.request("/api/github/callback?code=from-install")).status, 400, "没有 Cookie 不跳");
  assert.equal(f.githubRequests.length, 0, "不带 state 的授权码不换令牌");
  assert.equal((await f.request("/api/notion/callback?code=c&state=" + state, { headers: { Cookie: cookie } })).status, 400, "GitHub 的授权不能拿去 Notion 的回调用");
  const ok = await f.request("/api/github/callback?code=fake-code&state=" + state, { headers: { Cookie: cookie } });
  assert.equal(ok.headers.get("Location"), `/#s=${TOKEN}&agent=github-ok`);
  assert.equal(f.githubRequests[0].options.body.get("redirect_uri"), ORIGIN + "/api/github/callback");
  let snap = await f.snap();
  assert.deepEqual([snap.github_connected, snap.notion_connected], [true, false]);
  assert.ok(!JSON.stringify(snap).includes("fake-github-token"));

  assert.equal((await f.post("agent", { message: "读我的 GitHub 笔记" })).status, 202);
  await f.alarm(async context => {
    const tools = new Map(agentTools(context).map(t => [t.name, t.execute]));
    assert.match(await tools.get("github_read")({ repo: "author/notes", path: "" }), /先列出仓库/);
    assert.deepEqual(JSON.parse(await tools.get("github_recent_repos")()).map(r => r.repo), ["author/notes", "author/old"]);
    assert.deepEqual(JSON.parse(await tools.get("github_read")({ repo: "author/notes", path: "/" })).entries, [{ path: "review.md", type: "file" }]);
    const before = f.githubRequests.length;
    assert.match(await tools.get("github_read")({ repo: "author/notes", path: "../../user" }), /没有这个路径/);
    assert.equal(f.githubRequests.length, before, "带 .. 的路径不发请求");
    assert.match(await tools.get("github_read")({ repo: "author/notes", path: "expired.md" }), /授权已过期/);
    assert.equal(JSON.parse(await tools.get("github_read")({ repo: "author/notes", path: "review.md" })).text, "每次先审测试。");
    assert.match(await tools.get("submit_experience_card")({
      experiences: [{ title: "先审测试", situation: "审查积压", practice: "每次先审测试", confidence: "有结果", sources: [{ ref: "GitHub：author/notes/review.md" }] }],
    }), /已收到/);
    return "已整理。";
  });
  snap = await f.snap();
  assert.deepEqual(snap.card.apps_read, ["GitHub"]);
  assert.deepEqual(readKinds(snap), ["github"]);
  assert.ok(f.githubRequests.slice(1).every(r => r.options.headers.Authorization === "Bearer fake-github-token" && r.options.headers["User-Agent"]));

  const again = new URL((await (await f.post("github", { installed: true })).json()).url);
  assert.equal(again.origin + again.pathname, "https://github.com/login/oauth/authorize", "这个浏览器连过的直接授权");
  assert.equal((await f.post("github", { disconnect: true })).status, 200);
  const revoke = f.githubRequests.at(-1);
  assert.equal(revoke.options.method, "DELETE");
  assert.equal(revoke.url.pathname, "/applications/fake-gh-id/token");
  assert.equal(revoke.options.headers.Authorization, "Basic " + btoa("fake-gh-id:fake-gh-secret"));
  assert.equal((await f.snap()).github_connected, false);
});

test("假飞书：授权、列最近文档和搜索、只读列出过的、出处核对、过期和断开", async () => {
  const f = fixture();
  const init = await f.post("feishu", {});
  const cookie = init.headers.get("Set-Cookie").split(";")[0];
  const authorizeUrl = new URL((await init.json()).url);
  assert.equal(authorizeUrl.origin + authorizeUrl.pathname, "https://open.feishu.cn/open-apis/authen/v1/authorize");
  assert.deepEqual(["client_id", "response_type", "redirect_uri"].map(k => authorizeUrl.searchParams.get(k)), ["cli_fake", "code", ORIGIN + "/api/feishu/callback"]);
  const state = authorizeUrl.searchParams.get("state");
  assert.equal((await f.request("/api/github/callback?code=c&state=" + state, { headers: { Cookie: cookie } })).status, 400, "飞书的授权不能拿去 GitHub 的回调用");
  const ok = await f.request("/api/feishu/callback?code=fake-code&state=" + state, { headers: { Cookie: cookie } });
  assert.equal(ok.headers.get("Location"), `/#s=${TOKEN}&agent=feishu-ok`);
  assert.deepEqual(JSON.parse(f.feishuRequests[0].options.body), {
    grant_type: "authorization_code", client_id: "cli_fake", client_secret: "fake-fs-secret", code: "fake-code", redirect_uri: ORIGIN + "/api/feishu/callback",
  });
  let snap = await f.snap();
  assert.deepEqual([snap.feishu_connected, snap.github_connected], [true, false]);
  assert.ok(!JSON.stringify(snap).includes("fake-feishu-token"));

  assert.equal((await f.post("agent", { message: "读我的飞书文档" })).status, 202);
  await f.alarm(async context => {
    const tools = new Map(agentTools(context).map(t => [t.name, t.execute]));
    assert.match(await tools.get("feishu_read_doc")({ doc_id: "doxReview" }), /先用 feishu_docs 列出/);
    assert.deepEqual(JSON.parse(await tools.get("feishu_docs")({ query: "" })), [{ doc_id: "doxReview", title: "审查周记", edited: "2025-11-30T00:00:00.000Z" }]);
    assert.deepEqual(JSON.parse(await tools.get("feishu_docs")({ query: "审查" })).map(d => d.doc_id), ["doxOld"], "搜索只留文档");
    assert.match(await tools.get("feishu_read_doc")({ doc_id: "doxOld" }), /授权已过期/);
    assert.equal(JSON.parse(await tools.get("feishu_read_doc")({ doc_id: "doxReview" })).text, "每次先审测试。");
    assert.match(await tools.get("submit_experience_card")({
      experiences: [{ title: "先审测试", situation: "审查积压", practice: "每次先审测试", confidence: "有结果", sources: [{ ref: "飞书文档：审查周记" }] }],
    }), /已收到/);
    return "已整理。";
  });
  snap = await f.snap();
  assert.deepEqual(snap.card.apps_read, ["飞书文档"]);
  assert.deepEqual(readKinds(snap), ["feishu"]);
  assert.ok(snap.card.apps_missing.includes("Notion") && !snap.card.apps_missing.includes("飞书文档"));
  assert.ok(f.feishuRequests.slice(1).every(r => r.options.headers.Authorization === "Bearer fake-feishu-token"));
  const search = f.feishuRequests.find(r => r.url.pathname.endsWith("/search/object"));
  assert.deepEqual(JSON.parse(search.options.body), { search_key: "审查", count: 20, docs_types: ["doc"] });

  const sent = f.feishuRequests.length;
  assert.equal((await f.post("feishu", { disconnect: true })).status, 200);
  assert.equal(f.feishuRequests.length, sent, "飞书没有作废接口，断开只删我们这边的令牌");
  assert.equal((await f.snap()).feishu_connected, false);
});

test("假 flomo：动态注册加 PKCE 授权、经 MCP 搜笔记、只调 memo_search、出处核对、过期和断开", async () => {
  const f = fixture();
  f.flomoState.down = true;
  const down = await f.post("flomo", {});
  assert.equal(down.status, 502);
  assert.match((await down.json()).error, /暂时连不上 flomo/);
  f.flomoState.down = false;

  const init = await f.post("flomo", {});
  const cookie = init.headers.get("Set-Cookie").split(";")[0];
  const authorizeUrl = new URL((await init.json()).url);
  assert.equal(authorizeUrl.origin + authorizeUrl.pathname, "https://v.flomoapp.com/integration/grant");
  assert.deepEqual(["response_type", "client_id", "redirect_uri", "scope", "code_challenge_method"].map(k => authorizeUrl.searchParams.get(k)),
    ["code", "flomo-client-1", ORIGIN + "/api/flomo/callback", "mcp", "S256"]);
  const register = JSON.parse(f.flomoRequests.at(-1).body);
  assert.deepEqual([register.redirect_uris, register.token_endpoint_auth_method], [[ORIGIN + "/api/flomo/callback"], "none"]);
  const state = authorizeUrl.searchParams.get("state");
  assert.equal((await f.request("/api/feishu/callback?code=c&state=" + state, { headers: { Cookie: cookie } })).status, 400, "flomo 的授权不能拿去飞书的回调用");
  const ok = await f.request("/api/flomo/callback?code=fake-code&state=" + state, { headers: { Cookie: cookie } });
  assert.equal(ok.headers.get("Location"), `/#s=${TOKEN}&agent=flomo-ok`);
  const exchange = new URLSearchParams(f.flomoRequests.find(r => r.url.pathname === "/oauth/token").body);
  assert.deepEqual(["grant_type", "code", "client_id", "redirect_uri"].map(k => exchange.get(k)), ["authorization_code", "fake-code", "flomo-client-1", ORIGIN + "/api/flomo/callback"]);
  const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(exchange.get("code_verifier")))).toString("base64url");
  assert.equal(challenge, authorizeUrl.searchParams.get("code_challenge"), "换令牌带的 verifier 对得上授权页的 challenge");
  const replay = await f.request("/api/flomo/callback?code=fake-code&state=" + state, { headers: { Cookie: cookie } });
  assert.equal(replay.headers.get("Location"), `/#s=${TOKEN}&agent=flomo-error`, "同一次授权不能用两次");
  assert.equal(f.flomoRequests.filter(r => r.url.pathname === "/oauth/token").length, 1);
  let snap = await f.snap();
  assert.deepEqual([snap.flomo_connected, snap.feishu_connected], [true, false]);
  assert.ok(!JSON.stringify(snap).includes("fake-flomo-token") && !JSON.stringify(snap).includes("flomo-client-1"));

  assert.equal((await f.post("agent", { message: "读我的 flomo" })).status, 202);
  await f.alarm(async context => {
    const tools = new Map(agentTools(context).map(t => [t.name, t.execute]));
    assert.deepEqual(JSON.parse(await tools.get("flomo_search")({ query: "" })), [{ date: "2026-11-30", tags: ["工作"], text: "每次先审测试。" }]);
    assert.match(await tools.get("flomo_search")({ query: "过期" }), /授权已过期/);
    assert.match(await tools.get("flomo_search")({ query: "没有" }), /没搜到/);
    assert.match(await tools.get("flomo_search")({ query: "审查" }), /最多搜 3 次/);
    assert.match(await tools.get("submit_experience_card")({
      experiences: [{ title: "先审测试", situation: "审查积压", practice: "每次先审测试", confidence: "有结果", sources: [{ ref: "flomo：2026-11-30" }] }],
    }), /已收到/);
    return "已整理。";
  });
  snap = await f.snap();
  assert.deepEqual(snap.card.apps_read, ["flomo"]);
  assert.deepEqual(readKinds(snap), ["flomo"]);
  assert.ok(snap.card.apps_missing.includes("Notion") && !snap.card.apps_missing.includes("flomo"));
  const mcp = f.flomoRequests.filter(r => r.url.pathname === "/mcp").map(r => ({ headers: r.options.headers, msg: JSON.parse(r.body) }));
  assert.equal(mcp.filter(r => r.msg.method === "initialize").length, 1, "一轮只握手一次");
  const calls = mcp.filter(r => r.msg.method === "tools/call");
  assert.deepEqual(calls.map(r => r.msg.params), [
    { name: "memo_search", arguments: { limit: 20 } }, { name: "memo_search", arguments: { keywords: "过期", limit: 20 } }, { name: "memo_search", arguments: { keywords: "没有", limit: 20 } },
  ]);
  assert.ok(calls.every(r => r.headers["Mcp-Session-Id"] === "sess-1" && r.headers.Authorization === "Bearer fake-flomo-token"));

  assert.equal((await f.post("flomo", { disconnect: true })).status, 200);
  const revoke = f.flomoRequests.at(-1);
  assert.equal(revoke.url.pathname, "/oauth/revoke");
  assert.deepEqual(["token", "client_id"].map(k => new URLSearchParams(revoke.body).get(k)), ["fake-flomo-token", "flomo-client-1"]);
  assert.equal((await f.snap()).flomo_connected, false);
});

test("拒绝非法请求，全站共享 UTC 每日额度", async () => {
  const f = fixture();
  assert.equal((await f.request(API + "/agent")).status, 405);
  for (const value of [null, { message: " " }, { message: "a".repeat(2001) }, { message: "a", kind: "publish" }]) {
    assert.equal((await f.post("agent", value)).status, 400);
  }
  for (let i = 0; i < DAILY_AGENT_RUNS; i++) {
    assert.equal((await f.post("agent", { message: "回顾" }, TOKEN + i)).status, 202);
  }
  assert.equal((await f.post("agent", { message: "跨会话仍计入配额" })).status, 429);
  await f.quota.put("agentQuota", { day: "2000-01-01", count: DAILY_AGENT_RUNS });
  assert.equal((await f.post("agent", { message: "新一天" })).status, 202);
});

test("agent 失败和闹钟重试可继续发起，错误细节不进网页", async () => {
  const f = fixture();
  await f.post("agent", { message: "回顾" });
  await f.alarm(() => { throw new Error("内部假凭证"); });
  assert.equal((await f.snap()).agent.status, "error");
  assert.ok(!JSON.stringify(await f.snap()).includes("内部假凭证"));
  assert.equal((await f.post("agent", { message: "重试" })).status, 202);
  const { s } = f.sessions(TOKEN);
  await s.put("agent", { ...(await s.get("agent")), status: "running" });
  await f.alarm(() => assert.fail("闹钟重试不得重放已开始的模型请求"));
  assert.equal((await f.snap()).agent.status, "error");
});

test("模型服务两种接法：默认 Chat Completions，MODEL_API=responses 走 OpenAI 的 Responses", async () => {
  const run = async extra => {
    const calls = [];
    const env = { MODEL_API_KEY: "fake-model-key", MODEL_NAME: "fake-model", MODEL_BASE_URL: "https://model.test/v1", ...extra };
    const context = {
      job: { kind: "review", messages: [{ role: "user", text: "回顾我接入的资料" }] },
      store: new SessionStore(storage()), notion: null, notionToken: null, zhihu: null, zhihuToken: null, signal: new AbortController().signal,
    };
    const text = await runAgent(env, context, async (url, options) => {
      const path = new URL(url).pathname;
      calls.push({ path, body: JSON.parse(options.body), auth: new Headers(options.headers).get("authorization") });
      if (path.endsWith("/responses")) return Response.json({
        id: "resp_1", object: "response", status: "completed", model: "fake-model",
        output: [{ type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text: "好了", annotations: [] }] }],
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
      });
      return Response.json({
        id: "chat_1", object: "chat.completion", model: "fake-model",
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "好了" } }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      });
    });
    return { text, calls };
  };

  const chat = await run({});
  assert.equal(chat.text, "好了");
  assert.equal(chat.calls.length, 1);
  assert.equal(chat.calls[0].path, "/v1/chat/completions");
  assert.equal(chat.calls[0].body.max_tokens, 3000);
  assert.equal(chat.calls[0].body.reasoning_effort, undefined);
  assert.equal(chat.calls[0].auth, "Bearer fake-model-key");

  const responses = await run({ MODEL_API: "responses", MODEL_REASONING_EFFORT: "low", MODEL_MAX_TOKENS: "6000" });
  assert.equal(responses.text, "好了");
  assert.equal(responses.calls[0].path, "/v1/responses");
  assert.equal(responses.calls[0].body.model, "fake-model");
  assert.equal(responses.calls[0].body.max_output_tokens, 6000);
  assert.deepEqual(responses.calls[0].body.reasoning, { effort: "low" });
  assert.ok(responses.calls[0].body.tools.some(t => t.name === "submit_experience_card"));
});

test("模型服务按 Gemini → OpenAI-Eric → OpenAI 的顺序试，模型服务出错才换下一家", async t => {
  const env = {
    MODEL2_API_KEY: "fake-gemini-key", MODEL2_NAME: "fake-gemini", MODEL2_BASE_URL: "https://gemini.test/v1",
    MODEL3_API_KEY: "fake-eric-key", MODEL3_NAME: "fake-eric", MODEL3_BASE_URL: "https://eric.test/v1", MODEL3_API: "responses",
    MODEL_API_KEY: "fake-model-key", MODEL_NAME: "fake-model", MODEL_BASE_URL: "https://model.test/v1", MODEL_API: "responses",
  };
  assert.deepEqual(modelServices(env), ["MODEL2", "MODEL3", "MODEL"]);
  assert.deepEqual(modelServices({ ...env, MODEL2_API_KEY: "", MODEL3_NAME: undefined }), ["MODEL"], "没配全的跳过");

  const run = async (fail, controller = new AbortController()) => {
    const calls = [];
    const context = {
      job: { kind: "review", messages: [{ role: "user", text: "回顾我接入的资料" }] },
      store: new SessionStore(storage()), notion: null, notionToken: null, zhihu: null, zhihuToken: null, signal: controller.signal,
    };
    const text = await runAgent(env, context, async (url, options) => {
      const { host, pathname } = new URL(url);
      calls.push({ host, body: options.body });
      if (fail[host]) return fail[host]();
      if (pathname.endsWith("/responses")) return Response.json({
        id: "resp_1", object: "response", status: "completed", model: "fake",
        output: [{ type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text: host, annotations: [] }] }],
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
      });
      return Response.json({
        id: "chat_1", object: "chat.completion", model: "fake",
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: host } }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      });
    });
    return { text, hosts: calls.map(c => c.host), calls };
  };
  // x-should-retry: false 让 SDK 不重试，测试不用等
  const refuse = (status, code) => () => Response.json({ error: { message: "假的报错", code } }, { status, headers: { "x-should-retry": "false" } });

  const first = await run({});
  assert.equal(first.text, "gemini.test");
  assert.deepEqual(first.hosts, ["gemini.test"], "Gemini 能用就只用 Gemini");

  const second = await run({ "gemini.test": refuse(429, "rate_limit_exceeded") });
  assert.equal(second.text, "eric.test");
  assert.deepEqual(second.hosts, ["gemini.test", "eric.test"]);
  assert.match(second.calls[1].body, /回顾我接入的资料/, "换一家时从头带上作者的话");

  const last = await run({ "gemini.test": refuse(401), "eric.test": refuse(429, "project_spend_limit_exceeded") });
  assert.equal(last.text, "model.test", "OpenAI-Eric 用量上限用完时换 OpenAI");
  assert.deepEqual(last.hosts, ["gemini.test", "eric.test", "model.test"]);

  await assert.rejects(run({ "gemini.test": refuse(401), "eric.test": refuse(401), "model.test": refuse(401) }), e => e.status === 401, "三家都不行时抛最后一家的错");

  // 超时取消也抛 APIError（APIUserAbortError），但不换下一家
  const logged = t.mock.method(console, "error", () => {});
  const controller = new AbortController();
  await assert.rejects(run({ "gemini.test": () => { controller.abort(); throw new DOMException("aborted", "AbortError"); } }, controller));
  assert.equal(logged.mock.callCount(), 0);
});

test("知新 agent：找提问每次可传 8 句和 3 个主题词，工具出错时告诉模型怎么办", async () => {
  const searched = [], recommended = [];
  const tools = new Map(agentTools({
    job: { kind: "review", messages: [{ role: "user", text: "回顾" }] },
    store: new SessionStore(storage()), notionToken: "fake-notion-token", zhihuToken: "fake-author-token", signal: new AbortController().signal,
    notion: { recent: async () => [{ id: PAGE_ID, title: "审查周记" }], read: async () => { throw new Error("Notion 请求失败 500"); } },
    zhihu: {
      search: async q => { searched.push(q); return { questions: [] }; },
      recommend: async t => { recommended.push(t); return []; },
      userData: async () => { throw new ZhihuError("知乎用户数据不可用。"); },
    },
  }).map(t => [t.name, t.execute]));
  await tools.get("find_zhihu_questions")({ queries: Array.from({ length: 10 }, (_, i) => "问法" + i), topics: ["甲", "乙", "丙", "丁"] });
  assert.equal(searched.length, 8);
  assert.equal(recommended.length, 3);
  assert.equal(await tools.get("zhihu_user_data")({ kind: "contents" }), "知乎用户数据不可用。", "知乎的报错原样给模型");
  await tools.get("notion_recent_pages")();
  const failed = await tools.get("notion_read_page")({ page_id: PAGE_ID });
  assert.match(failed, /notion_read_page 这次没成功/);
  assert.ok(!failed.includes("500"), "其他报错的原文不给模型");
});

test("知新 agent：取细节时 Google Drive、GitHub、飞书文档读全文，整理经历时只读开头", async () => {
  const reads = [];
  const run = async kind => {
    const tools = new Map(agentTools({
      job: { kind, messages: [{ role: "user", text: "回顾" }] }, store: new SessionStore(storage()), zhihu: {}, signal: new AbortController().signal,
      googleRefresh: "g", gdrive: { access: async () => "g-access", call: async (token, name) => name === "read_file_content" ? { fileContent: "灰".repeat(25000) } : { files: [{ id: "f1", title: "复盘" }] } },
      githubToken: "gh", github: { recent: async () => [{ repo: "me/notes" }], read: async (token, repo, path, max) => { reads.push(["github", kind, max]); return { type: "file", text: "先审测试" }; } },
      feishuToken: "fs", feishu: { recent: async () => [{ id: "dox1", title: "周记" }], read: async (token, id, max) => { reads.push(["feishu", kind, max]); return { text: "先审测试" }; } },
    }).map(t => [t.name, t.execute]));
    await tools.get("drive_recent_files")();
    await tools.get("github_recent_repos")();
    await tools.get("feishu_docs")({ query: "" });
    await tools.get("github_read")({ repo: "me/notes", path: "review.md" });
    await tools.get("feishu_read_doc")({ doc_id: "dox1" });
    return JSON.parse(await tools.get("drive_read_file")({ file_id: "f1" })).text.length;
  };
  assert.equal(await run("topics"), 6000);
  assert.equal(await run("writing"), 20000);
  assert.deepEqual(reads, [["github", "topics", undefined], ["feishu", "topics", undefined], ["github", "writing", 20000], ["feishu", "writing", 20000]], "整理经历用各自默认的长度");
});

test("假 Google Drive：授权只存刷新令牌，agent 经 Drive MCP 列出、搜索、读取，断开时作废", async () => {
  const GCB = "/api/google/callback", READ = "https://www.googleapis.com/auth/drive.readonly", calls = [];
  const env = { GOOGLE_CLIENT_ID: "fake-gid", GOOGLE_CLIENT_SECRET: "fake-gsecret", GOOGLE_REDIRECT_URI: ORIGIN + GCB };
  const rpc = result => Response.json({ jsonrpc: "2.0", id: 1, result });
  const gdrive = gdriveClient(env, async (input, options) => {
    const url = new URL(input);
    calls.push({ path: url.pathname, body: options.body });
    if (url.pathname === "/token") return Response.json(new URLSearchParams(options.body).get("grant_type") === "authorization_code"
      ? { access_token: "fake-g-access", refresh_token: "fake-g-refresh", scope: READ + " https://www.googleapis.com/auth/drive.file" }
      : { access_token: "fake-g-access-2" });
    if (url.pathname === "/revoke") return new Response("");
    assert.equal(url.href, "https://drivemcp.googleapis.com/mcp/v1self");
    assert.equal(options.headers.Authorization, "Bearer fake-g-access-2");
    const { params } = JSON.parse(options.body);
    if (params.name === "read_file_content") {
      const body = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [], structuredContent: { title: "复盘", fileContent: "上线前先灰度。".repeat(1000) } } });
      return new Response(`event: message\ndata: ${body}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
    }
    if (params.arguments.query === "bad") return rpc({ isError: true, content: [{ type: "text", text: "Invalid query" }] });
    return rpc({ content: [{ type: "text", text: JSON.stringify({ files: [
      { id: "f1", title: "复盘", mimeType: "application/vnd.google-apps.document", contentSnippet: "上线前先灰度" },
      { id: "d1", title: "文件夹", mimeType: "application/vnd.google-apps.folder" },
    ] }) }] });
  });
  const f = fixture();
  const request = (path, init, client = gdrive) => handle(new Request(ORIGIN + path, init), f.sessions, {}, null, null, null, null, client);
  const post = (value, headers = { Origin: ORIGIN }, client) => request(API + "/google", { method: "POST", body: JSON.stringify(value), headers }, client);

  assert.equal((await post({}, { Origin: "https://other.test" })).status, 403);
  assert.equal((await post({}, undefined, null)).status, 503, "没配就提示尚未配置");
  const init = await post({});
  const cookie = init.headers.get("Set-Cookie").split(";")[0];
  const auth = new URL((await init.json()).url);
  assert.equal(auth.origin + auth.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.ok(auth.searchParams.get("scope").split(" ").includes(READ));
  assert.equal(auth.searchParams.get("access_type"), "offline");
  const cb = `${GCB}?code=fake-code&state=${auth.searchParams.get("state")}`;
  assert.equal((await request(cb)).status, 400, "没有 Cookie 不收");
  const ok = await request(cb, { headers: { Cookie: cookie } });
  assert.equal(ok.headers.get("Location"), `/#s=${TOKEN}&agent=gdrive-ok`);
  const snap = await (await request(API)).json();
  assert.equal(snap.google_connected, true);
  assert.ok(!JSON.stringify(snap).includes("fake-g-refresh"));

  const { store, s } = f.sessions(TOKEN);
  const job = { kind: "topics", messages: [{ role: "user", text: "回顾" }] };
  const tools = new Map(agentTools({ job, store, gdrive, googleRefresh: await s.get("googleRefreshToken"), zhihu: {}, signal: new AbortController().signal }).map(t => [t.name, t.execute]));
  assert.match(await tools.get("drive_read_file")({ file_id: "f1" }), /先列出或搜索/);
  assert.equal(await tools.get("drive_search_files")({ query: "bad" }), "Drive 报错：Invalid query");
  const listed = JSON.parse(await tools.get("drive_recent_files")());
  assert.deepEqual(listed.map(x => x.file_id), ["f1"], "文件夹不列");
  const file = JSON.parse(await tools.get("drive_read_file")({ file_id: "f1" }));
  assert.equal(file.text.length, 6000);
  assert.equal(file.truncated, true);
  assert.doesNotMatch(await tools.get("submit_experience_card")({ experiences: [{ title: "先灰度", sources: [{ ref: "Google Drive：复盘" }] }] }), /不是这次读到的素材/);
  assert.equal(calls.filter(c => c.path === "/token" && c.body.get("grant_type") === "refresh_token").length, 1, "一轮只换一次访问令牌");

  assert.equal((await post({ disconnect: true })).status, 200);
  assert.equal(calls.at(-1).path, "/revoke");
  assert.equal(calls.at(-1).body.get("token"), "fake-g-refresh");
  assert.equal((await (await request(API)).json()).google_connected, false);
  const none = new Map(agentTools({ job, store, gdrive, googleRefresh: null, zhihu: {}, signal: new AbortController().signal }).map(t => [t.name, t.execute]));
  assert.equal(await none.get("drive_recent_files")(), "本会话未连接 Google Drive。");

  // 授权页上没勾读云盘：当没连上
  const partial = gdriveClient(env, async () => Response.json({ access_token: "a", refresh_token: "r", scope: "https://www.googleapis.com/auth/drive.file" }));
  await assert.rejects(partial.exchange("c"), /授权不全/);
});

test("知新按 qid 补评论，走写作工具和额度，失败后可以重试，不碰知乎", async () => {
  const f = fixture();
  const { s } = f.sessions(TOKEN);
  await s.put("card", { experiences: [{ id: "x1", title: "审查记录", sources: [{ ref: "周记" }] }] });
  await s.put("matches", [{ id: NEW_ID, experience: "x1", title: "怎么安排审查？" }]);
  const job = { kind: "supplement", qid: NEW_ID };
  assert.equal((await f.post("agent", job)).status, 400, "没有待补评论不扣费");
  await f.post("asks", { qid: NEW_ID, asks: [{ id: "a", kind: "section", text: "怎么排班？" }] });
  assert.equal((await f.post("agent", { ...job, qid: ANSWERED_ID })).status, 400);
  assert.equal(await f.quota.get("agentQuota"), undefined);
  assert.equal((await f.post("agent", job)).status, 202);
  assert.equal((await f.post("agent", job)).status, 409);
  assert.equal((await f.snap()).agent.question, NEW_ID);
  const run = async (context, submit) => {
    const tools = new Map(agentTools({ ...context, zhihu: {} }).map(t => [t.name, t.execute]));
    assert.ok(!tools.has("zhihu_user_data") && !tools.has("find_zhihu_questions") && !tools.has("get_question_answers"));
    assert.match(await tools.get("get_writing_task")(), /补充任务/);
    assert.equal((await f.snap()).asks[NEW_ID][0].status, "running");
    if (!submit) throw new Error("模拟中断");
    const send = tools.get("submit_writing_details");
    assert.match(await send({ angles: [{ heading: "排班", details: ["我排了两班。"] }] }), /请为每条评论带上 request/);
    assert.match(await send({ angles: [{ request: "a", heading: "排班", details: ["我排了两班。"] }] }), /已处理 1 条/);
    return "已补充";
  };
  await f.alarm(() => "我已经处理完了");
  assert.equal((await f.snap()).agent.status, "error", "模型没取任务就结束，不能谎报成功");
  assert.equal((await f.post("agent", job)).status, 202);
  await f.alarm(ctx => run(ctx, false));
  assert.equal((await f.snap()).asks[NEW_ID][0].status, "pending");
  assert.equal((await f.post("agent", job)).status, 202);
  await f.alarm(ctx => run(ctx, true));
  const snap = await f.snap();
  assert.equal(snap.agent.status, "done");
  assert.equal(snap.asks[NEW_ID][0].status, "done");
  assert.equal(snap.details[NEW_ID].adds[0].by, "知新");
  assert.deepEqual(snap.log.map(x => x.s), ["task", "task", "details"]);
  assert.equal((await f.quota.get("agentQuota")).count, 3);
  assert.equal(await s.getAlarm(), (await s.get("meta")).created + TTL_MS);
  assert.deepEqual(f.zhihuRequests, []);
});

test("已连接作者自己的 AI 时，知新不另起补充任务也不扣额度", async () => {
  const f = fixture();
  await f.sessions(TOKEN).store.hello("ChatGPT");
  const result = await f.post("agent", { kind: "supplement", qid: NEW_ID });
  assert.equal(result.status, 409);
  assert.match((await result.json()).error, /原对话/);
  assert.equal(await f.quota.get("agentQuota"), undefined);
});

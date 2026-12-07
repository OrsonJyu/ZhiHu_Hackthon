// 知乎登录（OAuth）：开始登录、回调、退出、查当前登录的人。
//
// 协议依据官方 zhihu-cli Skill 0.8.0 的 references/hackathon-oauth.md、oauth.md、hackathon-user-profile-api.md：
// - 授权页 GET https://openapi.zhihu.com/authorize?redirect_uri=…&app_id=…&response_type=code
// - 回调参数实测叫 authorization_code（也接受 code），换 Token 时作为 code 提交；回调不带 state
// - 换 Token：POST /access_token（表单），没有 refresh token，约 1 小时过期
// - 基础信息：GET /user，Authorization: Bearer <OAuth Token>；uid 是 int64，要无损解析
//
// 安全要点：
// - App Key 和 OAuth Token 只在服务端（Cloudflare Secret 和 Durable Object 里），浏览器只拿一个随机会话号（HttpOnly Cookie）。
// - 知乎不回传 state，所以开始登录时另发一个 10 分钟有效的 HttpOnly Cookie，回调必须由同一个浏览器带着它回来，且只能用一次。
//   如果以后知乎回传了 state，也会校验。
// - 会话比 Token 早 30 秒结束；过期后清掉，等用户自己再点登录。
// - 日志只记事件，不记 Token、授权码、密钥和用户资料。
//
// 测试站登录（D022）：知乎只能登记一个回调地址，登记的是正式站。测试站（正式站的子域名，如 test.zhihu.tanghao.space）
// 的 ZHIHU_OAUTH_REDIRECT_URI 也写正式站的回调。测试站开始登录时，在正式站的域名上种一个 10 分钟的转交 Cookie；
// 正式站回调看到它，就把同一个回调原样 302 转给 ZHIHU_OAUTH_RELAY_TO（只认正式站的子域名），由测试站自己换 Token。
// 转交 Cookie 只是个标记、不含秘密；测试站照样要求它自己开始登录时发的那个 Cookie，所以别人塞来的回调换不了 Token。
// 正式站自己开始登录时清掉转交 Cookie，免得测试站没走完的登录把正式站的回调转走。
//
// logins(name) 返回一个存储对象（get / put / take / drop）：线上是 Durable Object（index.js 里的 ZhihuLogin），测试里是内存实现。

import { record as recordMetrics } from "./monitor.js";

export const LOGIN_PATH = "/auth/zhihu/login";
export const LOGOUT_PATH = "/auth/zhihu/logout";
export const ME_PATH = "/api/zhihu/me";
export const SESSION_COOKIE = "zx_zhihu";
export const PENDING_COOKIE = "zx_zhihu_login";
export const RELAY_COOKIE = "zx_zhihu_relay";

const DEFAULT_BASE = "https://openapi.zhihu.com";
const PENDING_MS = 10 * 60 * 1000;
const SKEW_MS = 30 * 1000;
const DEFAULT_EXPIRES_IN = 3600;
const TIMEOUT_MS = 10000;
const MOCK_BASE = "mock:";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** 读配置。缺 App ID、App Key 或回调地址时 configured 为 false，网页就不显示登录。 */
export function loginConfig(env, url) {
  // Mock 只在本机生效，防止误配到线上
  const mock = String(env.ZHIHU_OAUTH_MOCK || "") === "1" && LOCAL_HOSTS.has(url.hostname);
  const appId = (env.ZHIHU_OAUTH_APP_ID || "").trim() || (mock ? "mock-app-id" : "");
  const appKey = (env.ZHIHU_OAUTH_APP_KEY || "").trim() || (mock ? "mock-app-key" : "");
  const redirectUri = (env.ZHIHU_OAUTH_REDIRECT_URI || "").trim() || (mock ? url.origin + "/auth/zhihu/callback" : "");
  let callbackPath = "", secure = true;
  try {
    const r = new URL(redirectUri);
    if (r.protocol === "https:" || LOCAL_HOSTS.has(r.hostname)) { callbackPath = r.pathname; secure = r.protocol === "https:"; }
  } catch (e) { /* 地址不对就当没配 */ }
  const base = mock ? MOCK_BASE : ((env.ZHIHU_OAUTH_BASE || "").trim() || DEFAULT_BASE).replace(/\/+$/, "");
  // 转交（见文件开头）：都要求 HTTPS，测试站必须是回调域名的子域名
  let relayDomain = "", relayFrom = false, relayTo = "";
  if (callbackPath && secure && !mock) {
    relayDomain = new URL(redirectUri).hostname;
    relayFrom = url.protocol === "https:" && url.hostname.endsWith("." + relayDomain);
    try {
      const to = new URL((env.ZHIHU_OAUTH_RELAY_TO || "").trim());
      if (to.protocol === "https:" && to.hostname.endsWith("." + relayDomain) && to.origin !== url.origin) relayTo = to.origin;
    } catch (e) { /* 没配或不对就不转交 */ }
  }
  return { configured: !!(appId && appKey && callbackPath), appId, appKey, redirectUri, callbackPath, secure, base, mock, relayDomain, relayFrom, relayTo };
}

/**
 * 处理登录相关的路径；不是这几个路径时返回 null，交给后面的处理。
 * @param {Request} request
 * @param {Record<string, string>} env
 * @param {(name: string) => {get(): Promise<any>, put(v: any, expiresAt: number): Promise<void>, take(): Promise<any>, drop(): Promise<void>}} logins
 * @param {{fetch?: typeof fetch, now?: () => number}} [deps]
 */
export async function handleZhihuLogin(request, env, logins, deps = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const config = loginConfig(env, url);
  const isCallback = config.callbackPath && path === config.callbackPath;
  if (path !== LOGIN_PATH && path !== LOGOUT_PATH && path !== ME_PATH && !isCallback && !(config.mock && path === MOCK_AUTHORIZE)) return null;

  // Workers 里的 fetch 不能当成别的对象的方法调用（会报 Illegal invocation），所以包一层再放进 ctx
  const doFetch = deps.fetch || fetch;
  const ctx = { request, env, url, config, logins, fetch: (input, init) => doFetch(input, init), now: deps.now || Date.now };
  if (config.mock) ctx.fetch = mockZhihu(config);
  const method = request.method;
  if (config.mock && path === MOCK_AUTHORIZE && method === "GET") return mockAuthorizePage(url);
  if (path === ME_PATH && method === "GET") return me(ctx);
  if (path === LOGIN_PATH && method === "GET") return start(ctx);
  if (isCallback && method === "GET") return callback(ctx);
  if (path === LOGOUT_PATH && method === "POST") return logout(ctx);
  return json({ error: "method not allowed" }, 405);
}

/**
 * 给别的接口用：取这个浏览器当前登录的知乎账号和 OAuth Token（只在服务端用，不要返回给浏览器）。
 * 没登录或已过期时返回 null。
 */
export async function currentZhihuLogin(request, logins, now = Date.now) {
  const sid = readCookie(request, SESSION_COOKIE);
  if (!validId(sid)) return null;
  const record = await logins("s:" + sid).get();
  if (!record || !(record.expiresAt > now())) return null;
  return { token: record.token, expiresAt: record.expiresAt, user: record.user };
}

/* ---------- 四个接口 ---------- */

async function me({ request, config, logins, now }) {
  if (!config.configured) return json({ configured: false, user: null });
  const sid = readCookie(request, SESSION_COOKIE);
  if (!sid) return json({ configured: true, user: null });
  const record = validId(sid) ? await logins("s:" + sid).get() : null;
  if (!record || !(record.expiresAt > now())) {
    if (record) await logins("s:" + sid).drop();
    return json({ configured: true, user: null }, 200, { "Set-Cookie": cookie(SESSION_COOKIE, "", 0, "/", config.secure) });
  }
  const { name, avatar, headline } = record.user;
  // key：这个知乎账号的一个短指纹（uid 的哈希，不可逆）。网页用它认出“这个浏览器换了一个知乎账号”，给新账号开一个新的会话
  return json({ configured: true, user: { name, avatar, headline, key: await accountKey(record.user) } });
}

async function start({ url, config, logins, now }) {
  const back = safeReturnTo(url.searchParams.get("return_to"));
  if (!config.configured) return redirect(withResult(back, "off"));
  const id = randomId(), state = randomId();
  await logins("p:" + id).put({ state, back }, now() + PENDING_MS);
  const authorize = new URL(config.base === MOCK_BASE ? url.origin + MOCK_AUTHORIZE : config.base + "/authorize");
  authorize.searchParams.set("redirect_uri", config.redirectUri);
  authorize.searchParams.set("app_id", config.appId);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("state", state);
  const res = redirect(authorize.toString(), 302, { "Set-Cookie": cookie(PENDING_COOKIE, id, PENDING_MS / 1000, "/auth/zhihu", config.secure) });
  if (config.relayFrom) res.headers.append("Set-Cookie", relayCookie(config, PENDING_MS / 1000));
  else if (config.relayTo) res.headers.append("Set-Cookie", relayCookie(config, 0));
  return res;
}

// 转交 Cookie 种在回调的域名上，测试站和正式站都带得上
const relayCookie = (config, maxAge) =>
  `${RELAY_COOKIE}=${maxAge ? "1" : ""}; Domain=${config.relayDomain}; Path=/auth/zhihu; Max-Age=${maxAge}; HttpOnly; SameSite=Lax; Secure`;

async function callback(ctx) {
  const { request, url, config, logins, now } = ctx;
  const clear = cookie(PENDING_COOKIE, "", 0, "/auth/zhihu", config.secure);
  const fail = (back, reason) => redirect(withResult(back, reason), 303, { "Set-Cookie": clear });
  if (!config.configured) return fail("/", "off");

  // 测试站开始的登录：原样转给测试站，这里不换 Token、不动本站的登录记录
  if (config.relayTo && readCookie(request, RELAY_COOKIE) === "1") {
    log("callback relayed to the test site");
    return redirect(config.relayTo + config.callbackPath + url.search, 302, { "Set-Cookie": relayCookie(config, 0) });
  }

  const id = readCookie(request, PENDING_COOKIE);
  const pending = validId(id) ? await logins("p:" + id).take() : null;
  if (!pending || !(pending.expiresAt > now())) { log("callback without a matching login attempt"); return fail("/", "expired"); }
  const returned = url.searchParams.get("state");
  if (returned && returned !== pending.state) { log("callback state mismatch"); return fail(pending.back, "failed"); }
  const code = url.searchParams.get("authorization_code") || url.searchParams.get("code") || "";
  if (!code) { log("callback without authorization code (declined?)"); return fail(pending.back, "denied"); }

  let token, user;
  try {
    token = await exchangeCode(ctx, code);
    user = await fetchUser(ctx, token.accessToken);
  } catch (e) {
    // 只记哪一步、HTTP 状态和知乎的错误码与说明（不含 Token、授权码和密钥），便于用 wrangler tail 排查
    log(e instanceof ZhihuAuthError ? `login failed: ${scrub(e.message, [config.appKey, code])}` : "login failed: unexpected error");
    return fail(pending.back, "failed");
  }

  const previous = readCookie(request, SESSION_COOKIE);
  if (validId(previous)) await logins("s:" + previous).drop();
  const ttl = token.expiresIn * 1000;
  const expiresAt = now() + (ttl > SKEW_MS * 2 ? ttl - SKEW_MS : ttl);
  const sid = randomId();
  await logins("s:" + sid).put({ token: token.accessToken, user }, expiresAt);
  log("login succeeded");
  await recordMetrics(ctx.env, { logins: 1 });
  const headers = new Headers({ Location: pending.back, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  headers.append("Set-Cookie", clear);
  headers.append("Set-Cookie", cookie(SESSION_COOKIE, sid, Math.floor((expiresAt - now()) / 1000), "/", config.secure));
  return new Response(null, { status: 303, headers });
}

async function logout({ request, url, config, logins }) {
  // 只接受本站页面发来的退出（Cookie 是 SameSite=Lax，这里再挡一层）
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return json({ error: "forbidden" }, 403);
  const sid = readCookie(request, SESSION_COOKIE);
  if (validId(sid)) await logins("s:" + sid).drop();
  return json({ ok: true }, 200, { "Set-Cookie": cookie(SESSION_COOKIE, "", 0, "/", config.secure) });
}

/* ---------- 调知乎 ---------- */

export class ZhihuAuthError extends Error {}

async function call(ctx, path, init) {
  let res;
  try { res = await ctx.fetch(ctx.config.base + path, { ...init, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) }); }
  catch (e) { throw new ZhihuAuthError(`${path} network error (${e && e.name || "Error"})`); }
  const text = await res.text();
  let body = null;
  try { body = text ? parseLossless(text) : null; } catch (e) { throw new ZhihuAuthError(`${path} HTTP ${res.status}, not JSON (${res.headers.get("Content-Type") || "no type"})`); }
  return { status: res.status, body };
}

// 知乎出错时常是 HTTP 200 加 {"code": 20001, "data": "说明"}：把错误码和说明带进日志
function why(path, status, body) {
  const code = body && typeof body === "object" && body.code !== undefined ? ` code ${String(body.code).slice(0, 12)}` : "";
  const note = body && typeof body === "object" ? [body.data, body.message, body.msg, body.error, body.error_description].find(v => typeof v === "string") : "";
  return `${path} HTTP ${status}${code}${note ? ": " + note.replace(/\s+/g, " ").slice(0, 120) : ""}`;
}
const scrub = (text, secrets) => secrets.filter(v => v && v.length >= 3).reduce((t, v) => t.split(v).join("***"), text);

// 成功体可能在顶层，也可能包在 data 里；业务码 20000 表示成功
function payload(body, ok) {
  if (body && typeof body === "object") {
    if (ok(body)) return body;
    if (body.data && typeof body.data === "object" && ok(body.data)) return body.data;
  }
  return null;
}

async function exchangeCode(ctx, code) {
  const { config } = ctx;
  const form = new URLSearchParams({ app_id: config.appId, app_key: config.appKey, grant_type: "authorization_code", redirect_uri: config.redirectUri, code });
  const { status, body } = await call(ctx, "/access_token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form.toString(),
  });
  const p = payload(body, b => typeof b.access_token === "string" && b.access_token);
  if (!p) throw new ZhihuAuthError(why("/access_token", status, body));
  const expiresIn = Number(p.expires_in);
  return { accessToken: p.access_token, expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : DEFAULT_EXPIRES_IN };
}

export async function accountKey(user) {
  const id = (user && (user.uid || user.hashId)) || "";
  if (!id) return "";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("zhixin-account:" + id));
  return [...new Uint8Array(digest)].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function fetchUser(ctx, accessToken) {
  const { status, body } = await call(ctx, "/user", { method: "GET", headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" } });
  const p = status === 200 ? payload(body, b => idString(b.uid) || (typeof b.hash_id === "string" && b.hash_id)) : null;
  if (!p) throw new ZhihuAuthError(why("/user", status, body));
  // 只留网页要用的字段，不存邮箱和手机号
  return {
    uid: idString(p.uid),
    hashId: typeof p.hash_id === "string" ? p.hash_id : "",
    name: str(p.fullname, 40) || "知乎用户",
    headline: str(p.headline, 80),
    avatar: /^https:\/\/[^\s"'<>]+$/.test(p.avatar_path || "") ? p.avatar_path : "",
  };
}

/* ---------- 本机 Mock：没有凭证时也能走通（只在 localhost 生效） ---------- */

const MOCK_AUTHORIZE = "/__mock/zhihu/authorize";

function mockAuthorizePage(url) {
  const back = url.searchParams.get("redirect_uri") || "/";
  const state = url.searchParams.get("state");
  const ok = new URL(back); ok.searchParams.set("authorization_code", "mock-code");
  const no = new URL(back);
  if (state && url.searchParams.get("echo_state") === "1") ok.searchParams.set("state", state);
  const html = `<!DOCTYPE html><meta charset="utf-8"><title>知乎授权（本机模拟）</title>
<body style="font:15px system-ui;max-width:420px;margin:80px auto;line-height:1.6">
<h1 style="font-size:20px">知乎授权（本机模拟）</h1><p>「知新」想读取你的知乎昵称和头像。</p>
<p><a id="allow" href="${escAttr(ok.toString())}">同意</a> · <a id="deny" href="${escAttr(no.toString())}">拒绝</a></p></body>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

function mockZhihu(config) {
  return async (input, init = {}) => {
    const path = String(input).slice(MOCK_BASE.length);
    const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    if (path === "/access_token") {
      const form = new URLSearchParams(init.body || "");
      if (form.get("code") !== "mock-code" || form.get("app_key") !== config.appKey || form.get("redirect_uri") !== config.redirectUri) return reply(400, { error: "invalid_grant" });
      return reply(200, { access_token: "mock-token-" + randomId(), token_type: "Bearer", expires_in: 3600 });
    }
    if (path === "/user") {
      if (!/^Bearer mock-token-/.test(new Headers(init.headers).get("Authorization") || "")) return reply(401, { error: "unauthorized" });
      return new Response('{"uid":969570047710216200,"hash_id":"mock0e4f7a","fullname":"示例答主","headline":"后端工程师，写点踩过的坑","avatar_path":"","email":"","phone_no":""}', { headers: { "Content-Type": "application/json" } });
    }
    return reply(404, { error: "not found" });
  };
}

/* ---------- 小工具 ---------- */

function log(message) { console.log(`[zhihu-login] ${message}`); }

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
});

function redirect(location, status = 303, headers = {}) {
  return new Response(null, { status, headers: { Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", ...headers } });
}

function cookie(name, value, maxAge, path, secure) {
  return `${name}=${value}; Path=${path}; Max-Age=${Math.max(0, maxAge)}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function readCookie(request, name) {
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

// 会话号：32 个随机字节，base64url
function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const validId = id => typeof id === "string" && /^[A-Za-z0-9_-]{43}$/.test(id);

/** 登录后回到哪里：只允许本站的相对路径，挡开放跳转 */
export function safeReturnTo(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) return "/";
  return value.slice(0, 200);
}

function withResult(back, result) {
  const u = new URL(back, "https://x.invalid");
  u.searchParams.set("zhihu", result);
  return u.pathname + u.search + u.hash;
}

const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
const escAttr = s => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// uid 是 int64，可能超过 JS 安全整数：解析时把这样的整数原样留成字符串
function parseLossless(text) {
  return JSON.parse(text, (key, value, context) =>
    typeof value === "number" && !Number.isSafeInteger(value) && context && /^-?\d+$/.test(context.source) ? context.source : value);
}
function idString(v) {
  if (typeof v === "string") return v;
  if (typeof v === "number" && Number.isSafeInteger(v)) return String(v);
  return "";
}

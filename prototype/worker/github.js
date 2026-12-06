// GitHub：用我们注册的 GitHub App 拿作者的授权（D030）。App 只要 Contents 和 Metadata 只读，
// 作者把 App 装到哪些仓库，知新就只读得到哪些：没装的账号里，公开仓库也读不到。
// 文档：https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
const API = "https://api.github.com";
const SEGMENT = /^(?!\.{1,2}$)[^/]+$/;

export function githubClient(env, doFetch = fetch) {
  const { GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret, GITHUB_REDIRECT_URI: redirect, GITHUB_APP_SLUG: slug } = env;
  const configured = !!(id && secret && redirect);
  async function request(url, init = {}) {
    const r = await doFetch(url, {
      ...init,
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "zhixin", ...init.headers },
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    // 只带状态码，不带凭证；401 多半是令牌过期（8 小时），调用方据此请作者重新连接
    if (!r.ok) throw Object.assign(new Error(`GitHub 请求失败 ${r.status}`), { status: r.status });
    return r.status === 204 ? null : r.json();
  }
  const get = (path, token) => request(API + path, { headers: { Authorization: "Bearer " + token } });
  // 作者还没装 App 时给的安装地址；没配 GITHUB_APP_SLUG 是 null
  const install = slug ? `https://github.com/apps/${encodeURIComponent(slug)}/installations/new` : null;
  const oauth = state => "https://github.com/login/oauth/authorize?" + new URLSearchParams({ client_id: id, redirect_uri: redirect, state });
  return {
    configured,
    redirect,
    install,
    oauth,
    // 连接合成一步（D032）：先到安装页选仓库，装完 GitHub 接着授权、回到回调（App 里要勾 Request user authorization during installation）。
    // 这个浏览器连过的（installed）直接授权：装过的人打开安装页只会看到设置页，回不来
    authorize(state, installed = false) {
      return install && !installed ? install + "?" + new URLSearchParams({ state }) : oauth(state);
    },
    // shortcut: 只存访问令牌，8 小时后过期就请作者重新连接；要无感续期再存 refresh_token
    async exchange(code) {
      const result = await request("https://github.com/login/oauth/access_token", {
        method: "POST",
        // 不写 application/json 的话，GitHub 回的是表单格式
        headers: { Accept: "application/json" },
        body: new URLSearchParams({ client_id: id, client_secret: secret, code, redirect_uri: redirect }),
      });
      // 授权码不对时 GitHub 也回 200，只是带 error
      if (typeof result.access_token !== "string" || !result.access_token) throw new Error(`GitHub 授权失败 ${result.error || ""}`.trim());
      return result.access_token;
    },
    async revoke(token) {
      await request(`${API}/applications/${encodeURIComponent(id)}/token`, {
        method: "DELETE",
        headers: { Authorization: "Basic " + btoa(id + ":" + secret), "Content-Type": "application/json" },
        body: JSON.stringify({ access_token: token }),
      });
    },
    // 装了 App 的仓库，按最近推送排，最多 8 个
    async recent(token) {
      const { installations } = await get("/user/installations?per_page=5", token);
      const lists = await Promise.all(installations.map(i => get(`/user/installations/${i.id}/repositories?per_page=100`, token)));
      return lists.flatMap(l => l.repositories)
        .sort((a, b) => String(b.pushed_at).localeCompare(String(a.pushed_at)))
        .slice(0, 8)
        .map(r => ({ repo: r.full_name, description: String(r.description || "").slice(0, 160), pushed: r.pushed_at }));
    },
    // 读仓库里的一个目录或文件。path 是空串时读根目录
    // max：文件正文最多给多少字。整理经历时读开头一段，取细节时给大一些
    async read(token, repo, path, max = 4000) {
      const parts = [...repo.split("/"), ...(path ? path.split("/") : [])];
      if (!parts.every(p => SEGMENT.test(p))) throw Object.assign(new Error("bad path"), { status: 400 });
      const [owner, name, ...rest] = parts.map(encodeURIComponent);
      const item = await get(`/repos/${owner}/${name}/contents` + rest.map(p => "/" + p).join(""), token);
      if (Array.isArray(item)) return { type: "dir", entries: item.slice(0, 100).map(e => ({ path: e.path, type: e.type })) };
      if (item.type !== "file" || item.encoding !== "base64") return { type: item.type, text: "" };
      // 图片之类不是 UTF-8 的文件读不出文字，当成空的
      let text;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(item.content.replace(/\s/g, "")), c => c.charCodeAt(0))); }
      catch (e) { return { type: "file", text: "" }; }
      return { type: "file", text: text.slice(0, max), truncated: text.length > max };
    },
  };
}

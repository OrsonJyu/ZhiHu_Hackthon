// 演示视频按段读取（worker/video.js）：Safari 放视频、拖进度条都要 206 和 Content-Range。
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRange, serveVideo } from "../prototype/worker/video.js";

const SIZE = 100_000;
const FILE = Uint8Array.from({ length: SIZE }, (_, i) => i % 251);

// 模拟静态资源：不认 Range，总是回整个文件；故意切成大小不一的块
function fakeAssets() {
  const calls = [];
  return {
    calls,
    async fetch(request) {
      calls.push(request);
      if (!new URL(request.url).pathname.endsWith("/demo.mp4")) return new Response("not found", { status: 404 });
      let pos = 0;
      const body = new ReadableStream({
        pull(c) {
          if (pos >= SIZE) return c.close();
          const n = 7000 + (pos % 3) * 1000;
          c.enqueue(FILE.slice(pos, pos + n));
          pos += n;
        },
      });
      return new Response(body, { headers: { "Content-Type": "video/mp4", "Content-Length": String(SIZE), ETag: '"abc"' } });
    },
  };
}

const get = (path, headers = {}, method = "GET") => new Request(`https://zhihu.tanghao.space${path}`, { method, headers });
const bytes = async res => new Uint8Array(await res.arrayBuffer());

test("Range 解析：三种写法、越界、看不懂的", () => {
  assert.deepEqual(parseRange("bytes=0-1", SIZE), { start: 0, end: 1 });
  assert.deepEqual(parseRange("bytes=500-", SIZE), { start: 500, end: SIZE - 1 });
  assert.deepEqual(parseRange("bytes=-100", SIZE), { start: SIZE - 100, end: SIZE - 1 });
  assert.deepEqual(parseRange("bytes=10-999999", SIZE), { start: 10, end: SIZE - 1 });
  assert.deepEqual(parseRange(`bytes=${SIZE}-`, SIZE), { unsatisfiable: true });
  assert.equal(parseRange("bytes=0-1,5-9", SIZE), null);
  assert.equal(parseRange("bytes=9-3", SIZE), null);
  assert.equal(parseRange("items=0-1", SIZE), null);
});

test("别的路径不管；/video/ 下的播放页原样交给静态资源", async () => {
  assert.equal(await serveVideo(get("/index.html"), fakeAssets()), null);
  const assets = fakeAssets();
  const page = await serveVideo(get("/video/", { Range: "bytes=0-1" }), assets);
  assert.equal(page.status, 404); // 假的静态资源只有 demo.mp4
  assert.equal(assets.calls[0].headers.get("Range"), "bytes=0-1");
  assert.equal(page.headers.get("Content-Range"), null);
});

test("Safari 先要两个字节：回 206 和总长", async () => {
  const res = await serveVideo(get("/video/demo.mp4", { Range: "bytes=0-1" }), fakeAssets());
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("Content-Range"), `bytes 0-1/${SIZE}`);
  assert.equal(res.headers.get("Content-Length"), "2");
  assert.equal(res.headers.get("Accept-Ranges"), "bytes");
  assert.equal(res.headers.get("Content-Type"), "video/mp4");
  assert.deepEqual(await bytes(res), FILE.slice(0, 2));
});

test("拖进度条：从中间开始，跨块也一字不差", async () => {
  for (const [a, b] of [[12345, 54321], [6999, 7000], [SIZE - 10, SIZE - 1]]) {
    const res = await serveVideo(get("/video/demo.mp4", { Range: `bytes=${a}-${b}` }), fakeAssets());
    assert.equal(res.status, 206);
    assert.equal(res.headers.get("Content-Range"), `bytes ${a}-${b}/${SIZE}`);
    assert.deepEqual(await bytes(res), FILE.slice(a, b + 1));
  }
  const open = await serveVideo(get("/video/demo.mp4", { Range: "bytes=40000-" }), fakeAssets());
  assert.deepEqual(await bytes(open), FILE.slice(40000));
  const whole = await serveVideo(get("/video/demo.mp4", { Range: "bytes=0-" }), fakeAssets());
  assert.equal(whole.status, 206);
  assert.deepEqual(await bytes(whole), FILE);
});

test("取静态资源时不带 Range（它不认），越界回 416", async () => {
  const assets = fakeAssets();
  const res = await serveVideo(get("/video/demo.mp4", { Range: `bytes=${SIZE}-` }), assets);
  assert.equal(res.status, 416);
  assert.equal(res.headers.get("Content-Range"), `bytes */${SIZE}`);
  assert.equal(assets.calls[0].headers.get("Range"), null);
});

test("没带 Range：交给静态资源，补上 Accept-Ranges；文件不在就是 404", async () => {
  const res = await serveVideo(get("/video/demo.mp4"), fakeAssets());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Accept-Ranges"), "bytes");
  assert.equal((await bytes(res)).byteLength, SIZE);
  const missing = await serveVideo(get("/video/nope.mp4", { Range: "bytes=0-1" }), fakeAssets());
  assert.equal(missing.status, 404);
});

test("If-Range 对不上就回整个文件；HEAD 不带正文；POST 不行", async () => {
  const stale = await serveVideo(get("/video/demo.mp4", { Range: "bytes=0-1", "If-Range": '"old"' }), fakeAssets());
  assert.equal(stale.status, 200);
  assert.equal(stale.headers.get("Content-Length"), String(SIZE));
  const head = await serveVideo(get("/video/demo.mp4", { Range: "bytes=0-1" }, "HEAD"), fakeAssets());
  assert.equal(head.status, 206);
  assert.equal(head.body, null);
  const post = await serveVideo(get("/video/demo.mp4", {}, "POST"), fakeAssets());
  assert.equal(post.status, 405);
});

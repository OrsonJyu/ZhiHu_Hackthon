// 演示视频 /video/*：静态资源本身不支持按段读取（带 Range 的请求也回整个文件、200），
// Safari 播放视频必须按段读，拖进度条也要用，所以这个路径先进 Worker（wrangler.jsonc 的 assets.run_worker_first），
// 从静态资源取出文件，按 Range 回 206 和那一段。只支持一段（bytes=a-b、bytes=a-、bytes=-n），多段就回整个文件。
// Cloudflare 的说明：https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/

export const VIDEO_PREFIX = "/video/";

/** 解析 Range 头。返回 { start, end }（含 end），不满足时 { unsatisfiable: true }，看不懂或多段时 null（回整个文件）。 */
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || "").trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start, end;
  if (m[1] === "") {
    const suffix = Number(m[2]);
    if (suffix === 0) return { unsatisfiable: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
    if (m[2] !== "" && Number(m[2]) < start) return null;
  }
  if (start >= size) return { unsatisfiable: true };
  return { start, end };
}

/** 从流里跳过 start 个字节，只留 length 个字节，够了就停止读。 */
export function sliceStream(body, start, length) {
  const reader = body.getReader();
  let skip = start;
  let left = length;
  return new ReadableStream({
    async pull(controller) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) { controller.close(); return; }
        let chunk = value;
        if (skip > 0) {
          if (chunk.byteLength <= skip) { skip -= chunk.byteLength; continue; }
          chunk = chunk.subarray(skip);
          skip = 0;
        }
        if (chunk.byteLength >= left) {
          controller.enqueue(chunk.subarray(0, left));
          left = 0;
          controller.close();
          await reader.cancel();
          return;
        }
        left -= chunk.byteLength;
        controller.enqueue(chunk);
        return;
      }
    },
    cancel(reason) { return reader.cancel(reason); },
  });
}

/** 让响应带上长度：Workers 里用 FixedLengthStream（不然会变成分块传输），别处原样返回。 */
function withLength(stream, length) {
  if (typeof FixedLengthStream !== "function") return stream;
  const fixed = new FixedLengthStream(length);
  stream.pipeTo(fixed.writable).catch(() => {});
  return fixed.readable;
}

/** 处理 /video/* 的请求；别的路径返回 null。assets 是静态资源的绑定（env.ASSETS）。 */
export async function serveVideo(request, assets) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(VIDEO_PREFIX)) return null;
  // /video/ 下别的文件（播放页 index.html）照常由静态资源响应
  if (!url.pathname.endsWith(".mp4")) return assets.fetch(request);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  const range = request.headers.get("Range");
  // 没带 Range：交给静态资源原样处理（缓存、304 都照旧），只补一个 Accept-Ranges 告诉浏览器可以按段读
  if (!range) {
    const res = await assets.fetch(request);
    if (!res.ok) return res;
    const headers = new Headers(res.headers);
    headers.set("Accept-Ranges", "bytes");
    return new Response(res.body, { status: res.status, headers });
  }

  const res = await assets.fetch(new Request(url.origin + url.pathname, { method: "GET" }));
  if (!res.ok || !res.body) return res;
  let size = Number(res.headers.get("Content-Length"));
  let body = res.body;
  if (!Number.isFinite(size) || size <= 0 || res.headers.has("Content-Encoding")) {
    // 拿不到准确的长度：读进内存再切（视频不到 25 MB）
    const bytes = new Uint8Array(await res.arrayBuffer());
    size = bytes.byteLength;
    body = new Blob([bytes]).stream();
  }

  const headers = new Headers();
  for (const name of ["Content-Type", "ETag", "Last-Modified", "Cache-Control"]) {
    const v = res.headers.get(name);
    if (v) headers.set(name, v);
  }
  headers.set("Accept-Ranges", "bytes");

  // If-Range 对不上（文件换过了）：回整个新文件
  const ifRange = request.headers.get("If-Range");
  const etag = res.headers.get("ETag");
  const r = ifRange && etag && ifRange !== etag ? null : parseRange(range, size);

  if (r?.unsatisfiable) {
    body.cancel().catch(() => {});
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  if (!r) {
    headers.set("Content-Length", String(size));
    if (request.method === "HEAD") { body.cancel().catch(() => {}); return new Response(null, { status: 200, headers }); }
    return new Response(withLength(body, size), { status: 200, headers });
  }

  const length = r.end - r.start + 1;
  headers.set("Content-Range", `bytes ${r.start}-${r.end}/${size}`);
  headers.set("Content-Length", String(length));
  if (request.method === "HEAD") { body.cancel().catch(() => {}); return new Response(null, { status: 206, headers }); }
  const part = r.start === 0 && length === size ? body : sliceStream(body, r.start, length);
  return new Response(withLength(part, length), { status: 206, headers });
}

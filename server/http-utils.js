// 小工具：Cookie、JSON 响应、跳转、静态文件。不依赖第三方框架。

import { readFile } from 'node:fs/promises';
import path from 'node:path';

export function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!name || name in cookies) continue;
    try {
      cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      // 忽略无法解码的 Cookie。
    }
  }
  return cookies;
}

/** 生成 Set-Cookie。默认 HttpOnly、SameSite=Lax、Path=/。 */
export function serializeCookie(name, value, { maxAge, secure, sameSite = 'Lax', httpOnly = true } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', `SameSite=${sameSite}`];
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  return parts.join('; ');
}

export function appendCookie(res, cookie) {
  const existing = res.getHeader('Set-Cookie');
  const list = existing ? [].concat(existing) : [];
  list.push(cookie);
  res.setHeader('Set-Cookie', list);
}

export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function redirect(res, location) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

export function sendHtml(res, status, html) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(html);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** 从 root 目录返回静态文件；返回 false 表示没找到，交给下一个处理。 */
export async function serveStatic(res, root, pathname) {
  let relative;
  try {
    relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  } catch {
    return false;
  }
  const file = path.resolve(root, `.${relative}`);
  if (!file.startsWith(path.resolve(root) + path.sep)) return false;
  try {
    const data = await readFile(file);
    res.statusCode = 200;
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

/** 只允许站内相对路径，防止登录后被带去外站。 */
export function safeReturnTo(value) {
  // 浏览器会忽略 URL 里的制表符和换行，"/\t/evil.com" 会变成 "//evil.com"，所以一并拒绝。
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')
      || value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) {
    return '/';
  }
  return value;
}

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

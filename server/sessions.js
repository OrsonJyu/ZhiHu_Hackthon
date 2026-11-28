// 进程内会话存储。浏览器只拿随机会话标识，OAuth Token 留在这里。
// 适合单进程 Demo（AI Works 不支持数据库）；进程重启后用户需要重新登录。
// 多实例部署时换成共享存储，接口保持 create/get/destroy 不变。

import { randomBytes } from 'node:crypto';

export function randomId(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

export class MemoryStore {
  /** @param {{maxEntries?: number, now?: () => number}} options */
  constructor({ maxEntries = 10_000, now = Date.now } = {}) {
    this.entries = new Map();
    this.maxEntries = maxEntries;
    this.now = now;
  }

  /** 保存一条记录，返回新生成的标识。expiresAt 为毫秒时间戳。 */
  create(value, expiresAt) {
    this.sweep();
    if (this.entries.size >= this.maxEntries) {
      // 满了先丢最早的一条，防止内存无限增长。
      const oldest = this.entries.keys().next().value;
      this.entries.delete(oldest);
    }
    const id = randomId();
    this.entries.set(id, { value, expiresAt });
    return id;
  }

  get(id) {
    if (!id) return null;
    const entry = this.entries.get(id);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(id);
      return null;
    }
    return { ...entry.value, expiresAt: entry.expiresAt };
  }

  /** 取出并删除，用于一次性的登录请求。 */
  take(id) {
    const value = this.get(id);
    if (id) this.entries.delete(id);
    return value;
  }

  destroy(id) {
    if (id) this.entries.delete(id);
  }

  sweep() {
    const now = this.now();
    for (const [id, entry] of this.entries) if (entry.expiresAt <= now) this.entries.delete(id);
  }

  get size() {
    return this.entries.size;
  }
}

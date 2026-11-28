// 无损解析知乎接口的 JSON。
// /user 返回的 uid 是 int64，可能超过 JavaScript 安全整数范围；
// 普通 JSON.parse 会先把它变成不精确的 Number，之后再转字符串也救不回来。
// 这里把超出安全范围的整数原样保留成字符串。

let supportsSource;

function detectSourceSupport() {
  if (supportsSource === undefined) {
    let seen = false;
    JSON.parse('1', (_key, value, context) => {
      seen = Boolean(context && typeof context.source === 'string');
      return value;
    });
    supportsSource = seen;
  }
  return supportsSource;
}

/**
 * 旧版 Node 没有 reviver 的 context.source 时使用：
 * 扫描 JSON 文本，把字符串之外、超出安全范围的整数字面量加上引号。
 */
export function quoteUnsafeIntegers(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"') {
      // 原样复制整个字符串，处理转义。
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      const match = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(i));
      const literal = match ? match[0] : ch;
      const isInteger = /^-?\d+$/.test(literal);
      out += isInteger && !Number.isSafeInteger(Number(literal)) ? `"${literal}"` : literal;
      i += literal.length;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

export function parseJsonLossless(text) {
  if (detectSourceSupport()) {
    return JSON.parse(text, (_key, value, context) => {
      if (typeof value === 'number' && !Number.isSafeInteger(value)
          && context && /^-?\d+$/.test(context.source)) {
        return context.source;
      }
      return value;
    });
  }
  return JSON.parse(quoteUnsafeIntegers(text));
}

/** 把用户标识统一成字符串，安全范围内的数字也转成字符串。 */
export function idToString(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  if (typeof value === 'bigint') return value.toString();
  return '';
}

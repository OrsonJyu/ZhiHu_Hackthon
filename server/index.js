// 服务入口：npm start（真实知乎）或 npm run dev:mock（本地假知乎）。

import { existsSync } from 'node:fs';
import { createServer } from 'node:http';

import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config.js';

// 本地开发时读取 .env；部署平台直接注入环境变量。
if (existsSync('.env') && typeof process.loadEnvFile === 'function') process.loadEnvFile('.env');

let config;
try {
  config = loadConfig();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(`[config] ${error.message}`);
    process.exit(1);
  }
  throw error;
}

const server = createServer(createApp(config));
server.listen(config.port, () => {
  const mode = config.mock ? 'Mock 模式（假知乎，数据虚构）' : '知乎线上接口';
  console.info(`[server] http://localhost:${config.port} · ${mode} · 回调路径 ${config.callbackPath}`);
});

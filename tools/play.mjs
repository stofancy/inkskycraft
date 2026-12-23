import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { preview } from 'vite';
import { findChrome, root } from './lab/environment.mjs';

const chrome = findChrome();
if (!chrome) throw Error('没有可用浏览器。运行 npm run doctor 或设置 CHROME_PATH。');
// 桌面试玩保留原有来源和用户数据目录。端口占用时直接报错，绝不打开另一个分支。
const server = await preview({root,logLevel:'error',preview:{host:'127.0.0.1',port:4173,strictPort:true,open:false}});
try {
  const url = server.resolvedUrls?.local[0];
  if (!url) throw Error('未能读取本地试玩地址');
  const app = spawn(chrome,[
    '--user-data-dir=' + join(homedir(),'.cache/inksky-chrome'),'--app=' + url,
    '--start-fullscreen','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required',
    '--no-first-run','--no-default-browser-check',
  ],{stdio:'inherit'});
  const stop = () => app.kill('SIGTERM');
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  const [code,signal] = await once(app,'exit');
  if (code !== 0 && !signal) process.exitCode = code;
} finally { await server.close(); }

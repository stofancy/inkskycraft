// 每次都从当前源码启动独立服务，避免误测已开的其他分支或旧 dist。
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const checks = ['mantra', 'mantra-tactics', 'paper', 'inheritance', 'raid', 'lifeline',
  'direct-moves', 'brush-seals', 'drill-path', 'trace', 'pilgrimage'];
console.log('本次试玩源码', root);
try {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  console.log(git('rev-parse', '--short', 'HEAD'), git('status', '--short', '--branch').split('\n')[0],
    git('status', '--porcelain') ? '含未提交改动' : '已提交');
} catch {
  console.log('未读到 Git 版本信息，按当前目录内容检查');
}

const server = await createServer({
  root, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, open: false },
});
try {
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (!url) throw Error('本地试玩服务没有提供地址');
  for (const check of checks) {
    console.log('\n检查', check);
    const child = spawn(process.execPath, ['tools/validate-' + check + '.mjs', ...(['drill-path','mantra-tactics'].includes(check) ? [] : [url])],
      { cwd: root, stdio: 'inherit' });
    const [code, signal] = await once(child, 'close');
    if (code !== 0) throw Error(check + ' 失败，退出原因 ' + (signal ?? code));
  }
  console.log('通过 ' + checks.length + ' 组实战检查');
} finally {
  await server.close();
}

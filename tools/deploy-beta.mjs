// npm run beta：推送当前分支，构建，部署到 Cloudflare 的 beta，再核对线上就是这一版。平时只打印一行结果。
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { buildRevision } from './build-revision.mjs';

const site = 'https://inksky-beta.ztmdsbt.site/';
// 核对只走这个地址。新域名有边缘缓存，文件没同步完就去取，会把错误内容存下来。
const origin = 'https://beta.inkskycraft.pages.dev/';
const root = new URL('../', import.meta.url);
function run(name, command, args) {
  const r = spawnSync(command, args, { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  const text = (r.stdout ?? '') + (r.stderr ?? '');
  if (r.status !== 0) {
    console.error(`${name}失败\n${r.error ?? ''}${text.trim().split('\n').slice(-15).join('\n')}`);
    process.exit(1);
  }
  return text.trim();
}

const branch = run('读取分支', 'git', ['branch', '--show-current']);
if (!branch || branch === 'main') { console.error('请在自己的分支上部署，不要用 main'); process.exit(1); }
if (run('检查改动', 'git', ['status', '--porcelain'])) { console.error('还有没提交的改动，先提交再部署'); process.exit(1); }
run('推送', 'git', ['push', '-q', 'origin', branch]);
run('构建', 'npm', ['run', '-s', 'build']);
run('部署', 'wrangler', ['pages', 'deploy', 'dist', '--project-name', 'inkskycraft', '--branch', 'beta']);

// 新图片同步到各节点要一会儿，这期间谁打开网站，节点就把「没有这个文件」存上一天。
// 带随机参数取一遍，不碰正式地址的缓存，全都取得到才算部署完。
async function synced() {
  let left = readdirSync(new URL('dist/art/', root), { recursive: true, withFileTypes: true })
    .filter(f => f.isFile() && /\.(avif|webp|png)$/.test(f.name))
    .map(f => relative(fileURLToPath(new URL('dist/', root)), join(f.parentPath, f.name)).replaceAll('\\', '/'));
  for (let i = 0; left.length && i < 30; i++) {
    if (i) await sleep(2000);
    const missing = [];
    for (let n = 0; n < left.length; n += 24) await Promise.all(left.slice(n, n + 24).map(async path => {
      const ok = await fetch(`${site}${path}?sync=${Date.now()}`, { method: 'HEAD' }).then(r => r.ok, () => false);
      if (!ok) missing.push(path);
    }));
    left = missing;
  }
  if (!left.length) return;
  console.error(`部署命令成功，但一分钟后仍有 ${left.length} 张图取不到：${left.slice(0, 3).join('、')}`);
  process.exit(1);
}

const revision = buildRevision();
for (let i = 0; i < 20; i++) {
  try {
    const page = await (await fetch(origin, { cache: 'no-store' })).text();
    const scripts = [...page.matchAll(/js\/[\w-]+\.js/g)].map(m => origin + m[0]);
    const code = await Promise.all(scripts.map(async url => (await fetch(url)).text()));
    if (code.some(text => text.includes(revision))) {
      await synced();
      console.log(`已部署 ${revision}  ${site}?paper=1`);
      process.exit(0);
    }
  } catch { /* 刚部署完可能短暂取不到，再等 */ }
  await sleep(2000);
}
console.error('部署命令成功，但 40 秒内线上还不是 ' + revision);
process.exit(1);

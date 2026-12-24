// npm run release：在 main 上构建并发布正式版到 Cloudflare Pages 和成都服务器。
// 支持 --cf-only / --chengdu-only / --skip-build。
// 成都服务器的地址只放在本机 .env.release，不进仓库：
//   INKSKY_CD_SITE=https://…/inksky/      INKSKY_CD_TARGET=主机:/目录/
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { buildRevision } from './build-revision.mjs';
import { missingArt } from './deploy-sync.mjs';

const CF_SITE = 'https://inksky.ztmdsbt.site/';
// 核对只走这个地址。正式域名有边缘缓存，文件没同步完就去取，会把错误内容存下来。
const CF_ORIGIN = 'https://inkskycraft.pages.dev/';
const root = new URL('../', import.meta.url);
const local = fileURLToPath(new URL('.env.release', root));
if (existsSync(local)) process.loadEnvFile(local);
const { INKSKY_CD_SITE: CD_SITE, INKSKY_CD_TARGET: CD_TARGET } = process.env;
const args = new Set(process.argv.slice(2));
const doCf = !args.has('--chengdu-only');
const doCd = !args.has('--cf-only');

function stop(message) {
  console.error(message);
  process.exit(1);
}

function run(name, command, cmdArgs, inherit = false) {
  const r = spawnSync(command, cmdArgs, {
    cwd: root,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : 'pipe',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) {
    const detail = inherit ? '' : `${r.error ?? ''}${((r.stdout ?? '') + (r.stderr ?? '')).trim().split('\n').slice(-15).join('\n')}`;
    stop(`${name}失败${detail ? '\n' + detail : ''}`);
  }
  return (r.stdout ?? '').trim();
}

const branch = run('读取分支', 'git', ['branch', '--show-current']);
if (branch !== 'main') stop(`正式版只能在 main 分支发布，当前是 ${branch || '(detached)'}`);
if (run('检查改动', 'git', ['status', '--porcelain', '--untracked-files=no'])) stop('还有没提交的改动，先提交再发布');
if (doCd && !(CD_SITE && CD_TARGET)) stop('缺少成都服务器地址，请在 .env.release 里填写，或改用 --cf-only');

if (!args.has('--skip-build')) run('构建', 'npm', ['run', 'build'], true);

const revision = buildRevision();
console.log(`发布正式版 ${revision} ...`);

if (doCf) {
  run('部署 Cloudflare', 'wrangler', ['pages', 'deploy', 'dist', '--project-name', 'inkskycraft', '--branch', 'main'], true);
}

if (doCd) {
  run('同步成都服务器', 'rsync', [
    '-az', '--chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r', '--delete', 'dist/', CD_TARGET,
  ], true);
}

async function verify(label, source, site = source) {
  for (let i = 0; i < 30; i++) {
    try {
      const page = await (await fetch(source, { cache: 'no-store' })).text();
      const scripts = [...page.matchAll(/js\/[\w-]+\.js/g)].map(m => source + m[0]);
      const code = await Promise.all(scripts.map(async url => (await fetch(url, { cache: 'no-store' })).text()));
      if (code.some(text => text.includes(revision))) {
        const missing = await missingArt(site);
        if (missing.length) {
          console.error(`${label} 一分钟后仍有 ${missing.length} 个文件取不到：${missing.slice(0, 3).join('、')}`);
          return false;
        }
        console.log(`${label} OK: ${revision}  ${site}`);
        return true;
      }
    } catch { /* 等待节点同步 */ }
    await sleep(2000);
  }
  console.error(`${label} 校验超时：60 秒内线上还不是 ${revision}`);
  return false;
}

const results = await Promise.all([
  doCf ? verify('Cloudflare', CF_ORIGIN, CF_SITE) : true,
  doCd ? verify('成都服务器', CD_SITE) : true,
]);
if (results.some(ok => !ok)) process.exit(1);

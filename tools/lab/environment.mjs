// 从脚本定位工作区。无依赖也能诊断，目录层次中不要猜测另一份游戏的端口或版本。
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir, release } from 'node:os';
import { delimiter, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const runs = join(root, '.shots/lab');

export function program(name, env = process.env) {
  if (!name) return;
  const choices = /[\\/]/.test(name) ? [resolve(name)] : (env.PATH ?? '').split(delimiter).filter(Boolean).map(d => join(d, name));
  for (const path of choices) {
    try {
      accessSync(path, constants.X_OK);
      if (statSync(path).isFile()) return path;
    } catch { /* 继续看下一个 PATH 目录 */ }
  }
}

export function findChrome(env = process.env) {
  const preferred = env.CHROME_PATH || env.PUPPETEER_EXECUTABLE_PATH;
  if (preferred) return program(preferred, env);
  const cache = env.XDG_CACHE_HOME || join(env.HOME || homedir(), '.cache');
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) {
    const path = program(name, env);
    if (path) return path;
  }
  for (const [dir, pattern] of [
    [env.PLAYWRIGHT_BROWSERS_PATH || join(cache, 'ms-playwright'), /^chromium-\d+$/],
    [join(env.PUPPETEER_CACHE_DIR || join(cache, 'puppeteer'), 'chrome'), /^linux-/],
  ]) {
    let versions;
    try { versions = readdirSync(dir).filter(v => pattern.test(v)); } catch { continue; }
    versions.sort((a,b) => b.localeCompare(a, 'en', { numeric: true }));
    for (const version of versions) {
      for (const exe of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const path = program(join(dir, version, exe), env);
        if (path) return path;
      }
    }
  }
}

export function environment() {
  const chrome = findChrome(), ffmpeg = program(process.env.FFMPEG_PATH || 'ffmpeg');
  return { chrome, ffmpeg, node: process.version, taskset: process.platform === 'linux' && program('taskset') };
}

// WSL 无头浏览器未必能创建 Vulkan 的 WebGL2 上下文。旧截图工具仍支持显式选择渲染器。
export function captureFlags(env = process.env) {
  const software = env.SHOT_NOVK == null ? /microsoft/i.test(release()) : env.SHOT_NOVK !== '0';
  return software ? ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] : ['--use-angle=vulkan','--enable-features=Vulkan'];
}

export function logCaptureErrors(page) {
  const report = (kind,text) => {
    if (kind !== 'warning' && kind !== 'warn') process.exitCode = 1;
    console.log('[' + kind + ']',String(text).slice(0,2000));
  };
  page.on('pageerror', error => report('pageerror',error.message));
  page.on('console', message => {
    if (['warn','warning','error'].includes(message.type()) && !/GPU stall|CONTEXT_LOST_WEBGL/.test(message.text()))
      report(message.type(),message.text());
  });
}

export function diagnose(env) {
  const has = path => existsSync(join(root, path));
  const check = (name, ok, hint) => console.log('  ' + name + '  ' + (ok ? '✓ ' + (ok === true ? '' : ok) : '缺少，' + hint));
  const python = (path, code) => spawnSync(path, ['-c', code], {stdio:'ignore', timeout:4000}).status === 0;
  const deps = ['vite','typescript','puppeteer-core'].every(p => has('node_modules/' + p + '/package.json'));
  const [v,minor] = process.versions.node.split('.').map(Number);
  const nodeOk = (v === 22 && minor >= 12) || v > 22;
  check('Node ' + env.node, nodeOk, '浏览器检查需要 Node 22.12+');
  check('项目依赖', deps, '在项目目录安装 npm ci');
  check('浏览器', env.chrome, '指定可执行的 CHROME_PATH，可用本机 Playwright 的 Chromium');
  check('录制与拼图', env.ffmpeg, '指定 FFMPEG_PATH，逻辑验证和录制预演不需要');
  check('字体生成', python(join(root,'.venv/bin/python'), 'import fontTools, brotli'), 'npm run fonts:setup，字集未变可沿用已提交资源');
  check('切图和图片解码', python('python3','from PIL import Image, features; assert features.check("webp")'), '系统 python3 需要支持 WebP 的 Pillow');
  check('处理器限额', env.taskset, '本平台无 taskset，仍按顺序执行');
  return !!(env.chrome && deps && nodeOk);
}

function git(cwd, args) {
  const {status, stdout, stderr} = spawnSync('git', args, {
    cwd, encoding:'utf8', maxBuffer:16*1024*1024, env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},
  });
  if (status !== 0) throw Error('Git 读取失败 ' + (stderr?.trim() || args[0]));
  return stdout;
}

// 重命名的两端都能触发检查。即使工作区改动正好抵消暂存区改动，也保留相关路径。
export function changes(cwd = root, base) {
  const names = new Set();
  const collect = args => {
    for (const name of git(cwd,args).split('\0')) if (name) names.add(name);
  };
  const diff = ['diff','--no-renames','--name-only','-z'];
  if (base) {
    const ref = git(cwd, ['rev-parse','--verify','--end-of-options',base + '^{commit}']).trim();
    const from = git(cwd, ['merge-base',ref,'HEAD']).trim();
    collect([...diff, from, 'HEAD','--']);
  }
  collect([...diff,'--cached','--']);
  collect([...diff,'--']);
  collect(['ls-files','--others','--exclude-standard','-z','--']);
  return [...names].sort();
}

export function revision(cwd = root) {
  try {
    const head = git(cwd,['rev-parse','HEAD']).trim();
    const branch = git(cwd,['branch','--show-current']).trim() || 'detached';
    const files = changes(cwd);
    const modified = Object.fromEntries(files.map(f => {
      try { return [f, statSync(join(cwd,f)).mtimeMs]; } catch { return [f, null]; }
    }));
    return {cwd,head,branch,modified};
  } catch { return {cwd,head:null,branch:null,modified:{}}; }
}

export function describe(rev) {
  const n = Object.keys(rev.modified).length;
  return rev.cwd + '  ' + (rev.head ? rev.branch + ' @ ' + rev.head.slice(0,9) + (n ? '，' + n + ' 项本地变更' : '，已提交') : '无法确定 Git 版本');
}

// 只排除本批次自己的报告和已执行的字体生成步骤正常写入的文件。
const fontOutputs = new Set(['public/fonts/ui-text.woff2','public/fonts/ui-numbers.woff2',
  'public/fonts/OFL.txt','public/fonts/Noto-OFL.txt','src/ui/fonts.ts','assets/fonts/subset-report.json']);
export function drift(start,end,output,fonts = false) {
  const prefix = output && relative(start.cwd,output).split(sep).join('/') + '/';
  const paths = new Set([...Object.keys(start.modified),...Object.keys(end.modified)]);
  const changed = [...paths].filter(name => !(prefix && name.startsWith(prefix)) &&
    !(fonts && fontOutputs.has(name)) && start.modified[name] !== end.modified[name]);
  if (start.head !== end.head || start.branch !== end.branch || start.cwd !== end.cwd) changed.unshift('HEAD');
  return changed;
}

// 使用进程实际允许的 CPU 集合，兼容未从 0 起的容器配额。
export function cpuList(limit = 4) {
  const list = readFileSync('/proc/self/status','utf8').match(/^Cpus_allowed_list:\s*(.+)$/m)?.[1];
  const cpus = [];
  for (const part of (list ?? '').split(',')) {
    const [lo,hi=lo] = part.split('-').map(Number);
    for (let n=lo; n<=hi && cpus.length<limit; n++) cpus.push(n);
  }
  return cpus.join(',');
}

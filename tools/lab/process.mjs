import { spawn } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { cpuList, root } from './environment.mjs';

// Linux 的抽象套接字随进程退出释放。不同 worktree 共用同一名额，无需用 PID 文件猜测锁是否过期。
export async function acquire(signal, waitMs = 3600000, key = 'inksky-lab') {
  const name = key + '-' + (process.getuid?.() ?? 'user');
  const path = process.platform === 'linux' ? '\0' + name :
    process.platform === 'win32' ? '\\\\.\\pipe\\' + name : join(tmpdir(),name + '.sock');
  const started = Date.now();
  let notified = false;
  while (true) {
    signal.throwIfAborted();
    const lock = net.createServer(socket => socket.destroy());
    try {
      await new Promise((ok, fail) => lock.once('error',fail).listen(path, ok));
      return () => new Promise(resolve => lock.close(resolve));
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
      const left = waitMs - (Date.now() - started);
      if (left <= 0) throw Error('等待本机另一批图形任务超时。稍后重试。');
      if (!notified) console.log('已有一批图形任务，等待空位。按 Ctrl+C 可取消。');
      notified = true;
      await sleep(Math.min(left,400), undefined, { signal });
    }
  }
}

function send(pid, sig) {
  try { process.kill(pid,sig); } catch (error) { if (error.code !== 'ESRCH') throw error; }
}

// Puppeteer 可能让 Chrome 成为新的进程组。仅回收本步骤私有临时目录里的测试浏览器，绝不按进程名清场。
function remainingBrowsers(dir) {
  if (process.platform !== 'linux') return [];
  const pids = [];
  for (const id of readdirSync('/proc')) {
    if (!/^\d+$/.test(id)) continue;
    try {
      const args = readFileSync('/proc/' + id + '/cmdline','utf8').split('\0');
      if (args.some(a => a.startsWith('--user-data-dir=' + dir + '/puppeteer_dev_chrome_profile-'))) pids.push(Number(id));
    } catch { /* 已退出或属于别的用户。 */ }
  }
  return pids;
}

function memory(pid) {
  try { return 1024 * Number(readFileSync('/proc/' + pid + '/status','utf8').match(/VmRSS:\s+(\d+)/)[1]); } catch { return 0; }
}

export async function execute({args, env, log, signal, timeout, taskset, cpus = 4, cwd = root, memoryLimit = 4e9}) {
  signal.throwIfAborted();
  const dir = mkdtempSync(join(tmpdir(),'inksky-'));
  const file = openSync(log,'a');
  const posix = process.platform !== 'win32';
  let timer, watch, force, child, problem;
  const stop = reason => {
    if (!child?.pid || problem) return;
    problem = reason;
    const pid = posix ? -child.pid : child.pid;
    send(pid,'SIGTERM');
    force = setTimeout(() => send(pid,'SIGKILL'),2000);
  };
  const cancel = () => stop('已中断');
  try {
    const nodeArgs = ['--import', pathToFileURL(join(root,'tools/lab/parent.mjs')).href, ...args];
    child = spawn(taskset || process.execPath,
      taskset ? ['-c',cpuList(cpus),process.execPath,...nodeArgs] : nodeArgs, {
        cwd, detached:posix, stdio:['ignore',file,file,'ipc'],
        env:{...process.env, ...env, TMPDIR:dir, TMP:dir, TEMP:dir},
      });
    signal.addEventListener('abort',cancel,{once:true});
    timer = setTimeout(() => stop('超过 ' + timeout + ' 秒'),timeout*1000);
    // 断言失败时展开整个世界会在十几秒内吃光内存，拖垮整台机器。只停这一步。
    watch = setInterval(() => { if (memory(child.pid) > memoryLimit) stop('内存超过 ' + memoryLimit/1e9 + ' GB'); },500);
    const [code, sig] = await new Promise((ok,fail) => {
      child.on('error',fail);
      child.on('close',(code,sig) => ok([code,sig]));
    });
    if (problem || code !== 0) throw Error(problem ?? ('退出 ' + (sig ?? code)));
  } finally {
    signal.removeEventListener('abort',cancel);
    clearTimeout(timer);
    clearInterval(watch);
    clearTimeout(force);
    closeSync(file);
    if (problem && posix && child.pid) send(-child.pid,'SIGKILL');
    // 运行器卡死或被终止，来不及执行 browser.close() 时也要收干净。
    if (problem || child?.exitCode !== 0 || readdirSync(dir).some(f=>f.startsWith('puppeteer_'))) {
      const pids = remainingBrowsers(dir);
      for (const pid of pids) send(pid,'SIGTERM');
      if (pids.length) {
        await sleep(400);
        for (const pid of remainingBrowsers(dir)) send(pid,'SIGKILL');
      }
    }
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
}

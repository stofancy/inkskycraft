import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { findChrome } from './environment.mjs';
import { acquire, execute } from './process.mjs';
import { collect, html, save, tail } from './report.mjs';

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(),'inksky lab-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('图形任务跨调用互斥，超时、中断和释放不影响下一次占用', async () => {
  const key = 'inksky-test-' + process.pid;
  const controller = new AbortController();
  const take = ms => acquire(controller.signal,ms,key);
  const release = await take(0);
  try {
    await assert.rejects(take(30),/超时/);
    const waiting = take(4000);
    setImmediate(()=>controller.abort());
    await assert.rejects(waiting,{name:'AbortError'});
  } finally { await release(); }
  const again = await acquire(new AbortController().signal,0,key);
  await again();
});

test('执行失败返回非零，保留独立日志和错误尾部，子脚本工作目录支持空格', async t => {
  const cwd = scratch(t), log = join(cwd,'执行.log');
  const signal = new AbortController().signal;
  const opts = {cwd,log,signal,timeout:8};
  await execute({...opts,args:['-e','console.log(process.cwd()); console.log(process.env.TMPDIR)']});
  const [path,tmp] = tail(log).split('\n');
  assert.equal(path,cwd);
  assert.ok(tmp && !existsSync(tmp));
  await assert.rejects(execute({...opts,args:['-e','console.error("错误");process.exitCode=19']}),/退出 19/);
  assert.match(tail(log),/错误/);
  if (process.platform === 'linux')
    await assert.rejects(execute({...opts,memoryLimit:3e8,args:['-e','const a=[];setInterval(()=>a.push(Buffer.alloc(2e7,1)),40)']}),/内存超过/);
});

test('超时清理分离的测试浏览器，保留不属于本次运行的进程',{skip:process.platform!=='linux'}, async t => {
  const cwd = scratch(t), log = join(cwd,'log');
  const unrelated = spawn(process.execPath,['-e','setInterval(()=>{},1000)','--','--user-data-dir=' + join(cwd,'puppeteer_dev_chrome_profile-a')]);
  t.after(()=>unrelated.kill());
  const source = [
    'const {spawn}=require("node:child_process")',
    'const arg="--user-data-dir="+process.env.TMPDIR+"/puppeteer_dev_chrome_profile-demo"',
    'const child=spawn(process.execPath,["-e","setInterval(()=>{},1000)","--",arg],{stdio:"ignore",detached:true})',
    'console.log(child.pid,process.env.TMPDIR)',
    'setInterval(()=>{},5000)',
  ].join(';\n');
  await assert.rejects(execute({cwd,log,signal:new AbortController().signal,timeout:1,args:['-e',source]}),/超过/);
  const [pid,...path] = tail(log).split(' ');
  assert.ok(Number(pid)>0,'子进程未启动');
  for (let i=0;i<20 && existsSync('/proc/'+pid+'/cmdline');i++) {
    try { if (!readFileSync('/proc/'+pid+'/cmdline').length) break; } catch { break; }
    await sleep(25);
  }
  assert.ok(!existsSync('/proc/'+pid+'/cmdline') || !readFileSync('/proc/'+pid+'/cmdline').length);
  assert.ok(!existsSync(path.join(' ')));
  assert.equal(unrelated.exitCode,null);
  assert.equal(unrelated.signalCode,null);
});

test('明确指定的浏览器不存在时停止，禁止意外换用系统浏览器', () => {
  assert.equal(findChrome({CHROME_PATH:'/不存在/Chromium',PUPPETEER_EXECUTABLE_PATH:process.execPath}),undefined);
  assert.equal(findChrome({CHROME_PATH:process.execPath}),process.execPath);
});

test('报告转义分支、文件名和错误文本，不同时加载视频的上百帧', t => {
  const dir = scratch(t);
  for (const name of ['0001.jpg','图#一.png','<script>.jpg','clip.mp4']) writeFileSync(join(dir,name),'');
  const step = {id:'record-demo',status:'failed',target:'dev',error:'<script>1</script>'};
  collect(dir,step);
  const report = {revision:{branch:'<script>',modified:{}},steps:[step],started:new Date().toISOString(),command:'record'};
  const page = html(report);
  assert.match(page,/&lt;script&gt;/);
  assert.match(page,/clip\.mp4/);
  assert.match(page,/%23/);
  assert.doesNotMatch(page,/<script>|0001\.jpg/);
  save(dir,report);
  assert.equal(readFileSync(join(dir,'index.html'),'utf8'),page);
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'report.json'),'utf8')),report);
});

test('强制结束主控后，IPC 断连会收回同一私有进程组的孙进程',{skip:process.platform!=='linux'},async t=>{
  const cwd = scratch(t), log = join(cwd,'out.log');
  const nested = 'const {spawn}=require("node:child_process");' +
    'const p=spawn(process.execPath,["-e","setInterval(()=>{},30000)"],{stdio:"ignore"});' +
    'console.log(JSON.stringify([process.pid,p.pid,process.env.TMPDIR]));setInterval(()=>{},30000)';
  const fixture = 'import {execute} from ' + JSON.stringify(new URL('./process.mjs',import.meta.url).href) + ';' +
    'await execute({args:["-e",' + JSON.stringify(nested) + '],log:' + JSON.stringify(log) + ',signal:new AbortController().signal,timeout:20})';
  const main = spawn(process.execPath,['--input-type=module','-e',fixture],{stdio:'ignore'});
  t.after(()=>main.kill());
  for (let i=0;i<120;i++) {
    if (existsSync(log) && tail(log)) break;
    await sleep(25);
  }
  const [child,pid,dir] = JSON.parse(tail(log));
  const alive = p => {
    try { return readFileSync('/proc/'+p+'/cmdline').length > 0; } catch { return false; }
  };
  t.after(()=>{
    if (alive(child) || alive(pid)) { try {process.kill(-child,'SIGKILL');} catch {} }
    rmSync(dir,{recursive:true,force:true});
  });
  assert.ok(alive(pid));
  main.kill('SIGKILL');
  for(let i=0;i<80 && (alive(child) || alive(pid));i++) await sleep(25);
  assert.ok(!alive(child) && !alive(pid));
});

import { mkdirSync, mkdtempSync } from 'node:fs';
import { getPriority, setPriority } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, diagnose, drift, environment, revision, root, runs } from './lab/environment.mjs';
import { list, parse, usage } from './lab/options.mjs';
import { acquire, execute } from './lab/process.mjs';
import { collect, save, tail } from './lab/report.mjs';
import { runStep, targets } from './lab/tasks.mjs';

async function main(args) {
  const selected = revision();
  const {command,steps,options,out,dryPlan,reasons,keepGoing,inputs} = parse(args);
  if (command === 'help') return console.log(usage);
  if (command === 'list') return list();
  if (command === 'compare') return (await import('./lab/compare.mjs')).compare(inputs,out);
  if (command === 'coverage') {
    const result = (await import('./lab/coverage.mjs')).coverage(inputs,out);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (command === 'scenes') return (await import('./lab/scene.mjs')).listScenes();
  const env = environment();
  console.log(describe(selected));
  if (command === 'doctor') {
    if (!diagnose(env)) process.exitCode = 1;
    return;
  }
  if (reasons) for (const [file,ids] of Object.entries(reasons)) console.log(' ',file,'→',ids.join(', '));
  if (options.part) console.log('第 ' + options.part + ' 批，原计划 ' + options.scope.length + ' 项，当前批次包含所需依赖');
  if (!steps.length) return console.log('没有匹配的变更，未运行任何测试。比较已提交内容可加 --base <分支名>');
  console.log(steps.length + ' 项',steps.map(s=>s.id).join(' → '));
  if (dryPlan) return;
  const graphics = steps.some(step=>step.target !== 'node');
  if (graphics && !env.chrome) throw Error('未找到 Chromium。运行 npm run doctor，或设置 CHROME_PATH');
  if (['record','remix'].includes(command) && options.mode !== 'dry' && !env.ffmpeg) throw Error('拼图和视频需要 FFmpeg，请指定 FFMPEG_PATH');
  const parent = out ? resolve(out) : runs;
  process.chdir(root);
  try { setPriority(0,Math.max(12,getPriority())); } catch { /* 部分系统不允许调整优先级。 */ }
  const abort = new AbortController();
  for (const sig of ['SIGINT','SIGTERM']) process.once(sig,() => {
    process.exitCode = sig === 'SIGINT' ? 130 : 143;
    abort.abort(new Error('已取消'));
  });
  const {signal} = abort;
  const release = graphics || steps.some(s=>s.id==='fonts') ? await acquire(signal) : null;
  let server;
  try {
    const changed = drift(selected,revision());
    if (changed.length) throw Error('排队期间版本或文件已变动，需重新选测。请重跑原命令。变动 ' + changed.slice(0,8).join(', '));
    const start = Date.now();
    const started = new Date(start).toISOString();
    mkdirSync(parent,{recursive:true});
    const dir = mkdtempSync(join(parent, started.slice(0,19).replaceAll(':','-') + '-' + command + '-'));
    console.log('本次输出',dir);
    const report = {command,options,started,revision:selected,env,reasons,steps};
    server = targets(dir);
    for (const step of steps) step.status = 'pending';
    save(dir,report);
    for (const [i,step] of steps.entries()) {
      if (signal.aborted) break;
      const block = step.needs.find(id=>steps.find(s=>s.id === id).status !== 'passed');
      if (block) {
        console.log('跳过',step.id,'依赖未通过',block);
        step.status='blocked'; step.error='依赖未通过 ' + block;
        continue;
      }
      const folder = join(dir,step.id), log = join(folder,'run.log');
      mkdirSync(folder);
      const begun = Date.now();
      step.status='running';
      save(dir,report);
      console.log('[' + (i+1) + '/' + steps.length + ']',step.id);
      try {
        await runStep(step,folder,options,server,args=>execute({
          args,log,signal,timeout:options.timeout,taskset:env.taskset,
          env:{CHROME_PATH:env.chrome,PUPPETEER_EXECUTABLE_PATH:env.chrome,FFMPEG_PATH:env.ffmpeg,
            SHOT_NOVK:'1',VFX_SKIP_BENCH:options.bench ? '' : '1',QUICK_SHOTS:options.shots ? '0':'1'},
        }));
        step.status = 'passed';
        collect(folder,step);
      } catch (error) {
        step.status = signal.aborted ? 'cancelled':'failed';
        step.error = error.message;
        console.error(step.id,step.error,'\n' + tail(log));
        collect(folder,step);
      }
      step.ms = Date.now()-begun;
      console.log(step.status==='passed' ? '  ✓' : '  ×',(step.ms/1000).toFixed(1) + 's');
      if (step.summary) console.log(' ',step.summary);
      save(dir,report);
      if (step.status!=='passed' && !keepGoing) break;
    }
    report.ms = Date.now()-start;
    report.finished = new Date().toISOString();
    report.endRevision = revision();
    report.changes = drift(selected,report.endRevision,dir,steps.some(s=>s.id==='fonts' && s.status==='passed'));
    report.sourceChanged = report.changes.length > 0;
    if (report.sourceChanged) console.warn('运行中版本发生变化，本批结论失效。变动 ' + report.changes.slice(0,8).join(', '));
    const passed = steps.filter(s=>s.status==='passed').length;
    const failed = steps.filter(s=>s.status==='failed').map(s=>s.id);
    report.ok = passed === steps.length && !signal.aborted && !report.sourceChanged;
    save(dir,report);
    console.log('通过 ' + passed + '/' + steps.length + '，耗时 ' + (report.ms/1000).toFixed(1) + 's',join(dir,'index.html'));
    if (!report.ok) {
      if (failed.length) console.error('失败',failed.join(', '));
      console.error((report.sourceChanged ? '重新核验本批次' : '复跑未通过项') + '  npm run lab -- retry ' + JSON.stringify(dir));
      process.exitCode ||= 1;
    }
  } finally {
    try { await server?.close(); } finally { await release?.(); }
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode ||= 1;
});

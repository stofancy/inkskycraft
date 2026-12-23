import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { groups, planTests, recordings, selectTests, tests } from './catalog.mjs';
import { changes, root } from './environment.mjs';
import { planSlices, sliceArgs } from './slice.mjs';

const flags = ['plan','keep-going','shots','bench','offline','dry','keyframes','compact','video','help'];
const params = ['base','timeout','out','frames','cast','part',...sliceArgs];
const keys = {
  test:['shots','bench','part'], changed:['base','shots','bench'], record:['offline','dry','keyframes','compact','video'],
  scenes:[], scene:['frames','size','cast'], slice:sliceArgs, remix:[], retry:[], compare:[], coverage:[], doctor:[], list:[], help:[],
};
export const usage = [
  'npm test                                      日常检查，含真实输入和普通难度通关',
  'npm run lab -- list | doctor | scenes                  检查清单或诊断环境',
  'npm run lab -- test [组名或检查名 ...] [--shots] [--bench] [--part 1/4]',
  'npm run lab -- changed [--base REF]           暂存、未暂存、未跟踪和可选的分支差异',
  'npm run lab -- scene 1:RAID 1:SERPENT:3 [--frames 1,60] [--size 1440x900,390x844] [--cast red]',
  'npm run lab -- record <片名 ...|all> [--dry|--keyframes|--compact|--video] [--offline]',
  'npm run lab -- remix <含 events.json 和视频帧的目录 ...>  复用旧画面重新混音',
  'npm run lab -- slice <透明 PNG 或目录 ...> --grid 4x4 [--size 256 --fps 12 --anchor bottom]',
  'npm run lab -- retry <上次报告目录或 report.json>   仅重跑失败和未完成的任务及其依赖',
  'npm run lab -- compare <前一轮目录> <后一轮目录>   对比实拍画面、通关结果和耗时',
  'npm run lab -- coverage <首批目录> <复跑目录 ...>   核对同一版本的分批结果与遗漏',
  '通用参数  --plan 查看计划，--keep-going 继续独立项，--timeout 每步秒数，--out 输出父目录',
].join('\n');

export function list() {
  for (const [name,ids] of Object.entries(groups)) console.log(name.padEnd(11),name === 'all' ? '全部检查，含离线与构建版' : ids.join(' '));
  console.log('单项检查   ',tests.join(' '));
  console.log('录制脚本   ',recordings.join(' '));
}

function scenePlan(names,opts) {
  if (!names.length) throw Error('指定场景，如 1:RAID 或 1:SERPENT:3');
  const sizes = opts.size.split(',');
  const frames = opts.frames.split(',');
  if (sizes.length > 6 || sizes.some(s => {
    const [w,h] = s.split('x').map(Number);
    return !/^\d{3,4}x\d{3,4}$/.test(s) || w<240 || h<240 || w>4096 || h>4096;
  })) throw Error('每个尺寸须为 240 至 4096 像素，最多六种，例如 1440x900,1024x768');
  if (frames.length > 60 || frames.some(f => !/^\d+$/.test(f) || Number(f)>3600)) throw Error('帧号范围 0 至 3600，最多 60 个');
  if (!['none','red','blue','purple'].includes(opts.cast)) throw Error('招式颜色可选 red、blue、purple');
  return names.map(scene => {
    if (!/^[1-4]:[A-Za-z0-9_-]+(?::[1-9]\d?)?$/.test(scene)) throw Error('无效场景 ' + scene);
    return {id:'scene-' + scene.replaceAll(':','-'),target:'dev',scene,needs:[]};
  });
}

function recordPlan(names,opts) {
  if (!names.length) throw Error('指定录制脚本或 all，可选 ' + recordings.join(' '));
  const plan = opts.offline ? planTests(['pack']) : [];
  for (const name of new Set(names.flatMap(id => id === 'all' ? recordings : id))) {
    if (!recordings.includes(name)) throw Error('未知录制脚本 ' + name);
    plan.push({id:'record-' + name, target:opts.offline ? 'file':'dev', needs:opts.offline ? ['pack']:[]});
  }
  return plan;
}

function retry(name) {
  if (!name) throw Error('请传入之前的报告目录或 report.json');
  const {command,options,steps,sourceChanged} = JSON.parse(readFileSync(statSync(name).isDirectory() ? join(name,'report.json') : name,'utf8'));
  if (!['test','changed','record','scene','slice','remix'].includes(command)) throw Error('无法识别此报告');
  if (sourceChanged && command === 'changed') return ['changed',...(options.base ? ['--base='+options.base]:[]),
    ...(options.shots ? ['--shots']:[]),...(options.bench ? ['--bench']:[])];
  const next = steps.filter(s => sourceChanged || s.status !== 'passed');
  if (!next.length) throw Error('上次已全部通过，无需重跑');
  if (command === 'remix') return ['remix',...next.map(s=>s.source)];
  if (command === 'slice') return ['slice',...next.map(s=>s.source),
    ...sliceArgs.filter(k=>options.sheet[k]).map(k=>'--'+k+'='+options.sheet[k])];
  if (command === 'scene') return ['scene',...next.map(s=>s.scene),'--size',options.size,'--frames',options.frames,'--cast',options.cast];
  if (command === 'record') {
    const ids = next.filter(s=>s.id.startsWith('record-')).map(s=>s.id.slice(7));
    if (ids.length) return ['record',...ids,'--'+options.mode,...(options.offline ? ['--offline']:[])];
  }
  return ['test',...next.map(s=>s.id),...(options.shots ? ['--shots']:[]),...(options.bench ? ['--bench']:[])];
}

export function parse(args, cwd = root, replay = false) {
  const {positionals, values:v} = parseArgs({args, allowPositionals:true, options:Object.fromEntries([
    ...flags.map(f => [f,{type:'boolean'}]), ...params.map(f => [f,{type:'string'}]),
  ])});
  const command = v.help ? 'help' : positionals.shift() ?? 'help';
  if (!Object.hasOwn(keys,command)) throw Error('未知操作 ' + command + '\n' + usage);
  if (command === 'help') return {command};
  if (command === 'compare') {
    if (positionals.length !== 2 || Object.keys(v).some(k=>k!=='out')) throw Error('compare 需要两份报告路径，可指定 --out 输出父目录');
    return {command,inputs:positionals,out:v.out};
  }
  if (command === 'coverage') {
    if (positionals.length < 2 || Object.keys(v).some(k=>k!=='out')) throw Error('coverage 需要首批报告与至少一份后续报告，可指定 --out 输出父目录');
    return {command,inputs:positionals,out:v.out};
  }
  const allowed = new Set([...keys[command],'plan','keep-going','timeout','out']);
  for (const f of Object.keys(v)) if (!allowed.has(f)) throw Error(command + ' 不支持 --' + f);
  if (['doctor','list','changed','scenes'].includes(command) && positionals.length) throw Error('多余的参数 ' + positionals.join(', '));
  if (command === 'doctor' || command === 'list' || command === 'scenes') return {command};
  if (command === 'retry') {
    if (positionals.length !== 1 || replay) throw Error('retry 后接一个报告目录');
    const request = parse(retry(positionals[0]),cwd,true);
    if (v.timeout) request.options.timeout = seconds(v.timeout);
    return {...request,keepGoing:!!v['keep-going'],dryPlan:!!v.plan,out:v.out};
  }
  const modes = ['dry','keyframes','compact','video'].filter(k=>v[k]);
  if (modes.length > 1) throw Error('一次仅能选择一种录制模式');
  const options = {timeout:seconds(v.timeout ?? (v.bench || v.video || v.compact ? 1200 : 240)),shots:!!v.shots,bench:!!v.bench,offline:!!v.offline,
    mode:modes[0] ?? 'keyframes',frames:v.frames ?? '0,60',size:v.size ?? '1440x900',cast:v.cast ?? 'none'};
  const names = [...new Set(positionals)];
  let steps, reasons;
  if (command === 'changed') {
    options.base = v.base;
    reasons = selectTests(changes(cwd,v.base));
    steps = planTests(Object.values(reasons).flat());
  } else if (command === 'remix') {
    if (!names.length) throw Error('请指定含 events.json 和视频帧的录制目录');
    steps = names.map((name,i) => {
      const source = resolve(name);
      const {capture} = JSON.parse(readFileSync(join(source,'events.json'),'utf8'));
      if (!['compact','standard'].includes(capture?.mode)) throw Error('需要 --compact 或 --video 的录制目录');
      return {id:'remix-' + (i+1),source,needs:[],target:'dev'};
    });
  } else if (command === 'slice') {
    options.sheet = Object.fromEntries(sliceArgs.filter(k=>v[k]).map(k=>[k,v[k]]));
    steps = planSlices(names,options.sheet);
  } else if (command === 'scene') steps = scenePlan(names,options);
  else if (command === 'record') steps = recordPlan(names,options);
  else steps = planTests(names.length ? names : ['daily']);
  if (v.part !== undefined) {
    const [index,count]=v.part.split('/').map(Number);
    if (!/^[1-9]\d*\/[1-9]\d*$/.test(v.part) || index>count || count>steps.length)
      throw Error('分批格式为 1/4，批次数不能超过计划总项数 ' + steps.length);
    options.part=v.part;
    options.scope=steps.map(({id,target})=>({id,target}));
    // 交错分配耗时用例。每批都独立完成必要的准备，绝不引用另一批的构建产物。
    steps=planTests(steps.filter((_,i)=>i%count===index-1).map(s=>s.id));
  }
  return {command,steps,reasons,options,keepGoing:!!v['keep-going'],dryPlan:!!v.plan,out:v.out};
}

function seconds(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n<1 || n>86400) throw Error('每步时限须为 1 至 86400 秒的整数');
  return n;
}

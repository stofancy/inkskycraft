// 将本次检查与同版本的重跑放在一起查看。原始报告、截图和日志只引用，不复制也不改写。
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { runs } from './environment.mjs';
import { escapeHTML as esc } from './report.mjs';

export function summarize(reports) {
  const first = reports[0];
  if (!first?.steps?.length) throw Error('第一份报告没有检查项');
  const scope = first.options.scope ?? first.steps.map(({id,target})=>({id,target}));
  const expected = new Map(scope.map(s=>[s.id,s.target]));
  const results = new Map(scope.map(({id})=>[id,{id,status:'pending',source:null}]));
  let time = 0;
  for (const [i,r] of reports.entries()) {
    if (!['test','changed'].includes(r.command)) throw Error('只能汇总 test 或 changed 的检查结果');
    if (!r.revision?.head || Object.keys(r.revision.modified).length || r.sourceChanged ||
        !isDeepStrictEqual(first.revision,r.revision) || (r.finished && !isDeepStrictEqual(r.revision,r.endRevision)))
      throw Error('仅能汇总同一目录、同一分支、同一提交且无本地改动的结果。查看不同版本请用 compare');
    if (!isDeepStrictEqual(first.env,r.env) || first.options.shots!==r.options.shots || first.options.bench!==r.options.bench)
      throw Error('运行环境或截图、性能选项不一致');
    if (r.options.scope && !isDeepStrictEqual(scope,r.options.scope)) throw Error('分批的原始计划不一致');
    if (!(Date.parse(r.started)>time)) throw Error('报告时间无效、重复或顺序异常');
    time = Date.parse(r.started);
    for (const {id,target,status,ms} of r.steps) {
      if (!expected.has(id) || expected.get(id)!==target) throw Error('与首批计划不符 ' + id);
      if (i && status==='pending') continue;
      results.set(id,{id,status,ms,source:i});
    }
  }
  const steps = [...results.values()];
  const passed = steps.filter(s=>s.status==='passed').length;
  const unconfirmed = steps.filter(s=>s.status==='passed' && !reports[s.source].finished).map(s=>s.id);
  return {revision:first.revision,steps,passed,unconfirmed,
    ok:passed===steps.length && !unconfirmed.length};
}

export function coverage(paths,out=runs) {
  // 目录名精确到秒，同一秒内的短测试不能按随机后缀决定复跑顺序。
  const entries = paths.map(p=>{
    const dir=resolve(statSync(p).isDirectory()?p:dirname(p));
    return {dir,report:JSON.parse(readFileSync(join(dir,'report.json'),'utf8'))};
  }).sort((a,b)=>Date.parse(a.report.started)-Date.parse(b.report.started));
  const dirs = entries.map(e=>e.dir), reports=entries.map(e=>e.report);
  const result = summarize(reports);
  const {revision,steps,passed,unconfirmed,ok} = result;
  mkdirSync(out,{recursive:true});
  const dir = mkdtempSync(join(out,new Date().toISOString().slice(0,19).replaceAll(':','-')+'-coverage-'));
  const href = i=>relative(dir,join(dirs[i],'index.html')).split(sep).map(encodeURIComponent).join('/');
  const summary = '墨空 · ' + passed + ' / ' + steps.length + ' 项有通过记录';
  const page = '<!doctype html><html lang="zh-CN"><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + summary + '</title><style>body{margin:26px auto;width:92%;max-width:920px;font:15px/1.6 system-ui;background:#f6f3eb;color:#183638;overflow-wrap:anywhere}' +
    'a{color:#135451}h1{font-size:24px}strong{color:#993821}ol{padding-left:20px}ul{padding:0;list-style:none}li{padding:.35em 0;border-bottom:1px solid #d5cbb5}small{color:#536362}</style>' +
    '<h1>'+summary+'</h1><p>'+esc(revision.branch)+' · '+esc(revision.head.slice(0,10))+' · <a href="coverage.json">汇总数据</a></p>' +
    (ok ? '<p>全部检查通过，各项所在批次均有结束版本记录。</p>' : '<strong>未能完整验收。' +
      (unconfirmed.length ? unconfirmed.length+' 项来自未正常结束的批次，缺少结束时版本核对。' : '')+'</strong>') +
    '<ol>'+dirs.map((d,i)=>'<li><a href="'+href(i)+'">'+esc(basename(d))+'</a> · '+
      (reports[i].options.part?'分批 '+esc(reports[i].options.part)+' · ':'')+(reports[i].finished?'已结束':'未正常结束')+'</li>').join('')+'</ol>' +
    '<p>第一批决定检查范围。同名检查取最后一次执行结果，点名称查看原图和日志。</p><ul>' +
    [...steps].sort((a,b)=>Number(a.status==='passed')-Number(b.status==='passed')).map(({id,status,ms,source})=>
      source==null ? '<li><strong>未执行</strong>　'+esc(id)+'</li>' :
      '<li>'+(status==='passed'?'通过':'<strong>'+esc(status)+'</strong>')+'　<a href="'+href(source)+'#'+encodeURIComponent(id)+'">'+esc(id)+'</a>' +
      '　<small>第 '+(source+1)+' 批'+(ms!=null?' · '+(ms/1000).toFixed(1)+'s':'')+'</small></li>').join('')+'</ul></html>';
  writeFileSync(join(dir,'coverage.json'),JSON.stringify({...result,dirs},null,2)+'\n');
  writeFileSync(join(dir,'index.html'),page);
  console.log(summary,join(dir,'index.html'));
  if (unconfirmed.length) console.warn(unconfirmed.length+' 项缺结束版本核对');
  return {...result,path:join(dir,'index.html')};
}

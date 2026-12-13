// 两轮实拍离线对照。统计明显变化的像素占比，用于排序审图，不据此裁决美术质量。
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { runs } from './environment.mjs';
import { escapeHTML as escape } from './report.mjs';

function read(path) {
  const dir = resolve(statSync(path).isDirectory() ? path : dirname(path));
  const report = JSON.parse(readFileSync(join(dir,'report.json'),'utf8'));
  if (!Array.isArray(report.steps) || !report.finished) throw Error('需要已结束的测试或实拍报告 ' + dir);
  const images = new Map(), stages = {}, assets = new Map();
  const folders = new Set(readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name));
  for (const {id} of report.steps) {
    if (!folders.has(id)) continue;
    for (const entry of readdirSync(join(dir,id),{withFileTypes:true})) {
      if (id.startsWith('slice-') && entry.isDirectory() && entry.name === 'aligned') {
        const key = id + '/aligned/sheet.png';
        const file = join(dir,key);
        if (statSync(file,{throwIfNoEntry:false})?.isFile()) images.set(key,file);
      }
      if (!entry.isFile()) continue;
      const key = id + '/' + entry.name, file = join(dir,key);
      if (/\.(png|webp|jpg|jpeg)$/i.test(entry.name) && !/^\d+\.jpg$/.test(entry.name)) images.set(key,file);
      if (entry.name === 'journey.json') {
        const {stages:route=[],seed,difficulty} = JSON.parse(readFileSync(file,'utf8'));
        stages[id] = {seed,difficulty,route:route.map(s=>[s.stageName,s.rescued,s.deaths.length,s.total])};
      }
      if (entry.name === 'assets.json') {
        const {files} = JSON.parse(readFileSync(file,'utf8'));
        for (const [name,info] of Object.entries(files)) assets.set(name,info.sha256);
      }
    }
  }
  return {dir,report,images,stages,assets};
}

export function measure(pairs) {
  if (!pairs.length) return [];
  const result = spawnSync('python3',['-c',String.raw`
import json,sys
from PIL import Image,ImageChops
out=[]
for pair in json.load(sys.stdin):
 with Image.open(pair[0]) as a, Image.open(pair[1]) as b:
  row={'before':a.size,'after':b.size}
  if a.size==b.size:
   delta=ImageChops.difference(a.convert('RGBA'),b.convert('RGBA'))
   r,g,b,alpha=delta.split()
   hist=ImageChops.lighter(ImageChops.lighter(r,g),ImageChops.lighter(b,alpha)).histogram()
   row['changed']=sum(hist[16:])
   row['ratio']=row['changed']/sum(hist)
  out.append(row)
print(json.dumps(out))
`], {encoding:'utf8',input:JSON.stringify(pairs),timeout:180000,maxBuffer:16*1024*1024});
  if (result.status!==0) throw Error('比图需要 python3 和 Pillow。' + (result.error ?? result.stderr));
  return JSON.parse(result.stdout);
}

function version(run) {
  const {revision:r,sourceChanged,ok} = run.report;
  return [basename(run.dir), r.branch, r.head?.slice(0,9), Object.keys(r.modified).length+' 处本地改动',
    sourceChanged ? '运行中源码有变化' : '', ok ? '通过' : '未通过'].filter(Boolean).join(' · ');
}

export function compare([before,after],out=runs) {
  const a = read(before), b = read(after);
  const keys = new Set([...a.images.keys(),...b.images.keys()]);
  const pairs = [...keys].filter(k=>a.images.has(k) && b.images.has(k));
  const values = measure(pairs.map(k=>[a.images.get(k),b.images.get(k)]));
  const byImage = new Map(pairs.map((name,i)=>[name,values[i]]));
  const images = [...keys].map(key=>({key,
    ...(byImage.get(key) ?? {only:a.images.has(key)?'before':'after'})}));
  images.sort((a,b)=>(b.ratio ?? 2)-(a.ratio ?? 2));
  const steps = Object.create(null);
  for (const [name,run] of [['before',a],['after',b]]) {
    for (const {id,status,ms,summary} of run.report.steps) {
      steps[id] ??= {};
      steps[id][name] = {status,ms,summary,journey:run.stages[id]};
    }
  }
  const changed = images.filter(p=>p.ratio!==0).length;
  const assets = a.assets.size && b.assets.size ? [...new Set([...a.assets.keys(),...b.assets.keys()])]
    .filter(name=>a.assets.get(name)!==b.assets.get(name))
    .map(name=>({name,before:a.assets.get(name),after:b.assets.get(name)})) : null;
  const summary = '共有 ' + pairs.length + ' 组同名图，' + changed + ' 项画面变化或增删' +
    (assets ? '，' + assets.length + ' 个资源改动' : '');
  const report = {before:a.dir,after:b.dir,summary,steps,images,assets};
  mkdirSync(out,{recursive:true});
  const dir = mkdtempSync(join(out,new Date().toISOString().slice(0,19).replaceAll(':','-') + '-compare-'));
  const url = path=>relative(dir,path).split(sep).map(encodeURIComponent).join('/');
  const picture = path => path ? '<a href="'+url(path)+'"><img loading="lazy" src="'+url(path)+'"></a>' : '<span>无此画面</span>';
  const describe = step => step ? [step.status,step.ms!=null ? (step.ms/1000).toFixed(1)+'s' : '',
    step.journey ? JSON.stringify(step.journey.route) : step.summary].filter(Boolean).join(' · ') : '未执行';
  function gallery(title,items,open) {
    if (!items.length) return '';
    return '<details' + (open?' open':'') + '><summary>' + title + ' · ' + items.length + '</summary>' +
      items.map(item=>'<b>' + escape(item.key) + '　' + (item.only ? (item.only==='before'?'仅前一轮':'仅后一轮') :
        item.ratio==null ? item.before.join('×')+' → '+item.after.join('×') : (100*item.ratio).toFixed(3)+'%') + '</b><article>' +
        picture(a.images.get(item.key)) + picture(b.images.get(item.key)) + '</article>').join('') + '</details>';
  }
  const page = '<!doctype html><html lang="zh-CN"><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>墨空 · 两轮对比</title><style>body{margin:2% auto;width:94%;max-width:1600px;font:15px/1.6 system-ui;color:#193438;background:#f6f3eb}' +
    'article,header{display:grid;grid-template-columns:1fr 1fr;gap:10px;overflow-wrap:anywhere}img{width:100%;max-height:72vh;object-fit:contain;background:#11252b}a{color:#135451}b{display:block;margin:18px 0 5px}header{position:sticky;top:0;background:#f6f3eb;padding:10px 0;border-bottom:1px solid}</style>' +
    '<h2>' + summary + '</h2><p>左右两轮对照。任一通道相差至少 16 / 255 计为变化，分辨率不同时只标记尺寸。动态画面请结合帧号判断。</p>' +
    '<header><span>前　' + escape(version(a)) + '</span><span>后　' + escape(version(b)) + '</span></header>' +
    (assets?.length ? '<details open><summary>素材和许可变化</summary>' + assets.map(s=>
      '<p>' + (!s.before ? '新增' : !s.after ? '移除' : '更新') + '　' + escape(s.name) + '</p>').join('') + '</details>' : '') +
    '<details ' + (keys.size ? '' : 'open') + '><summary>结果与耗时 · 各幕依次列出名称、救援数、损失数、总分</summary>' +
    Object.entries(steps).map(([id,s])=>'<b>'+escape(id)+'</b><article><span>'+escape(describe(s.before))+'</span><span>'+escape(describe(s.after))+'</span></article>').join('') + '</details>' +
    gallery('同名画面有变化',images.filter(i=>!i.only && i.ratio!==0),true) +
    gallery('只在一轮出现',images.filter(i=>i.only),!pairs.length) +
    gallery('未发现明显变化',images.filter(i=>i.ratio===0),!changed) + '</html>';
  writeFileSync(join(dir,'index.html'),page);
  writeFileSync(join(dir,'compare.json'),JSON.stringify(report,null,2)+'\n');
  console.log(summary,join(dir,'index.html'));
  return report;
}

import { closeSync, fstatSync, openSync, readdirSync, readFileSync, readSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function tail(file) {
  let fd;
  try {
    fd = openSync(file,'r');
    const data = Buffer.alloc(Math.min(fstatSync(fd).size,8192));
    readSync(fd,data,0,data.length,fstatSync(fd).size-data.length);
    return data.toString().trimEnd().split('\n').slice(-17).map(line => line.slice(0,200)).join('\n');
  } catch { return ''; }
  finally { if (fd !== undefined) closeSync(fd); }
}
export function save(dir,report) {
  const temp = join(dir,'report.tmp');
  writeFileSync(temp, JSON.stringify(report,null,2) + '\n');
  renameSync(temp, join(dir,'report.json'));
  writeFileSync(temp,html(report));
  renameSync(temp,join(dir,'index.html'));
}

const labels = {passed:'通过',failed:'失败',cancelled:'已取消',blocked:'依赖失败',pending:'待运行',running:'运行中'};
const targets = {dev:'源码',node:'本机',file:'单文件',preview:'构建版'};
const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export { esc as escapeHTML };
const secs = ms => (ms/1000).toFixed(1) + 's';

// 只索引该步骤自己产生的文件。视频只展示成片，数百张连续帧不会在页面同时解码。
export function collect(folder,step) {
  step.files = readdirSync(folder,{withFileTypes:true}).filter(entry=>entry.isFile())
    .map(entry=>entry.name).filter(f=>!(/^\d+\.jpg$/.test(f) && step.id.startsWith('record-'))).sort();
  const read = name => JSON.parse(readFileSync(join(folder,name),'utf8'));
  if (step.status !== 'passed') return;
  if (step.id.startsWith('slice-')) {
    const j = read('aligned/sheet.json');
    step.files.push('aligned/sheet.png','aligned/sheet.json');
    step.summary = j.source + ' · ' + j.count + ' 帧 · ' + j.fps + ' fps · 锚点抖动 ' + j.jitterPx.toFixed(2) +
      ' px · 首尾差异 ' + (j.seam.firstLastPremultipliedMAE*100).toFixed(2) + '%' +
      (j.warnings.length ? ' · ' + j.warnings.join('，') : '');
  } else if (step.files.includes('assets.json')) {
    const j = read('assets.json');
    step.summary = Object.keys(j.files).length + ' 项运行资源和许可 · ' + (j.bytes/1048576).toFixed(1) + ' MiB' +
      (j.decodedImages == null ? ' · 未解码图片，需 Pillow 和 WebP 支持' : ' · 已解码 ' + j.decodedImages + ' 张图') +
      (j.verifiedBuild ? ' · 与构建版逐字节一致' : '');
  } else if (step.files.includes('journey.json')) {
    const j = read('journey.json');
    const dragon = step.files.includes('combat.json') ?
      read('combat.json').bars.filter(b=>b.boss==='纸龙').map(b=>b.inputSeconds) : [];
    step.summary = '普通难度 · 种子 ' + j.seed + ' · 获救 ' + j.ending.savedByStage.join(' / ') +
      ' · 得分 ' + j.ending.finalScore + (dragon.length ? ' · 纸龙实操秒 ' + dragon.join(' / ') : '') +
      ' · 脚本操作，跳过逐帧渲染和声音';
  } else if (step.files.includes('墨空.html.json')) {
    const j = read('墨空.html.json');
    step.summary = j.matchedAssets + '/' + j.expectedAssets + ' 项资源 · ' + (j.bytes/1048576).toFixed(1) + ' MiB · SHA-256 ' + j.sha256;
  } else if (step.files.includes('mix.json')) {
    const {clip} = read('mix.json');
    step.summary = clip.width + '×' + clip.height + ' · ' + clip.fps + ' fps · ' + clip.duration.toFixed(2) + 's · 峰值 ' + clip.peakDBFS + ' dBFS';
  } else if (step.id.startsWith('expansion-')) step.summary = '辅助通跑 · 无敌、自动射击、脚本移动';
  else if (step.id.endsWith('smoke')) step.summary = '真实浏览器输入 · 标题、移动、光束、画墙、配乐、暂停、继续、返回';
}

function row(step) {
  const {id,files=[],status,ms,target} = step;
  const link = file => encodeURIComponent(id) + '/' + file.split('/').map(encodeURIComponent).join('/');
  const assets = [], details = [];
  for (const f of files) {
    const name = esc(f), url = link(f);
    if (/\.(?:jpe?g|webp|png)$/i.test(f)) assets.push('<a href="' + url + '"><img alt="' + name + '" loading="lazy" src="' + url + '"><br>' + name + '</a>');
    else if (f.endsWith('.mp4')) assets.push('<video controls preload="none" src="' + url + '"></video>');
    else details.push('<a href="' + url + '">' + name + '</a>');
  }
  const open = status === 'failed' || id.startsWith('record-') || id.startsWith('scene-');
  return '<section class="' + esc(status) + '" id="' + esc(id) + '"><header><strong>' + esc(labels[status]) +
    '</strong><b>' + esc(id) + '</b><small>' + esc(targets[target]) + '　' + (ms != null ? secs(ms) : '') +
    '</small></header>' + (step.summary ? '<p>' + esc(step.summary) + '</p>' : '') +
    (step.error ? '<pre>' + esc(step.error) + '</pre>' : '') + details.join('　') +
    (assets.length ? '<details' + (open?' open':'') + '><summary>实拍画面 · ' + assets.length + '</summary><div class="gallery">' +
      assets.join('') + '</div></details>':'') + '</section>';
}

export function html({revision:r,command,options,started,steps,ms,sourceChanged,ok}) {
  const count = steps.filter(s=>s.status==='passed').length;
  const part = options?.part ? ' · 第 ' + options.part + ' 批（原计划 ' + options.scope.length + ' 项）' : '';
  const title = '墨空 · ' + command + part + '　' + count + ' / ' + steps.length;
  const failures = steps.filter(s=>['failed','blocked','cancelled'].includes(s.status)).map(s=>'<a href="#'+esc(s.id)+'">'+esc(s.id)+'</a>');
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    esc(title) + '</title><style>' +
    '*{box-sizing:border-box}body{max-width:1120px;margin:0 auto;padding:28px 4%;background:#f6f3eb;color:#182c30;font:15px/1.65 system-ui;overflow-wrap:anywhere}' +
    'h1{margin:0;color:#1c4646;font-size:1.65rem}p{margin:3px 0 8px}section{border-top:1px solid #cdcabe;padding:12px 0}' +
    'header{display:flex;gap:16px;align-items:baseline;flex-wrap:wrap}small{margin-left:auto;color:#536165}strong{color:#5b6562;min-width:4em}' +
    '.passed strong{color:#146350}.running strong{color:#815519}.failed strong,.blocked strong,pre,aside{color:#a52b20}' +
    'pre{white-space:pre-wrap}a{color:#03616b;text-underline-offset:3px}summary{cursor:pointer}details{margin-top:6px}' +
    '.gallery{margin-top:6px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(310px,100%),1fr));gap:15px}' +
    'img,video{width:100%;max-height:70vh;object-fit:contain;background:#102327}nav{margin:14px 0}</style>' +
    '<h1>' + esc(title) + '</h1><p>' + esc(r.branch ?? '无 Git 版本') + ' · ' + esc(r.head?.slice(0,10) ?? '') +
    ' · ' + Object.keys(r.modified).length + ' 项本地改动 · ' + esc(started) +
    ' · ' + (ms == null ? '运行中，刷新查看' : (ok?'已通过':'未通过') + ' ' + secs(ms)) + '</p>' +
    (sourceChanged ? '<aside>执行期间工作区有变动，详见报告中的版本对比。</aside>' : '') +
    '<nav><a href="report.json">完整报告</a>　' + failures.join('　') + '</nav>' +
    steps.map(row).join('') + '</html>\n';
}

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { audit } from './assets.mjs';
import { compare, measure } from './compare.mjs';
import { drift, root } from './environment.mjs';
import { offlineFiles } from './offline.mjs';
import { parse } from './options.mjs';

function tmp(t) {
  const dir = mkdtempSync(join(tmpdir(),'墨空 资源-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('固定结局与表情根据源码要求，删除构建副本、缺文件和错误类型均会定位到资源', async t => {
  const dir = tmp(t), target = 'art/results/city.webp';
  const files = await offlineFiles();
  for (const key of [target,'art/results/bridge-waiting.webp','art/portraits/zhilong/alarmed.png','art/epilogue/homecoming.webp',
    'art/icons/passives/Q1.png','art/panoramas/inheritance.webp','fonts/ui-text.woff2']) assert.ok(files.has(key),key);
  const source = join(root,'public');
  mkdirSync(join(dir,'art/results'),{recursive:true});
  assert.match(audit([target],dir).errors[0],/art\/results\/city.webp/);
  copyFileSync(join(source,target),join(dir,target));
  assert.deepEqual(audit([target],source,dir).errors,[]);
  writeFileSync(join(dir,target),'bad');
  assert.match(audit([target],source,dir).errors[0],/内容不一致/);
  assert.match(audit([target],dir).errors[0],/WebP/);
});

test('等待时切分支、改动与撤销本地文件均可检测，忽略本轮报告和预期的字体输出',()=>{
  const a={branch:'old',head:'abc',cwd:root,modified:{'src/main.ts':1}};
  assert.deepEqual(drift(a,{...a,branch:'next'}),['HEAD']);
  assert.deepEqual(drift(a,{...a,head:'cba'}),['HEAD']);
  assert.deepEqual(drift(a,{...a,modified:{}}),['src/main.ts']);
  const b={...a,modified:{...a.modified,'assets/fonts/subset-report.json':3,'shots/test/report.json':4}};
  assert.deepEqual(drift(a,b,join(root,'shots/test'),true),[]);
  assert.deepEqual(drift(a,b,join(root,'shots/test')),['assets/fonts/subset-report.json']);
  assert.deepEqual(drift(b,{...b,modified:{...b.modified,'src/main.ts':9}}),['src/main.ts']);
});

test('批量切图只处理当前目录的 PNG，报告重跑只挑失败项',t=>{
  const dir=tmp(t);
  for(const name of ['甲.png','乙.png','说明.txt']) writeFileSync(join(dir,name),'');
  mkdirSync(join(dir,'nested'));
  writeFileSync(join(dir,'nested/备份.png'),'');
  const plan=parse(['slice',dir,join(dir,'甲.png'),'--grid','4x4','--anchor','bottom']);
  assert.equal(plan.steps.length,2);
  plan.steps[0].status='passed';
  plan.steps[1].status='failed';
  writeFileSync(join(dir,'report.json'),JSON.stringify(plan));
  const {steps}=parse(['retry',dir]);
  assert.equal(steps.length,1);
  assert.equal(steps[0].source,plan.steps[1].source);
  assert.deepEqual(steps[0].flags,['--columns=4','--rows=4','--anchor=bottom']);
  assert.throws(()=>parse(['slice',dir,'--grid','3x2','--count','7']),/网格/);
});

const pillow = spawnSync('python3',['-c','import PIL'],{stdio:'ignore'}).status === 0;
test('保留图片尺寸，文件头正确但正文损坏或全透明也会失败',{skip:pillow ? false:'需 Pillow'},t=>{
  const dir=tmp(t);
  const clear=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=','base64');
  writeFileSync(join(dir,'clear.png'),clear);
  writeFileSync(join(dir,'broken.png'),clear.subarray(0,35));
  copyFileSync(join(root,'public/art/ui/ink-brush-v2.png'),join(dir,'brush.png'));
  const report=audit(['clear.png','broken.png','brush.png'],dir);
  assert.equal(report.decodedImages,1);
  assert.ok(report.files['brush.png'].size.every(n=>n>0));
  assert.equal(report.errors.length,2);
  assert.match(report.errors[0],/clear\.png.*全透明/);
  assert.match(report.errors[1],/broken\.png.*图片检查失败/);
});

test('差异报告分别识别相同图、增删、尺寸和资源内容变化',{skip:pillow ? false:'需 Pillow'},t=>{
  const dir=tmp(t);
  const a=join(dir,'甲'),b=join(dir,'乙');
  const source=join(root,'public/art/results/city.webp');
  for(const d of [a,b]){
    mkdirSync(join(d,'art'),{recursive:true});
    mkdirSync(join(d,'slice-001-player/aligned'),{recursive:true});
    copyFileSync(join(root,'public/art/ui/ink-brush-v2.png'),join(d,'slice-001-player/aligned/sheet.png'));
    const steps=['art','slice-001-player'].map(id=>({id,status:'passed'}));
    writeFileSync(join(d,'report.json'),JSON.stringify({revision:{branch:'<main>',modified:{}},steps,finished:true,ok:true}));
    writeFileSync(join(d,'art/assets.json'),JSON.stringify({files:{city:{sha256:d}}}));
    copyFileSync(source,join(d,'art/city.webp'));
  }
  const extra=join(b,'art/brush.png');
  copyFileSync(join(root,'public/art/ui/ink-brush-v2.png'),extra);
  const report=compare([a,b],dir);
  assert.equal(report.images.length,3);
  assert.equal(report.images.find(i=>i.key==='slice-001-player/aligned/sheet.png').ratio,0);
  assert.equal(report.images[0].only,'after');
  assert.equal(report.images[1].ratio,0);
  assert.equal(report.assets[0].name,'city');
  assert.ok(measure([[source,extra]])[0].ratio>0);
  const square = join(root,'public/art/sheets/player/aligned/sheet.png');
  assert.equal(measure([[source,square]])[0].ratio,undefined);
});

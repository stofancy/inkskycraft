import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checks, groups, planTests, recordings, selectTests, tests } from './catalog.mjs';
import { changes, revision, root } from './environment.mjs';
import { parse } from './options.mjs';
import { runStep } from './tasks.mjs';

function scratch(t) {
  const cwd = mkdtempSync(join(tmpdir(),'墨空 选测-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  return cwd;
}
const ids = steps => steps.map(s=>s.id);
const localGit = cwd => (...args) => execFileSync('git',['-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false',
  '-c','user.name=Ink','-c','user.email=ink@example.invalid',...args],{cwd,stdio:'pipe'});

test('所有检查均可执行一次。打包、三档预览、单文件检查按依赖排序', () => {
  const plan = planTests(['all','package','gameplay','all']);
  assert.deepEqual(ids(plan).sort(),[...tests].sort());
  for (const [i,step] of plan.entries()) {
    for (const id of step.needs) assert.ok(ids(plan.slice(0,i)).includes(id), step.id);
  }
  for (const id of ['weapons','firepower','boss-builds','boss-pressure','wave-pressure','graze','formations','sparrow','mantra','mantra-tactics','paper','dragon-duel',
    'inheritance','raid','lifeline','direct-moves','brush-seals','drill-path','trace','pilgrimage'])
    assert.ok(groups.gameplay.includes(id), '缺少实战检查 ' + id);
  assert.ok(!checks.includes('moves-expanded') && !recordings.includes('game'));
  assert.ok(recordings.includes('battle'));
  assert.deepEqual(ids(planTests(['file-smoke','file-paper'])),['fonts','typecheck','pack','file-smoke','file-paper']);
  assert.ok(planTests(['expansion']).slice(-3).every(s=>s.target==='preview'));
  assert.equal(planTests(['test-menu']).at(-1).target,'preview');
  assert.equal(planTests(['file-test-menu']).at(-1).target,'file');
  const raid = parse(['test','scene-1-RAID']);
  assert.equal(raid.options.frames,'0,60');
  assert.equal(raid.steps[0].scene,'1:RAID');
});

test('传参使用独立输出位置，验证器脚本均存在，不会意外退回旧服务', async () => {
  const dir = '/tmp/本次 输出';
  const server = {url: async target=>target==='node' ? null : 'test://' + target,html:'/tmp/墨空 单文件.html'};
  for (const step of planTests(['all'])) {
    const args = await runStep(step,dir,{},server,async args=>args);
    if (args[0] === '--test') continue;
    assert.ok(existsSync(join(root,args[0])), args[0]);
    if (step.target!=='node') assert.ok(args.includes(step.id==='offline' ? server.html : 'test://' + step.target),step.id);
    if (step.id.startsWith('expansion-')) assert.deepEqual(args.slice(2),['diff='+step.id.slice(10),dir]);
    if (step.id.endsWith('pilgrimage')) assert.deepEqual(args.slice(2),[dir+'/journey.png',dir+'/journey.json',dir+'/combat.json']);
    if (step.id === 'raid') assert.equal(args[2],'--no-shots');
  }
});

test('五套战斗样本始终按场次留存，截图选项不会覆盖报告路径', async () => {
  const server = {url: async ()=>'test://dev'};
  const files = {'boss-pressure':'pressure','dragon-duel':'duel','boss-builds':'builds','wave-pressure':'waves',firepower:'firepower'};
  for (const step of planTests(Object.keys(files))) {
    const dir = '/tmp/本次 输出/'+step.id;
    for (const shots of [true,false]) {
      const args = await runStep(step,dir,{shots},server,async args=>args);
      assert.deepEqual(args.slice(1),['test://dev','--out='+dir+'/'+files[step.id]+'.json']);
    }
  }
});

test('变更选择合并分支、索引、工作区、新文件及重命名两端，支持中文和空格', t => {
  const cwd = scratch(t);
  const git = localGit(cwd);
  git('init','-q'); mkdirSync(join(cwd,'src/game'),{recursive:true});
  const put = (name,content) => writeFileSync(join(cwd,name),content);
  put('src/game/bridge-raid.ts','a');
  put('src/game/shop.ts','s');
  git('add','.'); git('commit','-qm','base');
  renameSync(join(cwd,'src/game/bridge-raid.ts'),join(cwd,'src/game/paper 龙.ts'));
  git('add','-A');git('commit','-qm','head');
  put('src/game/shop.ts','stage');git('add','.');
  put('src/game/shop.ts','s');put('src/game/mantra.ts','new');
  const local = ['src/game/mantra.ts','src/game/shop.ts'];
  assert.deepEqual(changes(cwd),local);
  assert.deepEqual(Object.keys(revision(cwd).modified),local);
  assert.deepEqual(changes(cwd,'HEAD~1'),['src/game/bridge-raid.ts','src/game/mantra.ts','src/game/paper 龙.ts','src/game/shop.ts']);
  assert.throws(()=>changes(cwd,'--all'),/Git/);
  const {steps} = parse(['changed','--base','HEAD~1'],cwd);
  for (const id of ['shop','paper','mantra','raid','pilgrimage']) assert.ok(ids(steps).includes(id));
  assert.equal(new Set(ids(steps)).size,steps.length);
});

test('只改文档不跑浏览器，未知模块回归核心玩法，改辅助脚本触发实际入口', () => {
  assert.deepEqual(selectTests(['README.md','docs/guide.md']),{});
  const names = paths => ids(planTests(Object.values(selectTests(paths)).flat()));
  assert.deepEqual(names(['tools/validate-moves-expanded.mjs']),['moves']);
  assert.deepEqual(names(['tools/record-cloud-escort.mjs']),['dry-cloud-escort']);
  assert.deepEqual(names(['tools/dragon-duel.mjs']),['dragon-duel','dry-dragon-duel']);
  assert.ok(names(['tools/record-game.mjs']).includes('dry-mantra'));
  assert.ok(names(['tools/render-mix.mjs']).includes('mix'));
  assert.ok(names(['src/game/new-system.ts']).includes('paper'));
  assert.ok(names(['src/ui/index.ts']).includes('smoke'));
  assert.ok(names(['src/ui/illustrations.ts']).includes('assets'));
  assert.ok(names(['tools/lab/scene.mjs']).includes('scene-1-RAID'));
  assert.ok(!names(['src/game/shop.ts']).includes('paper'));
});

test('关键模块选中自己的实战脚本，通关、机关和画面断言相互补充', () => {
  const cases = {
    'tools/build-revision.mjs':['pilgrimage','preview-pilgrimage','file-pilgrimage'],
    'src/ui/guardian.ts':['guardian','smoke'],
    'src/game/impact.ts':['hit-view','impact','pilgrimage'],
    'src/stages/stage3_metamorph.ts':['metamorph','boss-waves'],
    'src/stages/stage2_fork.ts':['river-path'],
    'src/stages/stage2_tide.ts':['river-path','shore-wing','boss-pressure'],
    'src/stages/stage2_locks.ts':['lock-timing','shore-wing','trace'],
    'src/stages/stage3_seals.ts':['metamorph','combat','shore-wing','fins'],
    'src/stages/test.ts':['test-menu','drill'],
    'src/ui/index.ts':['integration'],
    'src/game/combat-log.ts':['combat-log','combat-targets','combat-storage'],
    'src/game/world.ts':['combat-log','dragon-duel','pilgrimage','firepower'],
    'src/game/focus.ts':['combat-art','dry-brush','pilgrimage'],
    'src/gl/ink-stroke.ts':['combat-art','dry-brush'],
    'src/game/player.ts':['piloting','combat','paper','firepower','graze'],
    'src/game/shot-pattern.ts':['weapons','boss-pressure','boss-movement','firepower','wave-pressure','test-menu','file-test-menu'],
    'src/game/graze.ts':['graze','firepower','nine-plates'],
    'src/stages/nine-lion.ts':['nine-plates','nine-patterns','dry-nine'],
    'src/game/progression.ts':['progression','nine-patterns','nine-plates'],
    'src/ui/passive-preview.ts':['nine','dry-nine'],
    'tools/lab/nine-player.mjs':['nine-plates','dry-nine'],
    'src/game/riposte.ts':['brush-seals','boss-builds','firepower'],
    'src/stages/stage2_pagoda.ts':['boss-builds','firepower','boss-pressure','shore-wing'],
    'src/stages/stage3_leigong.ts':['boss-pressure','boss-movement'],
    'src/stages/stage1_boss.ts':['guardian','sparrow','firepower','boss-pressure','trace'],
    'src/stages/stage3_storm.ts':['shore-wing','boss-pressure','trace'],
    'src/stages/stage2_enemies.ts':['formations','lantern-rank','wave-pressure'],
    'src/art/workshop.ts':['atlas','art-load','wave-pressure'],
    'src/main.ts':['cadence','controls','touch','input-handoff'],
    'src/core/input.ts':['quick','controls','direct-moves'],
    'src/game/paper-decoy.ts':['direct-moves','inheritance'],
    'src/game/bolt.ts':['weapons','combat'],
    'src/ui/near-shots.ts':['deathbomb','hit-view'],
    'src/gl/ribbons.ts':['combat-art','weapons','gl-resources','mantra','dry-mantra'],
    'src/core/animation.ts':['sheets','pipeline'],
    'src/gl/sprites.ts':['sprite-depth'],
    'src/game/brush.ts':['seal-motion','raid','trace'],
    'public/art/sheets/player/aligned/sheet.png':['sheets','assets'],
  };
  for (const [file,wanted] of Object.entries(cases)) {
    const selected=ids(planTests(selectTests([file])[file]));
    for (const name of wanted) assert.ok(selected.includes(name),file+' → '+name);
  }
  assert.ok(!selectTests(['src/game/trace.ts'])['src/game/trace.ts'].includes('race'));
});

test('执行中修改源码会使整批失效，复跑覆盖原本成功的检查并留存两份报告', t => {
  const cwd=scratch(t),git=localGit(cwd);
  const tool = name => join(cwd,'tools',name);
  mkdirSync(tool(''));
  cpSync(join(root,'tools/lab'),tool('lab'),{recursive:true});
  cpSync(join(root,'tools/lab.mjs'),tool('lab.mjs'));
  writeFileSync(join(cwd,'.gitignore'),'.shots/\n');
  writeFileSync(tool('validate-atlas.mjs'),'');
  writeFileSync(tool('validate-art-load.mjs'),"import fs from 'node:fs'; if (!fs.existsSync('art.ts')) fs.writeFileSync('art.ts','new');");
  git('init','-q'); git('add','.'); git('commit','-qm','start');
  const run = (...args) => {
    const result=spawnSync(process.execPath,[tool('lab.mjs'),...args],{cwd,encoding:'utf8',timeout:10000});
    const dir=result.stdout?.match(/本次输出 (.*)/)?.[1];
    assert.ok(dir,result.error?.message ?? result.stderr);
    return {status:result.status,dir,report:JSON.parse(readFileSync(join(dir,'report.json'),'utf8'))};
  };
  const before=run('test','atlas','art-load');
  assert.equal(before.status,1);
  assert.deepEqual(before.report.changes,['art.ts']);
  assert.equal(before.report.ok,false);
  assert.ok(before.report.steps.every(s=>s.status==='passed'));
  const after=run('retry',before.dir);
  assert.equal(after.status,0);
  assert.equal(after.report.ok,true);
  assert.deepEqual(ids(after.report.steps),['atlas','art-load']);
  assert.notEqual(before.dir,after.dir);
  assert.ok(existsSync(join(before.dir,'index.html')));
});

test('报告仅提供合法名称和模式，重跑不继承输出路径、命令或旧地址', t => {
  const cwd = scratch(t);
  const retry = (...steps) => {
    writeFileSync(join(cwd,'report.json'),JSON.stringify({command:'test',options:{shots:true,out:'/tmp/old'},
      steps:[{id:'mantra',status:'passed'},...steps.map(id=>({id,status:'failed',target:'file',args:['evil']}))]}));
    return parse(['retry',cwd,'--timeout','61']);
  };
  const request = retry('file-paper','raid');
  assert.deepEqual(ids(request.steps),['fonts','typecheck','pack','file-paper','raid']);
  assert.equal(request.steps.at(-1).target,'dev');
  assert.equal(request.options.timeout,61);
  assert.equal(request.options.shots,true);
  assert.equal(request.out,undefined);
  assert.throws(()=>retry('../game'));
  assert.throws(()=>retry());
});

test('无效的组选、尺寸、模式、时限和路径必须提前拒绝', () => {
  for (const args of [['test','constructor'],['test','../foo'],['record','game'],['record','battle','--dry','--video'],
    ['scene','1:RAID','--size','0x0'],['scene','1:../RAID'],['scene','1:RAID','--frames','-2'],
    ['test','--timeout','0'],['changed','foo'],['record','--shots'],['test','--not-a-flag']])
    assert.throws(()=>parse(args),args.join(' '));
});

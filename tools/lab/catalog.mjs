import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './environment.mjs';

const files = readdirSync(join(root,'tools')).sort();
function scripts(prefix, omit) {
  return files.filter(f => f.startsWith(prefix) && f.endsWith('.mjs'))
    .map(f => f.slice(prefix.length, -4)).filter(id => !omit.includes(id));
}

export const recordings = scripts('record-', ['game']);
export const checks = scripts('validate-', ['moves-expanded','expansion','offline']);
export const logic = ['art-load','atlas','boss-waves','combat-storage','combat-targets','drill-path','fins','formations','impact','ink-material','lantern-rank','lock-timing','mantra-tactics','nine-patterns','progression','shop','shore-wing','sparrow'];
const offline = ['smoke','pilgrimage','mantra','paper','inheritance','lifeline','nine','test-menu'].map(s => 'file-' + s);
export const groups = {
  daily: ['typecheck','logic','assets','smoke','pilgrimage'],
  logic,
  e2e: ['smoke','combat-log','controls','input-handoff','pilgrimage','journey','ending','return-trip'],
  gameplay: ['weapons','firepower','boss-builds','boss-pressure','wave-pressure','graze','nine','nine-plates','nine-patterns','formations','lantern-rank','sparrow','mantra','mantra-tactics','paper','dragon-duel','inheritance','raid','lifeline',
    'direct-moves','brush-seals','drill-path','trace','pilgrimage'],
  bridge: ['raid','lifeline','ink','trace','drill-path'],
  dragon: ['paper','dragon-duel','inheritance','mantra','mantra-tactics','boss-waves','probe-paper'],
  art: ['assets','art-load','atlas','sheet-tool','sheets','sprite-depth','gl-resources','pipeline','combat-art'],
  expansion: ['expansion-easy','expansion-normal','expansion-hard'],
  dry: recordings.map(name=>'dry-'+name),
  package: ['pack','offline','file-smoke','file-pilgrimage'],
  release: ['build','preview-smoke','preview-pilgrimage','test-menu','expansion','package',...offline],
  all: ['unit','daily','sheet-tool','gameplay','probe-paper','scene-1-RAID','e2e',...checks,'mix','dry','release'],
};
export const tests = [...checks,'typecheck','unit','assets','probe-paper','fonts','build','pack','offline','mix',...groups.dry,...offline,
  'preview-smoke','preview-pilgrimage','scene-1-RAID',...groups.expansion];
const steps = new Set(tests);

function prerequisites(id) {
  if (id === 'build' || id === 'pack') return ['fonts','typecheck'];
  if (id === 'offline' || id.startsWith('file-')) return ['pack'];
  if (id === 'test-menu' || id.startsWith('preview-') || id.startsWith('expansion-')) return ['build'];
  return [];
}

export function planTests(names) {
  const result = new Map();
  function add(id) {
    if (Object.hasOwn(groups,id)) return groups[id].forEach(add);
    if (!steps.has(id)) throw Error('未知检查 ' + id + '，运行 npm run lab -- list 查看名称');
    if (result.has(id)) return;
    const needs = prerequisites(id);
    needs.forEach(add);
    const target = ['typecheck','unit','assets','probe-paper','fonts','build','pack','sheet-tool',...logic].includes(id) ? 'node'
      : needs.includes('pack') ? 'file' : needs.includes('build') ? 'preview' : 'dev';
    const step = {id, target, needs};
    if (id === 'scene-1-RAID') step.scene = '1:RAID';
    result.set(id,step);
  }
  names.forEach(add);
  return [...result.values()];
}

// 文件允许命中多组。基础模块或未识别的源码走完整核心回归，绝不因新增目录自动跳过。
export function selectTests(paths) {
  const hits = {};
  for (const file of paths) {
    if (/^(?:docs\/|\.agents\/)|\.(?:md|txt)$/i.test(file) && !/license|credits/i.test(file)) continue;
    const ids = new Set();
    const add = (...names) => names.forEach(n => ids.add(n));
    const match = /^tools\/(validate|record)-([\w-]+)\.mjs$/.exec(file);
    if (match?.[1] === 'validate') {
      const id = match[2] === 'moves-expanded' ? 'moves' : match[2];
      if (steps.has(id) || id === 'expansion') add(id);
    }
    if (/^tools\/(lab[./]|check-gameplay)/.test(file) || file === 'package.json') add('unit','smoke');
    if (file === 'tools/dragon-duel.mjs') add('dragon-duel','dry-dragon-duel');
    if (file === 'tools/lab/nine-player.mjs') add('nine-plates','dry-nine');
    if (file === 'tools/lab/scene.mjs') add('scene-1-RAID');
    if (file === 'tools/lab/assets.mjs') add('assets');
    if (file === 'tools/check-gameplay.mjs') add('gameplay');
    if (/^tools\/(pack-offline|lab\/offline)/.test(file)) add('package');
    if (/^tools\/probe-paper/.test(file)) add('probe-paper');
    if (/^(tools\/fonts|assets\/fonts|public\/fonts)/.test(file)) add('unit','fonts','smoke');
    if (match?.[1] === 'record') {
      if (match[2] === 'game') add('unit','dry-battle','dry-mantra','scene-1-RAID');
      else if (recordings.includes(match[2])) add('dry-' + match[2]);
    }
    if (file === 'tools/combat-report.mjs') add('unit','combat-storage');
    if (/^tools\/(render-mix|lab\/media)/.test(file)) add('unit','audio','mix');
    if (/^tools\/(sheet|anim|fx)/.test(file)) add('art');
    if (/^(src\/|index\.html|public\/)/.test(file)) {
      add('typecheck');
      const rule = (pattern,...names) => { if (pattern.test(file)) add(...names); };
      rule(/bridge|lifeline|riposte/,'bridge','pilgrimage');
      rule(/paper|zhilong|serpent|register/,'dragon','pilgrimage');
      rule(/mantra|bomb/,'mantra','mantra-tactics','deathbomb','paper');
      rule(/brush|riposte|ink-|trace/,'bridge','brush-seals','direct-moves','deathbomb');
      rule(/moves|combo/,'moves','direct-moves','chain','weapons');
      rule(/shop|progression|items/,'shop','progression','journey','pilgrimage');
      rule(/(?:^|[-/])race|companion|departure/,'race','companion-growth','companions','departures');
      rule(/journey|return-trip|field-goal/,'e2e','retry');
      rule(/input|control|test-options|checkpoint/,'controls','input-handoff','trace','touch','test-menu','drill');
      rule(/\/audio\/|credits/,'assets','audio','smoke','offline');
      rule(/\/(art|gl|bg)\/|\/fx\.ts/,'assets','art-load','atlas','gl-resources','smoke','vfx');
      rule(/\/ui\/|index\.html$|\.css$/,'assets','e2e','test-menu','touch','rest','raid');
      rule(/\/stages\//,'boss-waves','boss-movement','drill-path','pilgrimage','expansion-normal');
      if (ids.size === 1) add('daily','gameplay');
      // 专项用例覆盖通关脚本快进或跳过的路径。共享模块仍保留上面的核心回归。
      rule(/combat-log|\/world\.ts$/,'combat-storage','combat-targets','combat-log');
      rule(/focus|\/brush\.ts|ink-stroke|\/gl\/(impact|ribbons)\.ts$/,'combat-art','dry-brush');
      rule(/\/guardian\.ts$|stage[123]_boss/,'guardian');
      rule(/stage3_(metamorph|boss|seals)|kunpeng/,'metamorph');
      rule(/stage3_(boss|storm|seals)|\/game\/(brush|player|world|enemy)\.ts$/,'fins');
      rule(/stage2_(fork|tide|boss)|river-(fork|boss)|\/gl\/river\.ts$/,'river-path');
      rule(/stage2_(tide|boss|locks|pagoda)|stage3_(seals|boss|storm)|river-boss|kunpeng/,'shore-wing');
      rule(/stage2_(boss|locks|pagoda)|stage3_boss|\/game\/(brush|enemy|world)\.ts$/,'lock-timing');
      rule(/stage[123]_boss|stage2_(locks|pagoda)|stage3_storm|\/game\/world\.ts$/,'trace');
      rule(/\/(input|paper-decoy|touch)\.ts$/,'direct-moves');
      rule(/\/(bolt|thunder|ribbons|player)\.ts$/,'weapons');
      rule(/\/(enemy|player|progression|world|companion|graze|brush|riposte)\.ts$|stage[123]_boss|stage2_(locks|tide|pagoda)|stage3_(leigong|seals|storm)|paper-(battle|register)/,'firepower','boss-builds','boss-pressure');
      rule(/\/(graze|world|player|touch|input)\.ts$/,'graze');
      rule(/\/(bullets|world|moves|shop|brush|graze|riposte|stage[123](_enemies|_extra)?)\.ts$/,'dry-counterplay');
      rule(/\/(reply-(guide|drill)|game|test-options|practice-css)\.ts$/,'formations','test-menu','file-test-menu','dry-counterplay');
      rule(/\/(world|bullets|graze|player|brush|riposte)\.ts$/,'chain');
      rule(/\/(graze|player|brush|stage[123](_enemies|_extra)?)\.ts$/,'nine-plates');
      rule(/\/stages\/stage[123](\.ts|_(enemies|extra|chase|convoy|stone|volley|web|haul))/,'formations','wave-pressure');
      rule(/\/(player|world|enemy|companion|progression|bullets|workshop)\.ts$/,'wave-pressure');
      rule(/stage1_boss/,'sparrow');
      rule(/\/shot-pattern\.ts$/,'weapons','firepower','boss-builds','boss-pressure','nine-plates','wave-pressure','combat');
      rule(/\/(test-options|shot-pattern)\.ts$/,'test-menu','file-test-menu','boss-movement');
      rule(/stage2(\.ts|_enemies)|field-goal\.ts/,'lantern-rank');
      rule(/\/(near-shots|touch)\.ts$/,'deathbomb','hit-view');
      rule(/\/main\.ts$/,'controls','input-handoff','touch');
      rule(/(?:^|\/)nine(?:\.|-|\/)|\/(game|world|main|progression|passive-preview)\.ts$/,'nine','nine-plates','nine-patterns','dry-nine');
      rule(/\/gl\/(util|fluid|ribbons|bomb-sprites)\.ts$/,'mantra','dry-mantra');
      rule(/\/impact(-map)?\.ts$/,'impact','hit-view');
      rule(/\/(settings|moves|input)\.ts$/,'quick');
      rule(/\/(input|commands|player)\.ts$/,'piloting');
      rule(/\/(player|bullets|bolt|enemy|world|mantra)\.ts$|stage3_seals/,'combat');
      rule(/\/(main|game|fluid)\.ts$/,'cadence');
      rule(/\/(world|dialogue\d+)\.ts$|\/ui\/index\.ts$/,'integration');
      rule(/\/stages\/test\.ts$/,'test-menu','drill');
      rule(/\/(brush|ink-trial|ink-bursts|spell|motion)\.ts$/,'seal-motion');
      rule(/\/(sprites|scene3d|renderer)\.ts$/,'sprite-depth');
      rule(/\/sheets[./]|\/(playback|animation)\.ts$/,'sheets');
      rule(/pipeline[./]|\/(animation|renderer|thunder)\.ts$/,'pipeline');
    }
    if (/vite\.config|^tools\/build-revision\.mjs$|package-lock|^tsconfig/.test(file)) add('daily','release');
    if (!ids.size) add('daily','gameplay');
    Object.defineProperty(hits,file,{value:[...ids],enumerable:true});
  }
  return hits;
}

export const unitFiles = () => readdirSync(join(root,'tools/lab')).sort()
  .filter(f => f.endsWith('.test.mjs')).map(f => 'tools/lab/' + f);

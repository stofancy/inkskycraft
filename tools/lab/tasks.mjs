import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './environment.mjs';
import { unitFiles } from './catalog.mjs';

// 独立端口和目录，任何一个入口都不能回退到桌面上运行中的旧版本。
export function targets(run) {
  const dist = join(run,'build/dist');
  const html = join(run,'pack/墨空.html');
  const servers = [];
  const urls = { node:null, file:pathToFileURL(html).href };
  return {
    dist, html,
    async url(target) {
      if (Object.hasOwn(urls,target)) return urls[target];
      const { createServer, preview } = await import('vite');
      const common = {host:'127.0.0.1',port:0,strictPort:false,open:false};
      const config = {root,logLevel:'error'};
      const server = target === 'dev'
        ? await createServer({...config, server:{...common, hmr:false, watch:null}})
        : await preview({...config, build:{outDir:dist}, preview:common});
      servers.push(server);
      if (target === 'dev') await server.listen();
      const url = server.resolvedUrls?.local[0];
      if (!url) throw Error('无法读取本次服务地址');
      urls[target] = url;
      return url;
    },
    async close() { await Promise.all(servers.map(server => server.close())); },
  };
}

const withOutput = new Set(['companions','departures','ending','integration','moves','pipeline','race',
  'seal-motion','sheets','smoke','test-menu','touch','vfx']);

// 战斗报告不依赖截图。每一轮都保留可按阶段、配装和出招追查的原始数值。
const combatReports = new Map([
  ['boss-pressure','pressure.json'], ['dragon-duel','duel.json'], ['wave-pressure','waves.json'],
  ['firepower','firepower.json'], ['boss-builds','builds.json'],
]);

export async function runStep(step, dir, options, server, exec) {
  const {id,target} = step;
  const url = await server.url(target);
  if (id === 'unit') return exec(['--test','--test-concurrency=1',...unitFiles()]);
  if (id === 'fonts') return exec(['tools/fonts/subset.mjs']);
  if (id === 'probe-paper') return exec(['tools/probe-paper.mjs']);
  if (id === 'assets') return exec(['tools/lab/assets.mjs',join(dir,'assets.json')]);
  if (id === 'typecheck') return exec(['node_modules/typescript/bin/tsc','--noEmit','-p','.']);
  if (id === 'build') {
    await exec(['node_modules/vite/bin/vite.js','build','--outDir',server.dist]);
    return exec(['tools/lab/assets.mjs',join(dir,'assets.json'),server.dist]);
  }
  if (id === 'pack') return exec(['tools/pack-offline.mjs',server.html,'--report']);
  if (id === 'offline') return exec(['tools/validate-offline.mjs',server.html]);
  if (id === 'mix') return exec(['tools/render-mix.mjs','--check',join(dir,'menu.wav'),url]);
  if (id.startsWith('remix-')) return exec(['tools/lab/media.mjs',step.source,url,dir]);
  if (id.startsWith('slice-')) return exec(['tools/sheet.mjs',step.source,'--out='+join(dir,'aligned'),...step.flags]);
  if (id.startsWith('record-') || id.startsWith('dry-')) {
    const mode = id.startsWith('dry-') ? 'dry' : options.mode;
    const script = id.replace(/^dry-/,'record-');
    await exec(['tools/' + script + '.mjs',dir,url, ...(mode === 'video' ? [] : ['--' + mode])]);
    // 单文件也从同一工作区读取混音逻辑。预演、拼图不需要额外服务。
    const mixURL = ['dry','keyframes'].includes(mode) ? url : await server.url('dev');
    return exec(['tools/lab/media.mjs',dir,mixURL]);
  }
  if (id.startsWith('scene-')) return exec(['tools/lab/scene.mjs',url,dir,step.scene,options.frames,options.size,options.cast]);
  if (id.startsWith('expansion-')) return exec(['tools/validate-expansion.mjs',url,'diff=' + id.slice(10),dir]);
  const name = id.replace(/^(file|preview)-/,'');
  const args = ['tools/validate-' + name + '.mjs'];
  if (name === 'sheet-tool') args.push(dir);
  if (url) {
    args.push(url);
    if (name === 'pilgrimage') args.push(join(dir,'journey.png'),join(dir,'journey.json'),join(dir,'combat.json'));
    else if (combatReports.has(name)) args.push('--out='+join(dir,combatReports.get(name)));
    else if (options.shots || withOutput.has(name)) args.push(dir);
    else if (name === 'raid' || name === 'ink') args.push('--no-shots');
    if (name === 'seal-motion' && !options.bench) args.push('--motion-only');
    if (['moves','pipeline','sheets'].includes(name) && !options.bench) args.push('--no-bench');
    if (name === 'moves' && !options.shots) args.push('--sample');
  }
  return exec(args);
}

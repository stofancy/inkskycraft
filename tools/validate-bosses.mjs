// node tools/validate-bosses.mjs [预览地址]。七场首领从第一段打到收场，鲲打完接着打鹏。
// 只看能不能打完：段数齐全、正常收场、飞机不卡死、页面不报错不缺图。招式好不好玩、难不难，用 film.mjs 看片和量数值。
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const film = fileURLToPath(new URL('film.mjs', import.meta.url));
const queue = ['KUN','SERPENT','MIRAGE','SPARROW','LEIGONG','PAGODA'], failed = [];
// 每场一个浏览器。软件渲染时挤在同一个浏览器里，载入会互相拖慢。
await Promise.all(Array.from({length:4}, async () => {
  for (let boss; (boss = queue.shift());) {
    const code = await new Promise(done => spawn(process.execPath, [film, boss, '--play', '--url='+url],
      {stdio:'inherit', env:{...process.env, FILM_LOCAL:'1'}}).on('close', done));
    if (code) failed.push(boss);
  }
}));
if (failed.length) throw Error('没能打完 '+failed.join('、'));
console.log('七场首领都能从头打到收场');

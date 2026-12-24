// 开一个本机网页，让人自己听、看、挑。用法：npm run audition -- 目录或清单.json [端口]
// 目录里有 audition.json 就按它分组；没有就按文件名「组名__版本」自动分。选择存进同目录的 verdict.json。
// 清单格式：{title, note?, groups:[{id, title?, note?, items:[{file, label?}]}]}，file 相对清单所在目录。
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';

const [target, port = '5230'] = process.argv.slice(2);
if (!target) { console.error('用法：npm run audition -- 目录或清单.json [端口]'); process.exit(1); }
const at = resolve(target), dir = statSync(at).isDirectory() ? at : dirname(at);
const list = statSync(at).isDirectory() ? join(at, 'audition.json') : at, verdict = join(dir, 'verdict.json');
const types = { '.ogg':'audio/ogg', '.wav':'audio/wav', '.mp3':'audio/mpeg', '.flac':'audio/flac', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.avif':'image/avif', '.mp4':'video/mp4', '.webm':'video/webm', '.mov':'video/quicktime' };

function load() {
  if (existsSync(list)) return JSON.parse(readFileSync(list, 'utf8'));
  const groups = new Map();
  for (const file of readdirSync(dir).filter(f => types[extname(f).toLowerCase()]).sort()) {
    const [id, ...rest] = basename(file, extname(file)).split('__');
    if (!groups.has(id)) groups.set(id, { id, items: [] });
    groups.get(id).items.push({ file, label: rest.join(' ') || file });
  }
  return { title: basename(dir), groups: [...groups.values()] };
}
createServer(async (req, res) => {
  // 只认本机地址，别的网页借用户浏览器发来的请求一律不理。
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '') || req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) { res.writeHead(403).end(); return; }
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    if (path === '/') return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(new URL('./audition.html', import.meta.url)));
    if (path === '/data') return void res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ...load(), saved: existsSync(verdict) ? JSON.parse(readFileSync(verdict, 'utf8')) : {} }));
    if (path === '/save' && req.method === 'POST') {
      let body = ''; for await (const c of req) body += c;
      writeFileSync(verdict, JSON.stringify(JSON.parse(body), null, 1)); return void res.writeHead(204).end();
    }
    const file = path.startsWith('/file/') ? resolve(dir, path.slice(6)) : '', type = types[extname(file).toLowerCase()];
    if (!type || relative(dir, file).split(sep)[0] === '..' || !existsSync(file)) return void res.writeHead(404).end();
    const size = statSync(file).size, r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''), a = r ? +r[1] : 0, b = r?.[2] ? Math.min(+r[2], size - 1) : size - 1;
    res.writeHead(r ? 206 : 200, { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'content-length': b - a + 1, ...r && { 'content-range': `bytes ${a}-${b}/${size}` } });
    createReadStream(file, { start: a, end: b }).pipe(res);
  } catch (e) { console.error(e.message); if (!res.headersSent) res.writeHead(500); res.end(); }
}).listen(+port, '127.0.0.1', () => console.log(`打开 http://127.0.0.1:${port}/ 　选择会存进 ${verdict}`));

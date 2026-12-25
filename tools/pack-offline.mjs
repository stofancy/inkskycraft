// npm run offline -- <目标.html>。沿用本地字体子集，先在目标目录验包，成功后再替换。
import { randomUUID } from 'node:crypto';
import { createWriteStream, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { build } from 'vite';
import { buildRevision, buildVersion } from './build-revision.mjs';
import { assetBlock, offlineBytes, offlineFiles, verifyOffline } from './lab/offline.mjs';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] || join(tmpdir(), 'inksky-offline.html'));
if (extname(out).toLowerCase() !== '.html' || out === join(root, 'index.html') || out === join(root, 'public/audio/credits.html')) {
  throw Error('请指定独立的 .html 输出文件');
}

// 注入离线构建的资源模块。首次使用时解码，同一页面重复使用 Blob URL。
function publicURL(path) {
  if (!path) return path;
  const node = document.getElementById(path.replace(/^\//, ''));
  if (!node) throw new Error('未打包的资源 ' + path);
  if (node.dataset.url) return node.dataset.url;
  const data = node.textContent;
  let bytes;
  if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(data);
  else {
    const raw = atob(data);
    bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  }
  // file: 打开的署名页不能读取原页面的 blob:null 录音。让 Blob 逐段拼装试听源，
  // 避免把全部配乐的 Base64 和中文展平成一份双字节长字符串。
  let parts = [bytes];
  if (node.id === 'audio/credits.html') {
    const html = new TextDecoder().decode(bytes);
    parts = [];
    let start = 0;
    for (const link of html.matchAll(/href="(music\/[^"]+)"/g)) {
      const track = document.getElementById('audio/' + link[1]);
      parts.push(html.slice(start, link.index), 'href="data:audio/ogg;base64,', track.textContent, '"');
      start = link.index + link[0].length;
    }
    parts.push(html.slice(start));
  }
  node.dataset.url = URL.createObjectURL(new Blob(parts, { type: node.dataset.mime }));
  // 保留尚未播放的曲目，确保看完署名后仍能重新开局和切换关卡。
  if (node.id === 'audio/credits.html') {
    for (const track of document.querySelectorAll('[id^="audio/music/"][data-url]')) track.textContent = '';
  }
  if (!node.id.startsWith('audio/music/') || document.getElementById('audio/credits.html').dataset.url) node.textContent = '';
  return node.dataset.url;
}

const offline = {
  name: 'inksky-offline', enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('/src/core/assets.ts')) return 'export ' + publicURL;
  },
};

const files = await offlineFiles();
const [{ output }] = await build({
  root, mode: 'offline', configFile: false, publicDir: false, logLevel: 'error', plugins: [offline],
  define: {
    __INK_REVISION__: JSON.stringify(buildRevision()),
    __INK_VERSION__: JSON.stringify(buildVersion()),
    'import.meta.env.VITE_PAPER': JSON.stringify(process.argv.includes('--paper') ? '1' : '0'),
  },
  build: { write: false, target: 'es2022', lib: { entry: 'src/main.ts', name: 'Inksky', formats: ['iife'] } },
});
if (output.length !== 1 || output[0].type !== 'chunk') throw Error('离线入口产生额外文件 src/main.ts');
const js = output[0].code.replace(/<\/script/gi, '<\\/script');
const page = readFileSync(join(root, 'index.html'), 'utf8').replace(/<link rel="preload"[^>]*>\s*/g, '').replace(/<script>\{ const l = [\s\S]*?<\/script>\s*/, '')
  // 加载画面的两张图由脚本从包里取，不留网页旁边的相对地址。
  .replace('src="./art/opening/inksky.webp" ', '').replace('--stroke: url(./art/ui/ink-brush-v2.png);', '');
const entry = '<script type="module" src="./src/main.ts"></script>';
const parts = page.split(entry);
if (parts.length !== 2) throw Error('index.html 应有唯一游戏入口 ' + entry);

// 按打包顺序写单个条目，避免将几百份 Base64 和中文页面拼成同一个大字符串。
function* content() {
  yield parts[0] + assetBlock;
  let separator = '';
  for (const [path, mime] of files) {
    yield separator + '<div id="' + path + '" data-mime="' + mime + '">' + offlineBytes(path).toString('base64') + '</div>';
    separator = '\n';
  }
  yield '</div>\n<script>' + js + '</script>' + parts[1];
}

mkdirSync(dirname(out), { recursive: true });
const temp = join(dirname(out), '.inksky-' + randomUUID() + '.tmp');
try {
  await pipeline(content(), createWriteStream(temp, { flags: 'wx' }));
  const report = await verifyOffline(temp, { files });
  if (!report.ok) throw Error(report.errors.join('\n'));
  // 保持与 validate-offline.mjs 的默认路径一致，不会误测上次构建。
  renameSync(temp, out);
  if (process.argv.includes('--report')) writeFileSync(out + '.json', JSON.stringify({...report,file:out}, null, 2) + '\n');
  console.log(out, (report.bytes / 1048576).toFixed(1) + ' MiB', report.matchedAssets + ' 项内嵌资源', 'SHA-256', report.sha256);
} finally {
  rmSync(temp, { force: true });
}

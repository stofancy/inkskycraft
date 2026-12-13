// npm run offline -- /tmp/墨空.html。沿用本地字体子集，独立构建只写目标 HTML。
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] || join(tmpdir(), 'inksky-offline.html'));
if (extname(out).toLowerCase() !== '.html' || out === join(root, 'index.html')) throw new Error('请指定独立的 .html 输出文件');
const read = path => readFileSync(join(root, 'public', path));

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

function listen() {
  const player = new Audio();
  player.controls = true;
  for (const link of document.querySelectorAll('a.track')) link.onclick = event => {
    event.preventDefault();
    link.after(player);
    player.src = link.href;
    player.play();
  };
}

const offline = {
  name: 'inksky-offline', enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('/src/core/assets.ts')) return 'export ' + publicURL;
  },
};

async function bundle(entry, format) {
  const [{ output }] = await build({
    root, mode: 'offline', configFile: false, publicDir: false, logLevel: 'error', plugins: [offline],
    build: { write: false, target: 'es2022', lib: { entry, name: 'Inksky', formats: [format] } },
  });
  if (output.length !== 1 || output[0].type !== 'chunk') throw new Error('离线入口产生额外文件 ' + entry);
  return output[0].code;
}

async function load(entry) {
  const code = await bundle(entry, 'es');
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
}

// 只取实际登记的动画分镜和录音，排除预览工具、旧版切图和未使用的美术参考。
const { MANTRA_ART } = await load('src/art/mantra.ts');
const { ALL_SPRITES } = await load('src/art/index.ts');
const { MUSIC_MATERIALS, SFX_MATERIALS } = await load('src/audio/materials.ts');
const files = new Set([...MANTRA_ART, 'audio/credits.html', 'art/direction/three-enclosures-world.png', 'art/direction/boss-transformations.png']);
for (const sprite of ALL_SPRITES) {
  for (const path of [sprite.sheet?.image ?? sprite.image].flat()) if (path) files.add(path);
}
for (const clip of [...MUSIC_MATERIALS, ...SFX_MATERIALS]) files.add(clip.url);
for (const dir of ['fonts', 'art/opening', 'art/epilogue', 'art/panoramas', 'art/ui', 'art/rest', 'art/results', 'art/icons/passives']) {
  for (const file of readdirSync(join(root, 'public', dir))) {
    if (/\.(png|webp|woff2)$/.test(file)) files.add(dir + '/' + file);
  }
}
for (const actor of readdirSync(join(root, 'public/art/portraits'))) {
  for (const file of readdirSync(join(root, 'public/art/portraits', actor))) {
    if (/^(calm|smug|alarmed)\.(png|webp)$/.test(file)) files.add('art/portraits/' + actor + '/' + file);
  }
}

const types = { '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.woff2': 'font/woff2', '.html': 'text/html' };
const licences = ['OFL.txt', 'Noto-OFL.txt'].map(name => read('fonts/' + name).toString().replaceAll('&', '&amp;').replaceAll('<', '&lt;'));
const assets = [...files].sort().map(path => {
  const mime = types[extname(path)];
  if (!mime || !/^[\w./-]+$/.test(path)) throw new Error('不支持的离线资源 ' + path);
  let bytes = read(path);
  if (path === 'audio/credits.html') {
    bytes = Buffer.from(bytes.toString().replace('</main>', () =>
      '<details><summary>字体授权</summary><pre style="white-space:pre-wrap">' + licences.join('\n') +
      '</pre></details></main><script>(' + listen + ')()</script>'));
  }
  return '<div id="' + path + '" data-mime="' + mime + '">' + bytes.toString('base64') + '</div>';
});
const js = (await bundle('src/main.ts', 'iife')).replace(/<\/script/gi, '<\\/script');
const page = readFileSync(join(root, 'index.html'), 'utf8').replace(/<link rel="preload"[^>]*>\s*/g, '');
const entry = '<script type="module" src="./src/main.ts"></script>';
if (!page.includes(entry)) throw new Error('index.html 缺少游戏入口 ' + entry);
// Base64 不含 HTML 标记字符。整段按隐藏文本解析，省去逐项处理脚本标签的开销。
const html = page.replace(entry, () => '<div hidden inert translate="no">' + assets.join('\n') + '</div>\n<script>' + js + '</script>');
writeFileSync(out, html);
console.log(out, (Buffer.byteLength(html) / 1048576).toFixed(1) + ' MiB', files.size + ' 项内嵌资源');

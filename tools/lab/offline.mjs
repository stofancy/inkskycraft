// node tools/lab/offline.mjs <离线 HTML> [报告.json]
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '../..');
const publicDir = join(root, 'public');
export const assetBlock = '<div hidden inert translate="no">';
const types = { '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.woff2': 'font/woff2', '.html': 'text/html' };

// 只读源码中登记的分镜、录音和固定素材。验包不构建游戏，也不执行待验 HTML。
export async function offlineFiles() {
  const { runnerImport } = await import('vite');
  // 首领分件会带进渲染模块，载入时要读 WebGL 常量。
  globalThis.WebGL2RenderingContext ??= {};
  globalThis.matchMedia ??= () => ({ matches: false });
  const load = async path => (await runnerImport(path, { root, configFile: false, mode: 'offline', logLevel: 'error' })).module;
  const { MANTRA_ART } = await load('/src/art/mantra.ts');
  const { ALL_SPRITES } = await load('/src/art/index.ts');
  const { MUSIC_MATERIALS, SFX_MATERIALS } = await load('/src/audio/materials.ts');
  const files = new Set([...MANTRA_ART, 'audio/credits.html', 'art/direction/three-enclosures-world.png', 'art/direction/boss-transformations.png']);
  for (const sprite of ALL_SPRITES) {
    for (const path of [sprite.sheet?.image ?? sprite.image].flat()) if (path) files.add(path);
  }
  for (const clip of [...MUSIC_MATERIALS, ...SFX_MATERIALS]) files.add(clip.url);
  // 检查资源使用方登记的名字。只枚举 public 会在文件丢失时把它从必需清单中一起删掉。
  const { RESULT_SCENES } = await load('/src/ui/results-art.ts');
  const { actorIds, portraits, expressions, PASSIVE_IMG_IDS, EPILOGUE_ART } = await load('/src/ui/illustrations.ts');
  for (const { image } of Object.values(RESULT_SCENES)) {
    files.add('art/results/' + image + '.webp');
    files.add('art/results/' + image + '-waiting.webp');
  }
  for (const path of Object.values(EPILOGUE_ART)) files.add(path);
  // 招式模块要有浏览器才能载入，只从源码里取编号。
  const skills = readFileSync(join(root,'src/game/skills.ts'),'utf8').match(/SKILL_IDS = \[([^\]]+)\]/)[1];
  for (const [, id] of skills.matchAll(/'(\w+)'/g)) files.add('art/icons/skills/' + id + '.png');
  for (const id of PASSIVE_IMG_IDS) files.add('art/icons/passives/' + id + '.png');
  for (const id of Object.values(portraits)) files.add('art/portraits/' + id + '/calm.webp');
  for (const id of Object.values(actorIds)) for (const e of Object.values(expressions))
    files.add('art/portraits/' + id + '/' + e + '.png');
  // 首领战场的底图进战时才加载，不在精灵清单里。
  for (const path of ['ch1/tongque/arena','ch2/pagoda/arena','ch2/shen/arena','ch2/shen/under','ch3/leigong/arena','ch3/kun/arena','ch3/peng/arena'])
    files.add('art/bosses/' + path + '.webp');
  // CSS、标题、画卷和灯笼直接引用文件名，不在此处维护第二份路径表。
  const src = join(root,'src');
  for (const file of readdirSync(src,{recursive:true})) {
    if (!/\.(ts|css)$/.test(file)) continue;
    const text = readFileSync(join(src,file),'utf8');
    for (const [path] of text.matchAll(/\b(?:art\/(?:opening|rest|epilogue|ui|panoramas)\/[\w.-]+\.(?:webp|png)|fonts\/[\w.-]+\.woff2)\b/g))
      files.add(path);
  }
  return new Map([...files].sort().map(path => {
    const mime = types[extname(path)];
    if (!mime || !/^[\w./-]+$/.test(path) || path.split('/').includes('..')) throw Error('不支持的离线资源 ' + path);
    return [path, mime];
  }));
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

// 署名页是唯一需要转换的素材。和打包器共用此函数，许可与试听代码也按字节核对。
export function offlineBytes(path, dir = publicDir) {
  const bytes = readFileSync(join(dir, path));
  if (path !== 'audio/credits.html') return bytes;
  const source = bytes.toString();
  if (!source.includes('</main>')) throw Error('audio/credits.html 缺少 </main>，无法附加授权和试听');
  const licences = ['OFL.txt', 'Noto-OFL.txt'].map(name => readFileSync(join(dir, 'fonts', name), 'utf8')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;'));
  return Buffer.from(source.replace('</main>', () =>
    '<details><summary>字体授权</summary><pre style="white-space:pre-wrap">' + licences.join('\n') +
    '</pre></details></main><script>(' + listen + ')()</script>'));
}

// 打包格式一项一行。逐行处理，原文件按原始字节散列，避免把整页展开成中文长字符串。
export async function verifyOffline(html, { files, dir = publicDir } = {}) {
  const file = resolve(html);
  const errors = [];
  const report = { ok: false, file, bytes: 0, sha256: null, expectedAssets: 0, embeddedAssets: 0, matchedAssets: 0, errors };
  let remaining;

  function check(path, mime, data) {
    report.embeddedAssets++;
    if (!files.has(path)) return errors.push('清单外资源 ' + path);
    // 不保留从整行截取的路径，避免 V8 将每个条目的 Base64 一并留在内存中。
    if (!remaining.delete(path)) return errors.push('重复资源 ' + path);
    if (mime !== files.get(path)) return errors.push('资源类型错误 ' + path + '，应为 ' + files.get(path));
    try {
      const source = offlineBytes(path, dir);
      // 比较规范编码和逐字节比较等价，还能发现 Node 宽松解码会忽略的非法字符和缺失的填充。
      if (data !== source.toString('base64')) errors.push('内容不一致 ' + path);
      else report.matchedAssets++;
    } catch (error) {
      errors.push('无法核对 ' + path + '，' + error.message);
    }
  }

  try {
    files ??= await offlineFiles();
    remaining = new Set(files.keys());
    report.expectedAssets = files.size;
    const hash = createHash('sha256');
    const input = createReadStream(file);
    input.on('data', chunk => { hash.update(chunk); report.bytes += chunk.length; });
    let opened = false, closed = false, htmlEnd = false;
    let script = false, scriptContent = false, scriptEnd = false;
    let lineNumber = 0;
    for await (let line of createInterface({ input, crlfDelay: Infinity })) {
      lineNumber++;
      if (!opened) {
        const start = line.indexOf(assetBlock);
        if (start < 0) continue;
        line = line.slice(start + assetBlock.length);
        opened = true;
      }
      while (!closed && line.length) {
        const end = line.indexOf('</div>');
        if (end === 0) {
          closed = true;
          line = line.slice(6);
          break;
        }
        const tag = /^<div id="([^"]+)" data-mime="([^"]+)">/.exec(line);
        if (!tag || end < tag[0].length) {
          errors.push('内嵌资源格式错误，第 ' + lineNumber + ' 行');
          break;
        }
        check(tag[1], tag[2], line.slice(tag[0].length, end));
        line = line.slice(end + 6);
      }
      if (!closed || !line.trim()) continue;
      if (line.includes(assetBlock)) errors.push('重复资源区，第 ' + lineNumber + ' 行');
      if (!script && line.startsWith('<script>')) {
        script = true;
        line = line.slice('<script>'.length);
      }
      if (script && !scriptEnd) {
        const end = line.indexOf('</script>');
        scriptContent ||= line.slice(0, end < 0 ? line.length : end).trim().length > 0;
        scriptEnd = end >= 0;
      }
      htmlEnd = line.trimEnd().endsWith('</html>');
    }
    report.sha256 = hash.digest('hex');
    if (!opened || !closed) errors.push('缺少完整的内嵌资源区');
    if (!scriptContent || !scriptEnd || !htmlEnd) errors.push('缺少内联游戏脚本或 HTML 结尾');
    if (opened) for (const path of remaining) errors.push('缺少资源 ' + path);
    report.ok = errors.length === 0;
  } catch (error) {
    errors.push(error.message);
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [html, output] = process.argv.slice(2);
  if (!html || process.argv.length > 4) throw Error('用法 node tools/lab/offline.mjs <离线 HTML> [报告.json]');
  if (output && resolve(output) === resolve(html)) throw Error('报告路径不能与离线 HTML 相同');
  const report = await verifyOffline(html);
  if (output) {
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  }
  console.log(JSON.stringify(report));
  if (!report.ok) process.exitCode = 1;
}

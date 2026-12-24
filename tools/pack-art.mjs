// 发布时把图片转成 AVIF，图片、字体、音频的文件名带内容指纹。原图不动，开发服务器和单文件版照旧读原图。
// 指纹变了地址就变，所以网站可以放心让浏览器长期缓存。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const cache = join(root, 'node_modules/.cache/ink-art');
const QUALITY = 71, EFFORT = 4;
const hash = data => createHash('sha256').update(data).digest('hex').slice(0, 8);

/** 返回 { 原路径: 发布路径 } 和写出这些文件的函数。keep 决定哪些原图要发布。 */
export async function packArt(publicDir, keep) {
  const paths = ['art', 'fonts', 'audio'].flatMap(dir => readdirSync(join(publicDir, dir), { recursive: true, withFileTypes: true })
    .filter(f => f.isFile() && /\.(png|webp|woff2|ogg)$/.test(f.name))
    .map(f => join(f.parentPath, f.name).slice(publicDir.length + 1).replaceAll('\\', '/')))
    .filter(path => path.split('/').every((_, i, all) => keep(all.slice(0, i + 1).join('/'))));
  const names = {}, files = new Map(), queue = paths.sort();
  mkdirSync(cache, { recursive: true });
  let sharp;
  const work = async () => {
    for (let path; (path = queue.pop());) {
      const source = readFileSync(join(publicDir, path)), ext = extname(path);
      let data = source, out = ext;
      if (ext !== '.woff2' && ext !== '.ogg') {
        const saved = join(cache, `${hash(source)}-${QUALITY}-${EFFORT}.avif`);
        if (!existsSync(saved)) {
          sharp ??= (await import('sharp')).default;
          writeFileSync(saved, await sharp(source).avif({ quality: QUALITY, effort: EFFORT }).toBuffer());
        }
        const small = readFileSync(saved);
        // 几像素的小图转完反而更大，留原格式。
        if (small.length < source.length * .9) { data = small; out = '.avif'; }
      }
      names[path] = path.slice(0, -ext.length) + '.' + hash(data) + out;
      files.set(names[path], data);
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
  return {
    names,
    write(dir) {
      for (const [name, data] of files) {
        mkdirSync(join(dir, name, '..'), { recursive: true });
        writeFileSync(join(dir, name), data);
      }
    },
  };
}

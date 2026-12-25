// 新图片和音频同步到各节点要一会儿。这期间有人打开网站，正式域名的缓存规则会把「没有这个文件」存上一天。
// 带随机参数把 dist 里的图和音频逐个取一遍，不碰正式地址的缓存。返回约一分钟后仍取不到的文件。
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function missingArt(site, dist = join(import.meta.dirname, '../dist')) {
  let left = ['art', 'audio'].flatMap(dir => readdirSync(join(dist, dir), { recursive: true, withFileTypes: true }))
    .filter(f => f.isFile() && /\.(avif|webp|png|ogg)$/.test(f.name))
    .map(f => relative(dist, join(f.parentPath, f.name)).replaceAll('\\', '/'));
  for (let i = 0; left.length && i < 30; i++) {
    if (i) await sleep(2000);
    const missing = [];
    for (let n = 0; n < left.length; n += 24) await Promise.all(left.slice(n, n + 24).map(async path => {
      const ok = await fetch(`${site}${encodeURI(path)}?sync=${Date.now()}`, { method: 'HEAD' }).then(r => r.ok, () => false);
      if (!ok) missing.push(path);
    }));
    left = missing;
  }
  return left;
}

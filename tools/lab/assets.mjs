// 一份原始资源清单同时用于源码预检、构建版逐项比对和两轮素材差异。
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root } from './environment.mjs';
import { offlineFiles } from './offline.mjs';

const signatures = {
  '.png':'89504e470d0a1a0a', '.woff2':'774f4632', '.ogg':'4f676753',
};
export function audit(paths,source,dist) {
  const files = {}, errors = [];
  let bytes = 0;
  for (const path of paths) {
    try {
      const data = readFileSync(join(source,path));
      if (!data.length) throw Error('空文件');
      const ext = path.slice(path.lastIndexOf('.'));
      if (signatures[ext] && !data.subarray(0,signatures[ext].length/2).equals(Buffer.from(signatures[ext],'hex')))
        throw Error('文件头与扩展名不符');
      if (ext === '.webp' && (data.toString('ascii',0,4)!=='RIFF' || data.toString('ascii',8,12)!=='WEBP'))
        throw Error('WebP 文件头无效');
      const sha256 = createHash('sha256').update(data).digest('hex');
      files[path] = {bytes:data.length,sha256};
      bytes += data.length;
      if (dist && !readFileSync(join(dist,path)).equals(data)) throw Error('与发布副本内容不一致');
    } catch (error) { errors.push(path + '　' + error.message); }
  }
  return {files,bytes,errors,verifiedBuild:!!dist};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [output,dist] = process.argv.slice(2);
  if (!output) throw Error('需要报告路径');
  const files = await offlineFiles();
  const report = audit([...files.keys(),'fonts/OFL.txt','fonts/Noto-OFL.txt'], join(root,'public'),dist);
  writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  if (report.errors.length) throw Error(report.errors.join('\n'));
  console.log(Object.keys(report.files).length,'项运行资源和许可已检查',dist?'并与构建版逐项核对':'');
}

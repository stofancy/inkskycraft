// 一份原始资源清单同时用于源码预检、构建版逐项比对和两轮素材差异。
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root } from './environment.mjs';
import { offlineFiles } from './offline.mjs';

const signatures = {
  '.png':'89504e470d0a1a0a', '.woff2':'774f4632', '.ogg':'4f676753',
};

// 一次启动处理整批图片。verify 检查 PNG 校验和，load 再解码像素，连同全透明误导出的文件一起拦截。
function inspectImages(source,files,errors) {
  const paths=Object.keys(files).filter(p=>/\.(png|webp)$/.test(p));
  if (!paths.length) return 0;
  const result = spawnSync('python3',['-c',`
import json, sys
try:
    from PIL import Image, features
except ImportError:
    sys.exit(78)
paths = json.load(sys.stdin)
if any(p.endswith(".webp") for p in paths) and not features.check("webp"):
    sys.exit(78)
sizes, errors = {}, []
for path in paths:
    try:
        with Image.open(path) as image:
            image.verify()
        with Image.open(path) as image:
            image.load()
            if image.convert("RGBA").getchannel("A").getextrema()[1] == 0:
                raise ValueError("全透明")
            sizes[path] = image.size
    except Exception as exc:
        errors.append(path + "　图片检查失败 " + str(exc))
print(json.dumps([sizes, errors]))
`],{cwd:source,input:JSON.stringify(paths),encoding:'utf8',timeout:60000});
  if (result.error?.code === 'ENOENT' || result.status === 78) return null;
  if (result.status !== 0) throw Error('图片检查异常 ' + (result.error ?? result.stderr));
  const [sizes,issues] = JSON.parse(result.stdout);
  errors.push(...issues);
  for (const [path,size] of Object.entries(sizes)) files[path].size = size;
  return Object.keys(sizes).length;
}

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
  const decodedImages = inspectImages(source,files,errors);
  return {files,bytes,errors,decodedImages,verifiedBuild:!!dist};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [output,dist] = process.argv.slice(2);
  if (!output) throw Error('需要报告路径');
  const files = await offlineFiles();
  const report = audit([...files.keys(),'fonts/OFL.txt','fonts/Noto-OFL.txt'], join(root,'public'),dist);
  writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  if (report.decodedImages === null) console.warn('未解码图片，需支持 WebP 的 Python 3 和 Pillow。');
  if (report.errors.length) throw Error(report.errors.join('\n'));
  console.log(Object.keys(report.files).length,'项运行资源和许可已检查',dist?'并与构建版逐项核对':'');
}

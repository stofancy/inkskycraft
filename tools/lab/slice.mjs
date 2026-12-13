// 同一组分镜复用已有切帧器。输出留在本次目录，验收后再由制作人决定是否替换游戏资源。
import { readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

export const sliceArgs = ['grid','count','size','fps','split','anchor','mode'];
export function planSlices(inputs,opts) {
  const grid = /^([1-9]\d*)x([1-9]\d*)$/.exec(opts.grid);
  if (!grid) throw Error('切帧需要 --grid 列x行，例如 --grid 4x4');
  const [,columns,rows] = grid;
  for (const k of ['count','size']) if (opts[k] && !/^[1-9]\d*$/.test(opts[k])) throw Error('需要正整数 --' + k);
  if (Number(opts.count)>columns*rows) throw Error('帧数超出网格');
  if (opts.fps && !(Number.isFinite(+opts.fps) && +opts.fps>0)) throw Error('帧率须大于 0');
  const flags = ['--columns='+columns,'--rows='+rows];
  for (const k of sliceArgs.slice(1)) if (opts[k]) flags.push('--'+k+'='+opts[k]);
  const files = new Set();
  for (const input of inputs) {
    const f = realpathSync(input);
    if (statSync(f).isDirectory()) {
      for (const item of readdirSync(f,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)))
        if (item.isFile() && /\.png$/i.test(item.name)) files.add(join(f,item.name));
    } else if (statSync(f).isFile() && /\.png$/i.test(f)) files.add(f);
    else throw Error('需要 PNG 文件或目录 ' + f);
  }
  if (!files.size) throw Error('指定路径没有 PNG 分镜原图');
  return [...files].map((source,i)=>({
    id:'slice-'+String(i+1).padStart(3,'0')+'-'+basename(source).replace(/\.png$/i,'').replace(/[^\p{L}\p{N}.-]/gu,'_').slice(0,48),
    source,flags,needs:[],target:'node',
  }));
}

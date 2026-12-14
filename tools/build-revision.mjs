import { execFileSync } from 'node:child_process';

// 三种入口共用同一提交短码。单文件打包关闭了 vite.config，不能靠默认注入。
export function buildRevision() {
  try {
    return execFileSync('git', ['describe','--always','--exclude=*','--abbrev=10','--dirty'], {
      cwd:new URL('../', import.meta.url), encoding:'utf8', stdio:['ignore','pipe','ignore'],
    }).trim();
  } catch {
    return 'longmen'; // 下载的源码包可能没有 Git 历史
  }
}

// 开发时模块位于 src/core，构建后位于 assets。预览页也从应用根目录取资源。
const root = new URL(import.meta.env.DEV ? '../../' : '../', import.meta.url);

export function publicURL(path: string): string {
  return new URL(path.replace(/^\//, ''), root).href;
}

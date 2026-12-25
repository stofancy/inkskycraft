// 开发时模块位于 src/core，构建后位于 assets。预览页也从应用根目录取资源。
const root = new URL(import.meta.env.DEV ? '../../' : '../', import.meta.url);

// 发布版的图片换了格式和名字，音频名带指纹，对照表在构建时写入。开发服务器和单文件版没有这张表。
declare const __INK_ART__: Record<string, string>;
const packed: Record<string, string> = typeof __INK_ART__ === 'undefined' ? {} : __INK_ART__;

export function publicURL(path: string): string {
  path = path.replace(/^\//, '');
  return new URL(packed[path] ?? packed[decodeURIComponent(path)] ?? path, root).href;
}

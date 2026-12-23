// 公共静态资产相对路径解析：兼容 Vite dev、根目录部署、子路径部署以及 tools/*.html 预览页。
export function publicURL(path: string): string {
  if (!path || /^(?:[a-z]+:|\/\/|data:|blob:)/i.test(path)) return path;
  const clean = path.replace(/^\/+/, '');
  if (clean.split('/').includes('..')) throw new Error(`非法资产路径：${path}`);
  const root = new URL(import.meta.env.DEV ? '../../' : '../', import.meta.url);
  return new URL(clean, root).href;
}

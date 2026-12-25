import { buildRevision, buildVersion } from './tools/build-revision.mjs';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, normalizePath } from 'vite';
import { MANTRA_ART } from './src/art/mantra.ts';
import { packArt } from './tools/pack-art.mjs';

// 仅跳过核过的原稿与旧切图。新增目录、字体授权、署名页和托管配置默认照常发布。
const sourceArt = new Set([
  'art/textures', 'art/direction/rest-background.png',
  'art/player/zhuque', 'art/enemies/ch2', 'art/enemies/ch1/bomber', 'art/enemies/ch1/fodder',
  'art/enemies/ch1/net-pylon', 'art/enemies/ch1/workship',
  'art/icons/items', 'art/icons/moves', 'art/icons/talents',
]);

const mantraArt = new Set(MANTRA_ART);
function publish(path: string): boolean {
  if (path.startsWith('art/bosses/ch1/') && !/^art\/bosses\/ch1\/(zhilong3|register|long-scroll|tongque)(\/|$)/.test(path)) return false;
  if (path.startsWith('art/lettering/') && path !== 'art/lettering/mantra' && !mantraArt.has(path)) return false;
  if (sourceArt.has(path) || /^art\/[^/]+\/(ASSETS|PROMPTS)\.md$/.test(path)) return false;
  // bindActorSheet 已登记角色帧信息；tools/anim.html 的两版画廊仍须读取 art/sheets 下的 JSON。
  return !/^art\/(companions|enemies|player)\/.+\/sheet\.json$/.test(path);
}

// 图片、字体、音频的地址带指纹，脚本也是，浏览器存一年都不会过期。其余文件照旧每次核对。
const HEADERS = ['/js/*', '/art/*.avif', '/art/*.webp', '/art/*.png', '/fonts/*.woff2', '/audio/*.ogg']
  .map(path => path + '\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n').join('');

export default defineConfig(async ({ command }) => {
  const packed = command === 'build' ? await packArt(join(import.meta.dirname, 'public'), publish) : undefined;
  const rename = (text: string) => text.replace(/\b(?:art|fonts)\/[\w./-]+\.(?:png|webp|woff2)\b/g, path => packed!.names[path] ?? path);
  return {
  base: './',
  define: { __INK_REVISION__: JSON.stringify(buildRevision()), __INK_VERSION__: JSON.stringify(buildVersion()), ...packed && { __INK_ART__: JSON.stringify(packed.names) } },
  plugins: [{
    name: 'inksky-public',
    apply: 'build',
    // 样式表和网页里直接写的图片地址，换成发布后的名字。
    transform: (code, id) => /\/src\/ui\/.*\.ts$/.test(id) && /url\(\\?["'](?:art|fonts)\//.test(code)
      ? { code: code.replace(/url\(\\?["'](?:art|fonts)\/[^)]+\)/g, rename), map: null } : undefined,
    transformIndexHtml: { order: 'post', handler: rename },
    writeBundle({ dir }) {
      const { publicDir } = this.environment.config;
      if (!publicDir || !dir) return;
      cpSync(publicDir, dir, {
        recursive: true,
        filter: path => {
          const name = normalizePath(relative(publicDir, path));
          return publish(name) && !(name in packed!.names);
        },
      });
      packed!.write(dir);
      // 署名页里的试听链接也换成带指纹的地址。
      const credits = join(dir, 'audio/credits.html');
      writeFileSync(credits, readFileSync(credits, 'utf8').replace(/href="(music\/[\w-]+\.ogg)"/g,
        (all, path) => packed!.names['audio/' + path] ? `href="${packed!.names['audio/' + path].slice(6)}"` : all));
      writeFileSync(join(dir, '_headers'), HEADERS);
      // 没有这一页，Cloudflare 会拿首页顶替缺失的文件，再按上面的规则缓存一年。
      writeFileSync(join(dir, '404.html'), '<!doctype html><meta charset="utf-8"><title>404</title>没有这个文件');
    },
  }],
  build: {
    assetsDir: 'js',
    target: 'es2022', outDir: 'dist', assetsInlineLimit: 0, copyPublicDir: false,
    rolldownOptions: {
      input: { game: 'index.html', fx: 'tools/fx.html', anim: 'tools/anim.html' },
      output: {
        // 按依赖顺序归组。首领随关卡，图集与动画工具共用，预览专用分件仍按需加载。
        codeSplitting: {
          groups: [
            { name: 'stages', test: /\/src\/stages\//, priority: 4 },
            { name: 'art', test: /\/src\/(art\/(index|playback)|gl\/atlas)\.ts$/, priority: 3 },
            { name: 'render', test: /\/src\/(gl|bg)\//, priority: 2 },
            { name: 'ui', test: /\/src\/ui\//, priority: 1 },
          ],
        },
      },
    },
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
};
});

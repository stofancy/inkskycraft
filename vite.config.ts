import { execFileSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import { relative } from 'node:path';
import { defineConfig, normalizePath } from 'vite';
import { MANTRA_ART } from './src/art/mantra.ts';

// 仅跳过核过的原稿与旧切图。新增目录、字体授权、署名页和托管配置默认照常发布。
const sourceArt = new Set([
  'art/textures', 'art/direction/rest-background.png',
  'art/player/zhuque', 'art/enemies/ch2', 'art/enemies/ch1/bomber', 'art/enemies/ch1/fodder',
  'art/enemies/ch1/net-pylon', 'art/enemies/ch1/workship',
  'art/icons/items', 'art/icons/moves', 'art/icons/skills', 'art/icons/talents',
]);

const mantraArt = new Set(MANTRA_ART);
function publish(path: string): boolean {
  if (path.startsWith('art/bosses/ch1/') && !/^art\/bosses\/ch1\/(zhilong3|register)(\/|$)/.test(path)) return false;
  if (path.startsWith('art/lettering/') && path !== 'art/lettering/mantra' && !mantraArt.has(path)) return false;
  if (sourceArt.has(path) || /^art\/[^/]+\/(ASSETS|PROMPTS)\.md$/.test(path)) return false;
  // bindActorSheet 已登记角色帧信息；tools/anim.html 的两版画廊仍须读取 art/sheets 下的 JSON。
  return !/^art\/(companions|enemies|player)\/.+\/sheet\.json$/.test(path);
}

function revision() {
  try { return execFileSync('git', ['describe','--always','--abbrev=10','--dirty'], {encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); }
  catch { return 'longmen'; }
}

export default defineConfig({
  base: './',
  define: { __INK_REVISION__: JSON.stringify(revision()) },
  plugins: [{
    name: 'inksky-public',
    apply: 'build',
    writeBundle({ dir }) {
      const { publicDir } = this.environment.config;
      if (!publicDir || !dir) return;
      cpSync(publicDir, dir, {
        recursive: true,
        filter: path => publish(normalizePath(relative(publicDir, path))),
      });
    },
  }],
  build: {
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
});
